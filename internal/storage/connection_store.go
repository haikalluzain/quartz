package storage

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/google/uuid"
	"quartz/internal/domain"
)

// ConnectionStore persists database connection metadata locally on disk.
// Passwords are never saved in cleartext on disk; they remain managed via OS Keychain.
type ConnectionStore struct {
	mu       sync.RWMutex
	filePath string
}

// NewConnectionStore initializes a store using the standard OS configuration directory.
func NewConnectionStore() (*ConnectionStore, error) {
	filePath, err := getDefaultStorePath()
	if err != nil {
		return nil, fmt.Errorf("failed resolving storage path: %w", err)
	}
	return NewConnectionStoreWithPath(filePath), nil
}

// NewConnectionStoreWithPath initializes a store targeting an explicit file path.
func NewConnectionStoreWithPath(filePath string) *ConnectionStore {
	return &ConnectionStore{
		filePath: filePath,
	}
}

func getDefaultStorePath() (string, error) {
	configDir, err := os.UserConfigDir()
	if err != nil || configDir == "" {
		homeDir, hErr := os.UserHomeDir()
		if hErr != nil {
			return "connections.json", nil
		}
		configDir = filepath.Join(homeDir, ".quartz")
	} else {
		configDir = filepath.Join(configDir, "quartz")
	}

	if err := os.MkdirAll(configDir, 0700); err != nil {
		return "", fmt.Errorf("failed creating config directory %s: %w", configDir, err)
	}

	return filepath.Join(configDir, "connections.json"), nil
}

// Load reads all saved connection configurations from disk.
func (s *ConnectionStore) Load() ([]domain.ConnectionConfig, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	data, err := os.ReadFile(s.filePath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []domain.ConnectionConfig{}, nil
		}
		return nil, fmt.Errorf("failed reading connections file: %w", err)
	}

	if len(data) == 0 {
		return []domain.ConnectionConfig{}, nil
	}

	var configs []domain.ConnectionConfig
	if err := json.Unmarshal(data, &configs); err != nil {
		return nil, fmt.Errorf("failed parsing connections JSON: %w", err)
	}

	// Sanitize: ensure no cleartext passwords escape from disk
	for i := range configs {
		configs[i].Password = ""
	}

	return configs, nil
}

// Save inserts or updates a connection configuration on disk.
func (s *ConnectionStore) Save(cfg domain.ConnectionConfig) (*domain.ConnectionConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if cfg.ID == "" {
		cfg.ID = uuid.New().String()
	}

	now := time.Now().UTC().Format(time.RFC3339)
	if cfg.CreatedAt == "" {
		cfg.CreatedAt = now
	}
	cfg.UpdatedAt = now

	// Ensure directory exists
	dir := filepath.Dir(s.filePath)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, fmt.Errorf("failed creating directory %s: %w", dir, err)
	}

	var existing []domain.ConnectionConfig
	data, err := os.ReadFile(s.filePath)
	if err == nil && len(data) > 0 {
		_ = json.Unmarshal(data, &existing)
	}

	// Sanitize target config to never persist cleartext password
	sanitized := cfg
	sanitized.Password = ""

	found := false
	for i, item := range existing {
		if item.ID == sanitized.ID {
			existing[i] = sanitized
			found = true
			break
		}
	}
	if !found {
		existing = append(existing, sanitized)
	}

	marshaled, err := json.MarshalIndent(existing, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed marshaling connections: %w", err)
	}

	// Atomic write using temp file
	tmpFile := s.filePath + ".tmp"
	if err := os.WriteFile(tmpFile, marshaled, 0600); err != nil {
		return nil, fmt.Errorf("failed writing temp connections file: %w", err)
	}

	if err := os.Rename(tmpFile, s.filePath); err != nil {
		return nil, fmt.Errorf("failed committing connections file: %w", err)
	}

	return &sanitized, nil
}

// Delete removes a connection configuration by ID.
func (s *ConnectionStore) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	data, err := os.ReadFile(s.filePath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return fmt.Errorf("failed reading connections file: %w", err)
	}

	var existing []domain.ConnectionConfig
	if len(data) > 0 {
		if err := json.Unmarshal(data, &existing); err != nil {
			return fmt.Errorf("failed parsing connections JSON: %w", err)
		}
	}

	filtered := make([]domain.ConnectionConfig, 0, len(existing))
	for _, item := range existing {
		if item.ID != id {
			filtered = append(filtered, item)
		}
	}

	marshaled, err := json.MarshalIndent(filtered, "", "  ")
	if err != nil {
		return fmt.Errorf("failed marshaling filtered connections: %w", err)
	}

	tmpFile := s.filePath + ".tmp"
	if err := os.WriteFile(tmpFile, marshaled, 0600); err != nil {
		return fmt.Errorf("failed writing temp connections file: %w", err)
	}

	if err := os.Rename(tmpFile, s.filePath); err != nil {
		return fmt.Errorf("failed committing connections file: %w", err)
	}

	return nil
}

// Get retrieves a single connection by ID.
func (s *ConnectionStore) Get(id string) (*domain.ConnectionConfig, error) {
	configs, err := s.Load()
	if err != nil {
		return nil, err
	}
	for _, cfg := range configs {
		if cfg.ID == id {
			return &cfg, nil
		}
	}
	return nil, domain.ErrConnectionNotFound
}
