package driver

import (
	"context"
	"quartz/internal/domain"
)

type Engine interface {
	Connect(ctx context.Context, cfg domain.ConnectionConfig) error
	Ping(ctx context.Context) error
	Disconnect(ctx context.Context) error
	Close() error

	ExecuteQuery(ctx context.Context, sqlQuery string, opts domain.ExecuteOptions) (*domain.QueryResult, error)
	ExecuteBatch(ctx context.Context, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error)

	ListDatabases(ctx context.Context) ([]domain.DatabaseInfo, error)
	ListSchemas(ctx context.Context) ([]domain.SchemaInfo, error)
	ListTables(ctx context.Context, schema string) ([]domain.TableInfo, error)
	GetTableDetails(ctx context.Context, schema string, table string) (*domain.TableDetails, error)
	GetSchemaCatalog(ctx context.Context, schema string) (map[string]map[string][]string, error)
}

// TransactionalEngine is an optional interface implemented by SQL engines that support
// manual session transactions and configurable isolation levels across queries.
type TransactionalEngine interface {
	SetTransactionMode(ctx context.Context, mode string) error
	CommitTransaction(ctx context.Context) error
	RollbackTransaction(ctx context.Context) error
}
