package mysql

import (
	"strings"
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
	if !strings.Contains(dsn, "tls=false") {
		t.Fatalf("expected tls=false for SSLModeDisable, got %q", dsn)
	}
}

func TestMySQLEngine_FormatDSN_TLSModesAndSpecialChars(t *testing.T) {
	tests := []struct {
		mode    domain.SSLMode
		wantTLS string
	}{
		{domain.SSLModeDisable, "tls=false"},
		{domain.SSLModeRequire, "tls=skip-verify"},
		{domain.SSLModeVerifyCA, "tls=" + mysqlTLSConfigVerifyCA},
		{domain.SSLModeVerifyFull, "tls=true"},
	}

	for _, tt := range tests {
		cfg := domain.ConnectionConfig{
			Host:     "db.example.com",
			Port:     3306,
			User:     "user",
			Password: "p@ss:w/rd?1#2",
			Database: "prod",
			SSLMode:  tt.mode,
		}
		dsn := formatDSN(cfg)
		if !strings.Contains(dsn, tt.wantTLS) {
			t.Errorf("mode %q: expected DSN to contain %q, got %q", tt.mode, tt.wantTLS, dsn)
		}
		if !strings.Contains(dsn, "p@ss:w/rd?1#2@tcp(db.example.com:3306)/prod") {
			t.Errorf("mode %q: unexpected auth/addr formatting in DSN: %q", tt.mode, dsn)
		}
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

func TestIsExecStatement(t *testing.T) {
	tests := []struct {
		sql  string
		want bool
	}{
		{"SELECT * FROM users;", false},
		{"-- header comment\nINSERT INTO users (name) VALUES ('alice');", true},
		{"/* block comment */ UPDATE users SET active = 1;", true},
		{"# hash comment\nDELETE FROM sessions;", true},
		{"INSERT INTO users (name) VALUES ('bob') RETURNING id;", false},
		{"SHOW TABLES;", false},
		{"ALTER TABLE users ADD COLUMN age INT;", true},
	}

	for _, tt := range tests {
		if got := isExecStatement(tt.sql); got != tt.want {
			t.Errorf("isExecStatement(%q) = %v, want %v", tt.sql, got, tt.want)
		}
	}
}
