package service

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"quartz/internal/domain"
	"quartz/internal/driver"
	"quartz/internal/security"
	"quartz/internal/storage"
)

func TestConnectionManager_UnsupportedEngine(t *testing.T) {
	keyring := security.NewKeyringService()
	mgr := NewConnectionManager(keyring, nil)

	cfg := domain.ConnectionConfig{
		Name:   "Oracle Test",
		Engine: domain.EngineType("oracle"),
		Host:   "localhost",
		Port:   1521,
	}

	_, err := mgr.TestConnection(context.Background(), cfg)
	if err == nil {
		t.Fatal("expected error for unsupported engine, got nil")
	}
}

func TestConnectionManager_SavedConnections(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "quartz-conn-mgr-test-*")
	if err != nil {
		t.Fatalf("failed creating temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	keyring := security.NewKeyringService()
	store := storage.NewConnectionStoreWithPath(filepath.Join(tempDir, "connections.json"))
	mgr := NewConnectionManager(keyring, store)

	// Initially empty
	list, err := mgr.ListSavedConnections()
	if err != nil {
		t.Fatalf("unexpected error listing: %v", err)
	}
	if len(list) != 0 {
		t.Fatalf("expected 0, got %d", len(list))
	}

	// Save connection
	cfg := domain.ConnectionConfig{
		Name:         "My PG",
		Engine:       domain.EnginePostgres,
		Host:         "localhost",
		Port:         5432,
		Database:     "postgres",
		User:         "postgres",
		Password:     "secret123",
		SavePassword: true,
	}

	saved, err := mgr.SaveConnection(cfg)
	if err != nil {
		t.Fatalf("failed saving: %v", err)
	}
	if saved.ID == "" {
		t.Fatalf("expected ID, got empty")
	}

	// Check password stored in keyring
	pw, err := keyring.GetPassword(saved.ID)
	if err != nil || pw != "secret123" {
		t.Fatalf("expected password in keyring, got %s, err: %v", pw, err)
	}

	// List saved
	list, err = mgr.ListSavedConnections()
	if err != nil || len(list) != 1 {
		t.Fatalf("expected 1 connection, got %d", len(list))
	}
	if list[0].Password != "" {
		t.Fatalf("expected sanitized password, got %s", list[0].Password)
	}

	// Delete
	if err := mgr.DeleteConnection(saved.ID); err != nil {
		t.Fatalf("failed deleting: %v", err)
	}
	list, err = mgr.ListSavedConnections()
	if err != nil || len(list) != 0 {
		t.Fatalf("expected 0 after deletion, got %d", len(list))
	}
	pwAfter, _ := keyring.GetPassword(saved.ID)
	if pwAfter != "" {
		t.Fatalf("expected password deleted from keyring, got %s", pwAfter)
	}
}

func TestConnectionManager_EnsureDatabaseConnection_NotFound(t *testing.T) {
	keyring := security.NewKeyringService()
	mgr := NewConnectionManager(keyring, nil)

	_, err := mgr.EnsureDatabaseConnection(context.Background(), "non-existent-id", "mydb")
	if err != domain.ErrConnectionNotFound {
		t.Fatalf("expected ErrConnectionNotFound, got %v", err)
	}
}

func TestConnectionManager_Disconnect_CascadesSubEngines(t *testing.T) {
	keyring := security.NewKeyringService()
	mgr := NewConnectionManager(keyring, nil)

	parentID := "parent-conn-1"
	subID1 := "parent-conn-1:db_alpha"
	subID2 := "parent-conn-1:db_beta"
	unrelatedID := "other-conn-2"

	// Mock engines in manager
	mgr.configs[parentID] = domain.ConnectionConfig{ID: parentID, Database: "postgres"}
	mgr.configs[subID1] = domain.ConnectionConfig{ID: subID1, Database: "db_alpha"}
	mgr.configs[subID2] = domain.ConnectionConfig{ID: subID2, Database: "db_beta"}
	mgr.configs[unrelatedID] = domain.ConnectionConfig{ID: unrelatedID, Database: "postgres"}

	mockEng := &mockEngine{}
	mgr.engines[parentID] = mockEng
	mgr.engines[subID1] = mockEng
	mgr.engines[subID2] = mockEng
	mgr.engines[unrelatedID] = mockEng

	// Disconnecting parent should purge parent, subID1, and subID2, but leave unrelatedID untouched
	err := mgr.Disconnect(context.Background(), parentID)
	if err != nil {
		t.Fatalf("unexpected error disconnecting: %v", err)
	}

	if _, exists := mgr.engines[parentID]; exists {
		t.Errorf("parentID still exists in engines")
	}
	if _, exists := mgr.engines[subID1]; exists {
		t.Errorf("subID1 still exists in engines")
	}
	if _, exists := mgr.engines[subID2]; exists {
		t.Errorf("subID2 still exists in engines")
	}
	if _, exists := mgr.engines[unrelatedID]; !exists {
		t.Errorf("unrelatedID was erroneously deleted")
	}
}

func TestConnectionManager_EnsureDatabaseConnection_ConcurrentSinglePool(t *testing.T) {
	keyring := security.NewKeyringService()
	mgr := NewConnectionManager(keyring, nil)

	parentID := "parent-pg"
	mgr.configs[parentID] = domain.ConnectionConfig{
		ID:       parentID,
		Engine:   domain.EnginePostgres,
		Database: "postgres",
	}
	mgr.engines[parentID] = &mockEngine{}

	var connectCount int32
	mgr.engineFactory = func(engineType domain.EngineType) (driver.Engine, error) {
		return &mockEngine{
			onConnect: func() {
				atomic.AddInt32(&connectCount, 1)
				time.Sleep(25 * time.Millisecond)
			},
		}, nil
	}

	const workers = 8
	var wg sync.WaitGroup
	wg.Add(workers)
	errCh := make(chan error, workers)

	for i := 0; i < workers; i++ {
		go func() {
			defer wg.Done()
			subID, err := mgr.EnsureDatabaseConnection(context.Background(), parentID, "analytics")
			if err != nil {
				errCh <- err
				return
			}
			if subID != "parent-pg:analytics" {
				errCh <- fmt.Errorf("unexpected subID %q", subID)
			}
		}()
	}

	wg.Wait()
	close(errCh)

	for err := range errCh {
		t.Fatalf("unexpected error in concurrent EnsureDatabaseConnection: %v", err)
	}

	if got := atomic.LoadInt32(&connectCount); got != 1 {
		t.Fatalf("expected exactly 1 sub-engine Connect call across %d concurrent callers, got %d", workers, got)
	}
}

func TestConnectionManager_CancelQueryAndTransactions(t *testing.T) {
	keyring := security.NewKeyringService()
	mgr := NewConnectionManager(keyring, nil)

	parentID := "parent-tx"
	var lastTxMode string
	var committed, rolledBack bool
	started := make(chan struct{})

	eng := &mockEngine{
		onQuery: func(ctx context.Context) error {
			close(started)
			<-ctx.Done()
			return ctx.Err()
		},
		onSetTxMode: func(mode string) { lastTxMode = mode },
		onCommit:    func() { committed = true },
		onRollback:  func() { rolledBack = true },
	}

	mgr.configs[parentID] = domain.ConnectionConfig{ID: parentID, Database: "postgres"}
	mgr.engines[parentID] = eng

	// Verify transaction delegation
	if err := mgr.SetTransactionModeForDatabase(context.Background(), parentID, "postgres", "serializable"); err != nil {
		t.Fatalf("unexpected SetTransactionMode error: %v", err)
	}
	if lastTxMode != "serializable" {
		t.Fatalf("expected txMode 'serializable', got %q", lastTxMode)
	}
	if err := mgr.CommitTransactionForDatabase(context.Background(), parentID, "postgres"); err != nil || !committed {
		t.Fatalf("expected CommitTransaction to be invoked")
	}
	if err := mgr.RollbackTransactionForDatabase(context.Background(), parentID, "postgres"); err != nil || !rolledBack {
		t.Fatalf("expected RollbackTransaction to be invoked")
	}

	// Verify CancelQuery cancels in-flight ExecuteQuery context
	done := make(chan error, 1)
	go func() {
		_, err := mgr.ExecuteQueryForDatabase(context.Background(), parentID, "postgres", "SELECT pg_sleep(10);", domain.ExecuteOptions{})
		done <- err
	}()

	<-started
	if err := mgr.CancelQuery(parentID, "postgres"); err != nil {
		t.Fatalf("unexpected CancelQuery error: %v", err)
	}

	select {
	case err := <-done:
		if err != context.Canceled {
			t.Fatalf("expected context.Canceled from cancelled query, got %v", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for query cancellation")
	}
}

type mockEngine struct {
	onConnect   func()
	onQuery     func(ctx context.Context) error
	onSetTxMode func(mode string)
	onCommit    func()
	onRollback  func()
}

func (m *mockEngine) Connect(ctx context.Context, cfg domain.ConnectionConfig) error {
	if m.onConnect != nil {
		m.onConnect()
	}
	return nil
}
func (m *mockEngine) Ping(ctx context.Context) error       { return nil }
func (m *mockEngine) Disconnect(ctx context.Context) error { return nil }
func (m *mockEngine) Close() error                         { return nil }
func (m *mockEngine) ExecuteQuery(ctx context.Context, query string, opts domain.ExecuteOptions) (*domain.QueryResult, error) {
	if m.onQuery != nil {
		if err := m.onQuery(ctx); err != nil {
			return &domain.QueryResult{ExecutionError: err.Error()}, err
		}
	}
	return &domain.QueryResult{}, nil
}
func (m *mockEngine) ExecuteBatch(ctx context.Context, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error) {
	return &domain.BatchResult{Success: true, ExecutedCount: len(statements), FailedIndex: -1}, nil
}
func (m *mockEngine) ListDatabases(ctx context.Context) ([]domain.DatabaseInfo, error) {
	return []domain.DatabaseInfo{}, nil
}
func (m *mockEngine) ListSchemas(ctx context.Context) ([]domain.SchemaInfo, error) {
	return []domain.SchemaInfo{}, nil
}
func (m *mockEngine) ListTables(ctx context.Context, schema string) ([]domain.TableInfo, error) {
	return []domain.TableInfo{}, nil
}
func (m *mockEngine) GetTableDetails(ctx context.Context, schema string, table string) (*domain.TableDetails, error) {
	return &domain.TableDetails{}, nil
}
func (m *mockEngine) GetSchemaCatalog(ctx context.Context, schema string) (map[string]map[string][]string, error) {
	return make(map[string]map[string][]string), nil
}
func (m *mockEngine) SetTransactionMode(ctx context.Context, mode string) error {
	if m.onSetTxMode != nil {
		m.onSetTxMode(mode)
	}
	return nil
}
func (m *mockEngine) CommitTransaction(ctx context.Context) error {
	if m.onCommit != nil {
		m.onCommit()
	}
	return nil
}
func (m *mockEngine) RollbackTransaction(ctx context.Context) error {
	if m.onRollback != nil {
		m.onRollback()
	}
	return nil
}
