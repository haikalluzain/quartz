package storage

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"quartz/internal/domain"
)

func TestConnectionStore_Lifecycle(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "quartz-store-test-*")
	if err != nil {
		t.Fatalf("failed creating temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	filePath := filepath.Join(tempDir, "test-connections.json")
	store := NewConnectionStoreWithPath(filePath)

	// 1. Initial Load (should return empty slice, no error)
	initial, err := store.Load()
	if err != nil {
		t.Fatalf("unexpected error loading empty store: %v", err)
	}
	if len(initial) != 0 {
		t.Fatalf("expected 0 configs, got %d", len(initial))
	}

	// 2. Save a new connection with a password
	cfg := domain.ConnectionConfig{
		Name:         "Prod Replica",
		Engine:       domain.EnginePostgres,
		Host:         "10.0.0.1",
		Port:         5432,
		Database:     "analytics",
		User:         "analyst",
		Password:     "secret-cleartext-pw",
		SSLMode:      domain.SSLModeRequire,
		SavePassword: true,
	}

	saved, err := store.Save(cfg)
	if err != nil {
		t.Fatalf("failed saving connection: %v", err)
	}
	if saved.ID == "" {
		t.Fatalf("expected auto-generated UUID, got empty")
	}
	if saved.CreatedAt == "" || saved.UpdatedAt == "" {
		t.Fatalf("expected timestamps, got empty")
	}
	if saved.Password != "" {
		t.Fatalf("expected sanitized password in returned struct, got %s", saved.Password)
	}

	// 3. Verify on-disk file never contains cleartext password
	fileContent, err := os.ReadFile(filePath)
	if err != nil {
		t.Fatalf("failed reading saved file: %v", err)
	}
	if strings.Contains(string(fileContent), "secret-cleartext-pw") {
		t.Fatalf("CRITICAL SECURITY VIOLATION: cleartext password found on disk!")
	}

	// 4. Load from disk and verify attributes
	loaded, err := store.Load()
	if err != nil {
		t.Fatalf("failed loading saved connections: %v", err)
	}
	if len(loaded) != 1 {
		t.Fatalf("expected 1 connection, got %d", len(loaded))
	}
	if loaded[0].ID != saved.ID || loaded[0].Name != "Prod Replica" {
		t.Fatalf("mismatched loaded data: %+v", loaded[0])
	}
	if loaded[0].Password != "" {
		t.Fatalf("expected loaded password to be sanitized, got %s", loaded[0].Password)
	}

	// 5. Update existing connection
	updateCfg := loaded[0]
	updateCfg.Name = "Prod Primary (Promoted)"
	updated, err := store.Save(updateCfg)
	if err != nil {
		t.Fatalf("failed updating connection: %v", err)
	}
	if updated.ID != saved.ID {
		t.Fatalf("expected same ID %s, got %s", saved.ID, updated.ID)
	}

	reloaded, err := store.Load()
	if err != nil || len(reloaded) != 1 {
		t.Fatalf("expected exactly 1 connection after update, got %d", len(reloaded))
	}
	if reloaded[0].Name != "Prod Primary (Promoted)" {
		t.Fatalf("expected updated name, got %s", reloaded[0].Name)
	}

	// 6. Get by ID
	single, err := store.Get(saved.ID)
	if err != nil || single == nil {
		t.Fatalf("failed getting single connection by ID: %v", err)
	}
	if single.Name != "Prod Primary (Promoted)" {
		t.Fatalf("expected matched name, got %s", single.Name)
	}

	// 7. Delete
	if err := store.Delete(saved.ID); err != nil {
		t.Fatalf("failed deleting connection: %v", err)
	}
	afterDelete, err := store.Load()
	if err != nil || len(afterDelete) != 0 {
		t.Fatalf("expected 0 connections after deletion, got %d", len(afterDelete))
	}
}
