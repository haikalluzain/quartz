package postgres

import (
	"testing"
	"time"
)

func TestNormalizeValue(t *testing.T) {
	// Nil test
	if val := NormalizeValue(nil); val != nil {
		t.Errorf("expected nil, got %v", val)
	}

	// Time test
	now := time.Date(2026, 9, 11, 10, 0, 0, 0, time.UTC)
	if val := NormalizeValue(now); val != "2026-09-11T10:00:00Z" {
		t.Errorf("expected ISO time string, got %v", val)
	}

	// Valid UTF-8 bytes
	utf8Bytes := []byte("hello postgres")
	if val := NormalizeValue(utf8Bytes); val != "hello postgres" {
		t.Errorf("expected string for UTF-8 bytes, got %v", val)
	}

	// Binary bytea
	binaryBytes := []byte{0xFF, 0xFE, 0x00, 0x01}
	if val := NormalizeValue(binaryBytes); val != "\\xfffe0001" {
		t.Errorf("expected hex encoded bytea, got %v", val)
	}

	// Standard types
	if val := NormalizeValue(12345); val != 12345 {
		t.Errorf("expected int 12345, got %v", val)
	}
	if val := NormalizeValue("text"); val != "text" {
		t.Errorf("expected 'text', got %v", val)
	}
}
