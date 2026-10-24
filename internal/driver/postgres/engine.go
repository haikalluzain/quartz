package postgres

import (
	"context"
	"fmt"
	"net/url"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"quartz/internal/domain"
)

type PostgresEngine struct {
	mu     sync.RWMutex
	pool   *pgxpool.Pool
	config domain.ConnectionConfig

	txMu       sync.Mutex
	txMode     string
	activeConn *pgxpool.Conn
	activeTx   pgx.Tx
}

func NewPostgresEngine() *PostgresEngine {
	return &PostgresEngine{
		txMode: "auto",
	}
}

func formatDSN(cfg domain.ConnectionConfig) string {
	port := cfg.Port
	if port == 0 {
		port = 5432
	}
	host := cfg.Host
	if host == "" {
		host = "localhost"
	}
	sslMode := string(cfg.SSLMode)
	if sslMode == "" {
		sslMode = "disable"
	}

	u := &url.URL{
		Scheme: "postgres",
		Host:   fmt.Sprintf("%s:%d", host, port),
		Path:   cfg.Database,
	}

	if cfg.User != "" {
		if cfg.Password != "" {
			u.User = url.UserPassword(cfg.User, cfg.Password)
		} else {
			u.User = url.User(cfg.User)
		}
	}

	q := u.Query()
	q.Set("sslmode", sslMode)
	for k, v := range cfg.Options {
		q.Set(k, v)
	}
	u.RawQuery = q.Encode()

	return u.String()
}

func (e *PostgresEngine) Connect(ctx context.Context, cfg domain.ConnectionConfig) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	e.cleanupActiveTxLocked(ctx)

	if e.pool != nil {
		e.pool.Close()
		e.pool = nil
	}

	dsn := formatDSN(cfg)
	poolConfig, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return fmt.Errorf("failed to parse postgres config: %w", err)
	}

	poolConfig.MaxConns = 10
	poolConfig.MinConns = 1
	poolConfig.MaxConnIdleTime = 5 * time.Minute
	poolConfig.HealthCheckPeriod = 1 * time.Minute

	connectCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	pool, err := pgxpool.NewWithConfig(connectCtx, poolConfig)
	if err != nil {
		return fmt.Errorf("failed to create connection pool: %w", err)
	}

	if err := pool.Ping(connectCtx); err != nil {
		pool.Close()
		return fmt.Errorf("failed to ping database: %w", err)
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

func (e *PostgresEngine) cleanupActiveTxLocked(ctx context.Context) {
	e.txMu.Lock()
	defer e.txMu.Unlock()
	if e.activeTx != nil {
		rollbackCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
		_ = e.activeTx.Rollback(rollbackCtx)
		cancel()
		e.activeTx = nil
	}
	if e.activeConn != nil {
		e.activeConn.Release()
		e.activeConn = nil
	}
}

func (e *PostgresEngine) Disconnect(ctx context.Context) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	e.cleanupActiveTxLocked(ctx)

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
