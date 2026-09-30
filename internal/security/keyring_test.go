package security

import (
	"testing"
)

func TestKeyringService_MemoryFallback(t *testing.T) {
	svc := NewKeyringService()
	connID := "test-conn-123"
	secret := "super-secret-password"

	// Store password
	_ = svc.StorePassword(connID, secret)

	// Retrieve password
	got, err := svc.GetPassword(connID)
	if err != nil && got == "" {
		t.Fatalf("expected password retrieved from fallback, got error: %v", err)
	}
	if got != secret {
		t.Errorf("expected %q, got %q", secret, got)
	}

	// Delete password
	_ = svc.DeletePassword(connID)
	afterDelete, _ := svc.GetPassword(connID)
	if afterDelete != "" {
		t.Errorf("expected empty password after deletion, got %q", afterDelete)
	}
}
