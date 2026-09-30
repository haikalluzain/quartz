package postgres

import (
	"context"
	"fmt"
	"net/url"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"quartz/internal/domain"
)

type PostgresEngine struct {
	mu     sync.RWMutex
	pool   *pgxpool.Pool
	config domain.ConnectionConfig
}

func NewPostgresEngine() *PostgresEngine {
	return &PostgresEngine{}
}

func (e *PostgresEngine) Connect(ctx context.Context, cfg domain.ConnectionConfig) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.pool != nil {
		e.pool.Close()
		e.pool = nil
	}

	dsn := formatDSN(cfg)
	poolConfig, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return fmt.Errorf("invalid postgres connection config: %w", err)
	}

	poolConfig.MaxConns = 10
	poolConfig.MinConns = 1
	poolConfig.MaxConnIdleTime = 5 * time.Minute
	poolConfig.HealthCheckPeriod = 1 * time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return fmt.Errorf("failed to create postgres connection pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return fmt.Errorf("failed to ping postgres server: %w", err)
	}

	e.pool = pool
	e.config = cfg
	return nil
}

func (e *PostgresEngine) Ping(ctx context.Context) error {
	e.mu.RLock()
	pool := e.pool
	e.mu.RUnlock()

	if pool == nil {
		return domain.ErrConnectionNotFound
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return pool.Ping(pingCtx)
}

func (e *PostgresEngine) Disconnect(ctx context.Context) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.pool != nil {
		e.pool.Close()
		e.pool = nil
	}
	return nil
}

func (e *PostgresEngine) Close() error {
	return e.Disconnect(context.Background())
}

func (e *PostgresEngine) Pool() *pgxpool.Pool {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.pool
}

func formatDSN(cfg domain.ConnectionConfig) string {
	port := cfg.Port
	if port == 0 {
		port = 5432
	}

	user := cfg.User
	var userInfo *url.Userinfo
	if cfg.Password != "" {
		userInfo = url.UserPassword(user, cfg.Password)
	} else if user != "" {
		userInfo = url.User(user)
	}

	sslMode := string(cfg.SSLMode)
	if sslMode == "" {
		sslMode = "disable"
	}

	q := url.Values{}
	q.Set("sslmode", sslMode)
	q.Set("connect_timeout", "10")

	for k, v := range cfg.Options {
		q.Set(k, v)
	}

	u := url.URL{
		Scheme:   "postgres",
		User:     userInfo,
		Host:     fmt.Sprintf("%s:%d", cfg.Host, port),
		Path:     cfg.Database,
		RawQuery: q.Encode(),
	}

	return u.String()
}
