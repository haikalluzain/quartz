package security

import (
	"fmt"
	"sync"

	"github.com/zalando/go-keyring"
)

const KeyringServiceName = "com.quartz.database.client"

// KeyringService wraps OS keychain access with a synchronized in-memory fallback.
// This prevents development builds on macOS from locking up if OS keychain prompts are dismissed.
type KeyringService struct {
	mu          sync.RWMutex
	memoryStore map[string]string
}

func NewKeyringService() *KeyringService {
	return &KeyringService{
		memoryStore: make(map[string]string),
	}
}

func (s *KeyringService) StorePassword(connectionID, password string) error {
	s.mu.Lock()
	s.memoryStore[connectionID] = password
	s.mu.Unlock()

	if err := keyring.Set(KeyringServiceName, connectionID, password); err != nil {
		// Log or return error, but password remains in session memory
		return fmt.Errorf("keyring set warning: %w", err)
	}
	return nil
}

func (s *KeyringService) GetPassword(connectionID string) (string, error) {
	// First attempt OS keychain
	pw, err := keyring.Get(KeyringServiceName, connectionID)
	if err == nil && pw != "" {
		return pw, nil
	}

	// Fallback to session cache
	s.mu.RLock()
	defer s.mu.RUnlock()
	if val, ok := s.memoryStore[connectionID]; ok {
		return val, nil
	}

	return "", err
}

func (s *KeyringService) DeletePassword(connectionID string) error {
	s.mu.Lock()
	delete(s.memoryStore, connectionID)
	s.mu.Unlock()

	_ = keyring.Delete(KeyringServiceName, connectionID)
	return nil
}
