package mysql

import (
	"testing"

	"quartz/internal/domain"
)

func TestMySQLEngine_FormatDSN(t *testing.T) {
	cfg := domain.ConnectionConfig{
		Host:     "127.0.0.1",
		Port:     3306,
		User:     "app_user",
		Password: "secret_password",
		Database: "store_db",
		SSLMode:  domain.SSLModeDisable,
	}

	dsn := formatDSN(cfg)
	expectedPrefix := "app_user:secret_password@tcp(127.0.0.1:3306)/store_db"
	if len(dsn) < len(expectedPrefix) || dsn[:len(expectedPrefix)] != expectedPrefix {
		t.Fatalf("expected DSN to start with %q, got %q", expectedPrefix, dsn)
	}
}

func TestNormalizeMySQLValue(t *testing.T) {
	if normalizeMySQLValue(nil) != nil {
		t.Fatal("expected nil")
	}

	bytes := []byte("hello world")
	normalized := normalizeMySQLValue(bytes)
	if str, ok := normalized.(string); !ok || str != "hello world" {
		t.Fatalf("expected 'hello world', got %v", normalized)
	}
}
