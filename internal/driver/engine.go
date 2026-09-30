package driver

import (
	"context"
	"quartz/internal/domain"
)

// Engine defines the common contract that every database engine (PostgreSQL, MySQL, SQLite)
// must implement. This keeps all transport and service layers engine-agnostic.
type Engine interface {
	Connect(ctx context.Context, cfg domain.ConnectionConfig) error
	Ping(ctx context.Context) error
	Disconnect(ctx context.Context) error
	ExecuteQuery(ctx context.Context, query string, opts domain.ExecuteOptions) (*domain.QueryResult, error)
	ExecuteBatch(ctx context.Context, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error)
	ListDatabases(ctx context.Context) ([]domain.DatabaseInfo, error)
	ListSchemas(ctx context.Context) ([]domain.SchemaInfo, error)
	ListTables(ctx context.Context, schema string) ([]domain.TableInfo, error)
	GetTableDetails(ctx context.Context, schema string, table string) (*domain.TableDetails, error)
	GetSchemaCatalog(ctx context.Context, schema string) (map[string]map[string][]string, error)
	Close() error
}
