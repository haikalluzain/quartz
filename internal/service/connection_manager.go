package service

import (
	"context"
	"fmt"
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
	mu      sync.RWMutex
	engines map[string]driver.Engine
	configs map[string]domain.ConnectionConfig
	keyring *security.KeyringService
	store   *storage.ConnectionStore
}

func NewConnectionManager(keyring *security.KeyringService, store *storage.ConnectionStore) *ConnectionManager {
	if store == nil {
		store, _ = storage.NewConnectionStore()
	}
	return &ConnectionManager{
		engines: make(map[string]driver.Engine),
		configs: make(map[string]domain.ConnectionConfig),
		keyring: keyring,
		store:   store,
	}
}

func (m *ConnectionManager) createEngine(engineType domain.EngineType) (driver.Engine, error) {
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
	if cfg.Password == "" && cfg.ID != "" {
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

	if cfg.SavePassword && cfg.Password != "" {
		_ = m.keyring.StorePassword(cfg.ID, cfg.Password)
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
		_, _ = m.store.Save(safeCfg)
	}

	return cfg.ID, nil
}

func (m *ConnectionManager) Disconnect(ctx context.Context, connID string) error {
	m.mu.Lock()
	var toClose []driver.Engine
	prefix := connID + ":"

	for id, eng := range m.engines {
		if id == connID || strings.HasPrefix(id, prefix) {
			toClose = append(toClose, eng)
			delete(m.engines, id)
			delete(m.configs, id)
		}
	}
	m.mu.Unlock()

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

	return engine.ExecuteQuery(ctx, sqlQuery, opts)
}

func (m *ConnectionManager) ExecuteBatch(ctx context.Context, connID string, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error) {
	m.mu.RLock()
	engine, exists := m.engines[connID]
	m.mu.RUnlock()

	if !exists {
		return nil, domain.ErrConnectionNotFound
	}

	return engine.ExecuteBatch(ctx, statements, opts)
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

	// If dbName is empty or parent is already connected to dbName, return parentConnID directly
	if parentExists && (dbName == "" || parentCfg.Database == dbName) {
		return parentConnID, nil
	}

	if subExists && subEngine != nil {
		if err := subEngine.Ping(ctx); err == nil {
			return subID, nil
		}
		_ = subEngine.Close()
	}

	if !parentExists {
		return "", domain.ErrConnectionNotFound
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
		_ = m.keyring.StorePassword(cfg.ID, cfg.Password)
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
		_ = m.keyring.DeletePassword(id)
	}
	if m.store != nil {
		return m.store.Delete(id)
	}
	return nil
}

func (m *ConnectionManager) CloseAll() error {
	m.mu.Lock()
	defer m.mu.Unlock()

	for id, eng := range m.engines {
		_ = eng.Close()
		delete(m.engines, id)
	}
	return nil
}
