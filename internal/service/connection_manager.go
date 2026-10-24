package service

import (
	"context"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"quartz/internal/domain"
	"quartz/internal/driver"
	"quartz/internal/driver/mysql"
	"quartz/internal/driver/postgres"
	"quartz/internal/driver/redis"
	"quartz/internal/security"
	"quartz/internal/storage"
)

type ConnectionManager struct {
	mu             sync.RWMutex
	engines        map[string]driver.Engine
	configs        map[string]domain.ConnectionConfig
	subLocksMu     sync.Mutex
	subLocks       map[string]*sync.Mutex
	queryCancelsMu sync.Mutex
	queryCancels   map[string]context.CancelFunc
	keyring        *security.KeyringService
	store          *storage.ConnectionStore
	engineFactory  func(domain.EngineType) (driver.Engine, error)
}

func NewConnectionManager(keyring *security.KeyringService, store *storage.ConnectionStore) *ConnectionManager {
	if store == nil {
		var err error
		store, err = storage.NewConnectionStore()
		if err != nil {
			log.Printf("warning: failed initializing connection store: %v", err)
		}
	}
	return &ConnectionManager{
		engines:      make(map[string]driver.Engine),
		configs:      make(map[string]domain.ConnectionConfig),
		subLocks:     make(map[string]*sync.Mutex),
		queryCancels: make(map[string]context.CancelFunc),
		keyring:      keyring,
		store:        store,
	}
}

func (m *ConnectionManager) getSubLock(subID string) *sync.Mutex {
	m.subLocksMu.Lock()
	defer m.subLocksMu.Unlock()
	lock, exists := m.subLocks[subID]
	if !exists {
		lock = &sync.Mutex{}
		m.subLocks[subID] = lock
	}
	return lock
}

func (m *ConnectionManager) registerQueryCancel(connID string, cancel context.CancelFunc) func() {
	m.queryCancelsMu.Lock()
	if prev, exists := m.queryCancels[connID]; exists && prev != nil {
		prev()
	}
	m.queryCancels[connID] = cancel
	m.queryCancelsMu.Unlock()

	return func() {
		m.queryCancelsMu.Lock()
		delete(m.queryCancels, connID)
		m.queryCancelsMu.Unlock()
	}
}

func (m *ConnectionManager) CancelQuery(parentConnID string, dbName string) error {
	targetID := parentConnID
	if dbName != "" {
		m.mu.RLock()
		parentCfg, parentExists := m.configs[parentConnID]
		m.mu.RUnlock()
		if !parentExists || parentCfg.Database != dbName {
			targetID = fmt.Sprintf("%s:%s", parentConnID, dbName)
		}
	}

	m.queryCancelsMu.Lock()
	cancel, exists := m.queryCancels[targetID]
	if !exists && targetID != parentConnID {
		cancel, exists = m.queryCancels[parentConnID]
	}
	m.queryCancelsMu.Unlock()

	if exists && cancel != nil {
		cancel()
	}
	return nil
}

func (m *ConnectionManager) createEngine(engineType domain.EngineType) (driver.Engine, error) {
	if m.engineFactory != nil {
		return m.engineFactory(engineType)
	}
	switch engineType {
	case domain.EnginePostgres, "":
		return postgres.NewPostgresEngine(), nil
	case domain.EngineMySQL:
		return mysql.NewMySQLEngine(), nil
	case domain.EngineRedis:
		return redis.NewRedisEngine(), nil
	case domain.EngineSQLite:
		return nil, fmt.Errorf("%w: %s (scheduled for upcoming milestone)", domain.ErrUnsupportedEngine, engineType)
	default:
		return nil, fmt.Errorf("%w: %s", domain.ErrUnsupportedEngine, engineType)
	}
}

func (m *ConnectionManager) TestConnection(ctx context.Context, cfg domain.ConnectionConfig) (*domain.TestConnectionResult, error) {
	engine, err := m.createEngine(cfg.Engine)
	if err != nil {
		return &domain.TestConnectionResult{
			Success: false,
			Message: err.Error(),
		}, err
	}
	defer engine.Close()

	start := time.Now()
	if err := engine.Connect(ctx, cfg); err != nil {
		latency := float64(time.Since(start).Microseconds()) / 1000.0
		return &domain.TestConnectionResult{
			Success:   false,
			Message:   fmt.Sprintf("Connection failed: %v", err),
			LatencyMs: latency,
		}, nil
	}

	latency := float64(time.Since(start).Microseconds()) / 1000.0

	// Retrieve server version info
	var version string
	if cfg.Engine == domain.EngineRedis {
		res, err := engine.ExecuteQuery(ctx, "INFO server", domain.ExecuteOptions{Limit: 10, TimeoutSeconds: 5})
		if err == nil && len(res.Rows) > 0 {
			for _, r := range res.Rows {
				if len(r) >= 2 && fmt.Sprintf("%v", r[0]) == "redis_version" {
					version = fmt.Sprintf("Redis v%v", r[1])
					break
				}
			}
		}
		if version == "" {
			version = "Redis Server"
		}
	} else {
		res, err := engine.ExecuteQuery(ctx, "SELECT version();", domain.ExecuteOptions{Limit: 1, TimeoutSeconds: 5})
		if err == nil && len(res.Rows) > 0 && len(res.Rows[0]) > 0 {
			version = fmt.Sprintf("%v", res.Rows[0][0])
		}
	}

	engineName := "PostgreSQL"
	if cfg.Engine == domain.EngineMySQL {
		engineName = "MySQL"
	} else if cfg.Engine == domain.EngineRedis {
		engineName = "Redis"
	}

	return &domain.TestConnectionResult{
		Success:    true,
		Message:    fmt.Sprintf("Successfully connected to %s database", engineName),
		LatencyMs:  latency,
		ServerInfo: fmt.Sprintf("%s:%d/%s", cfg.Host, cfg.Port, cfg.Database),
		Version:    version,
	}, nil
}

func (m *ConnectionManager) Connect(ctx context.Context, cfg domain.ConnectionConfig) (string, error) {
	if cfg.ID == "" {
		cfg.ID = uuid.New().String()
	}

	// Retrieve password from keyring if omitted in transient config
	if cfg.Password == "" && cfg.ID != "" && m.keyring != nil {
		if pw, err := m.keyring.GetPassword(cfg.ID); err == nil && pw != "" {
			cfg.Password = pw
		}
	}

	engine, err := m.createEngine(cfg.Engine)
	if err != nil {
		return "", err
	}

	if err := engine.Connect(ctx, cfg); err != nil {
		return "", err
	}

	if cfg.SavePassword && cfg.Password != "" && m.keyring != nil {
		if err := m.keyring.StorePassword(cfg.ID, cfg.Password); err != nil {
			log.Printf("warning: failed storing password in keyring for connection %s: %v", cfg.ID, err)
		}
	}

	m.mu.Lock()
	if existing, exists := m.engines[cfg.ID]; exists {
		_ = existing.Close()
	}
	m.engines[cfg.ID] = engine
	// Do not keep cleartext password in the configs map
	safeCfg := cfg
	safeCfg.Password = ""
	m.configs[cfg.ID] = safeCfg
	m.mu.Unlock()

	// Persist connected database configuration to local store
	if m.store != nil {
		if _, err := m.store.Save(safeCfg); err != nil {
			log.Printf("warning: failed persisting connection %s to local store: %v", cfg.ID, err)
		}
	}

	return cfg.ID, nil
}

func (m *ConnectionManager) Disconnect(ctx context.Context, connID string) error {
	m.mu.Lock()
	var toClose []driver.Engine
	var removedIDs []string
	prefix := connID + ":"

	for id, eng := range m.engines {
		if id == connID || strings.HasPrefix(id, prefix) {
			toClose = append(toClose, eng)
			removedIDs = append(removedIDs, id)
			delete(m.engines, id)
			delete(m.configs, id)
		}
	}
	m.mu.Unlock()

	if len(removedIDs) > 0 {
		m.subLocksMu.Lock()
		for _, id := range removedIDs {
			delete(m.subLocks, id)
		}
		m.subLocksMu.Unlock()

		m.queryCancelsMu.Lock()
		for _, id := range removedIDs {
			if cancel, exists := m.queryCancels[id]; exists && cancel != nil {
				cancel()
			}
			delete(m.queryCancels, id)
		}
		m.queryCancelsMu.Unlock()
	}

	if len(toClose) == 0 {
		return domain.ErrConnectionNotFound
	}

	var firstErr error
	for _, eng := range toClose {
		if err := eng.Disconnect(ctx); err != nil && firstErr == nil {
			firstErr = err
		}
	}

	return firstErr
}

func (m *ConnectionManager) ExecuteQuery(ctx context.Context, connID string, sqlQuery string, opts domain.ExecuteOptions) (*domain.QueryResult, error) {
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()

	if !exists {
		return nil, domain.ErrConnectionNotFound
	}

	execCtx, cancel := context.WithCancel(ctx)
	unregister := m.registerQueryCancel(connID, cancel)
	defer func() {
		unregister()
		cancel()
	}()

	return engine.ExecuteQuery(execCtx, sqlQuery, opts)
}

func (m *ConnectionManager) ExecuteBatch(ctx context.Context, connID string, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error) {
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()

	if !exists {
		return nil, domain.ErrConnectionNotFound
	}

	execCtx, cancel := context.WithCancel(ctx)
	unregister := m.registerQueryCancel(connID, cancel)
	defer func() {
		unregister()
		cancel()
	}()

	return engine.ExecuteBatch(execCtx, statements, opts)
}

func (m *ConnectionManager) ListDatabases(ctx context.Context, connID string) ([]domain.DatabaseInfo, error) {
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()

	if !exists {
		return nil, domain.ErrConnectionNotFound
	}

	return engine.ListDatabases(ctx)
}

func (m *ConnectionManager) ListSchemas(ctx context.Context, connID string) ([]domain.SchemaInfo, error) {
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()

	if !exists {
		return nil, domain.ErrConnectionNotFound
	}

	return engine.ListSchemas(ctx)
}

func (m *ConnectionManager) ListTables(ctx context.Context, connID string, schema string) ([]domain.TableInfo, error) {
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()

	if !exists {
		return nil, domain.ErrConnectionNotFound
	}

	return engine.ListTables(ctx, schema)
}

func (m *ConnectionManager) GetTableDetails(ctx context.Context, connID string, schema string, table string) (*domain.TableDetails, error) {
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()

	if !exists {
		return nil, domain.ErrConnectionNotFound
	}

	return engine.GetTableDetails(ctx, schema, table)
}

func (m *ConnectionManager) GetSchemaCatalog(ctx context.Context, connID string, schema string) (map[string]map[string][]string, error) {
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()

	if !exists {
		return nil, domain.ErrConnectionNotFound
	}

	return engine.GetSchemaCatalog(ctx, schema)
}

func (m *ConnectionManager) EnsureDatabaseConnection(ctx context.Context, parentConnID string, dbName string) (string, error) {
	if dbName == "" {
		return parentConnID, nil
	}

	subID := fmt.Sprintf("%s:%s", parentConnID, dbName)

	m.mu.RLock()
	parentCfg, parentExists := m.configs[parentConnID]
	subEngine, subExists := m.engines[subID]
	m.mu.RUnlock()

	// If parent is already connected to dbName, return parentConnID directly
	if parentExists && parentCfg.Database == dbName {
		return parentConnID, nil
	}

	if subExists && subEngine != nil {
		if err := subEngine.Ping(ctx); err == nil {
			return subID, nil
		}
	}

	if !parentExists {
		return "", domain.ErrConnectionNotFound
	}

	// Serialize sub-connection creation per subID to prevent duplicate pool leaks under concurrent requests
	subLock := m.getSubLock(subID)
	subLock.Lock()
	defer subLock.Unlock()

	m.mu.RLock()
	parentCfg, parentExists = m.configs[parentConnID]
	subEngine, subExists = m.engines[subID]
	m.mu.RUnlock()

	if !parentExists {
		return "", domain.ErrConnectionNotFound
	}

	if subExists && subEngine != nil {
		if err := subEngine.Ping(ctx); err == nil {
			return subID, nil
		}
		m.mu.Lock()
		delete(m.engines, subID)
		delete(m.configs, subID)
		m.mu.Unlock()
		_ = subEngine.Close()
	}

	// Clone parent configuration for the target database
	subCfg := parentCfg
	subCfg.ID = subID
	subCfg.Database = dbName

	if subCfg.Password == "" && m.keyring != nil {
		if pw, err := m.keyring.GetPassword(parentConnID); err == nil && pw != "" {
			subCfg.Password = pw
		}
	}

	engine, err := m.createEngine(subCfg.Engine)
	if err != nil {
		return "", err
	}

	if err := engine.Connect(ctx, subCfg); err != nil {
		return "", fmt.Errorf("failed connecting to database %s: %w", dbName, err)
	}

	m.mu.Lock()
	if displaced, exists := m.engines[subID]; exists && displaced != nil && displaced != engine {
		_ = displaced.Close()
	}
	m.engines[subID] = engine
	safeCfg := subCfg
	safeCfg.Password = ""
	m.configs[subID] = safeCfg
	m.mu.Unlock()

	return subID, nil
}

func (m *ConnectionManager) ListSchemasForDatabase(ctx context.Context, parentConnID string, dbName string) ([]domain.SchemaInfo, error) {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return nil, err
	}
	return m.ListSchemas(ctx, connID)
}

func (m *ConnectionManager) ListTablesForDatabase(ctx context.Context, parentConnID string, dbName string, schema string) ([]domain.TableInfo, error) {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return nil, err
	}
	return m.ListTables(ctx, connID, schema)
}

func (m *ConnectionManager) GetTableDetailsForDatabase(ctx context.Context, parentConnID string, dbName string, schema string, table string) (*domain.TableDetails, error) {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return nil, err
	}
	return m.GetTableDetails(ctx, connID, schema, table)
}

func (m *ConnectionManager) GetSchemaCatalogForDatabase(ctx context.Context, parentConnID string, dbName string, schema string) (map[string]map[string][]string, error) {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return nil, err
	}
	return m.GetSchemaCatalog(ctx, connID, schema)
}

func (m *ConnectionManager) ExecuteQueryForDatabase(ctx context.Context, parentConnID string, dbName string, sqlQuery string, opts domain.ExecuteOptions) (*domain.QueryResult, error) {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return nil, err
	}
	return m.ExecuteQuery(ctx, connID, sqlQuery, opts)
}

func (m *ConnectionManager) ExecuteBatchForDatabase(ctx context.Context, parentConnID string, dbName string, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error) {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return nil, err
	}
	return m.ExecuteBatch(ctx, connID, statements, opts)
}

func (m *ConnectionManager) SetTransactionModeForDatabase(ctx context.Context, parentConnID string, dbName string, mode string) error {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return err
	}
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()
	if !exists {
		return domain.ErrConnectionNotFound
	}
	if txEngine, ok := engine.(driver.TransactionalEngine); ok {
		return txEngine.SetTransactionMode(ctx, mode)
	}
	return nil
}

func (m *ConnectionManager) CommitTransactionForDatabase(ctx context.Context, parentConnID string, dbName string) error {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return err
	}
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()
	if !exists {
		return domain.ErrConnectionNotFound
	}
	if txEngine, ok := engine.(driver.TransactionalEngine); ok {
		return txEngine.CommitTransaction(ctx)
	}
	return nil
}

func (m *ConnectionManager) RollbackTransactionForDatabase(ctx context.Context, parentConnID string, dbName string) error {
	connID, err := m.EnsureDatabaseConnection(ctx, parentConnID, dbName)
	if err != nil {
		return err
	}
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()
	if !exists {
		return domain.ErrConnectionNotFound
	}
	if txEngine, ok := engine.(driver.TransactionalEngine); ok {
		return txEngine.RollbackTransaction(ctx)
	}
	return nil
}

func (m *ConnectionManager) ListSavedConnections() ([]domain.ConnectionConfig, error) {
	if m.store == nil {
		return []domain.ConnectionConfig{}, nil
	}
	return m.store.Load()
}

func (m *ConnectionManager) SaveConnection(cfg domain.ConnectionConfig) (*domain.ConnectionConfig, error) {
	if cfg.ID == "" {
		cfg.ID = uuid.New().String()
	}
	if cfg.SavePassword && cfg.Password != "" && m.keyring != nil {
		if err := m.keyring.StorePassword(cfg.ID, cfg.Password); err != nil {
			log.Printf("warning: failed storing password in keyring for connection %s: %v", cfg.ID, err)
		}
	}
	if m.store == nil {
		sanitized := cfg
		sanitized.Password = ""
		return &sanitized, nil
	}
	return m.store.Save(cfg)
}

func (m *ConnectionManager) DeleteConnection(id string) error {
	if m.keyring != nil {
		if err := m.keyring.DeletePassword(id); err != nil {
			log.Printf("warning: failed deleting password from keyring for connection %s: %v", id, err)
		}
	}
	if m.store != nil {
		return m.store.Delete(id)
	}
	return nil
}

func (m *ConnectionManager) CloseAll() error {
	m.mu.Lock()
	defer m.mu.Unlock()

	var firstErr error
	for id, eng := range m.engines {
		if err := eng.Close(); err != nil && firstErr == nil {
			firstErr = err
		}
		delete(m.engines, id)
	}
	return firstErr
}
