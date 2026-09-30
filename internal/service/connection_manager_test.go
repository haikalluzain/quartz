package service

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"quartz/internal/domain"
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

type mockEngine struct{}

func (m *mockEngine) Connect(ctx context.Context, cfg domain.ConnectionConfig) error { return nil }
func (m *mockEngine) Ping(ctx context.Context) error                                { return nil }
func (m *mockEngine) Disconnect(ctx context.Context) error                          { return nil }
func (m *mockEngine) Close() error                                                 { return nil }
func (m *mockEngine) ExecuteQuery(ctx context.Context, query string, opts domain.ExecuteOptions) (*domain.QueryResult, error) {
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
