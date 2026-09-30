package wails

import (
	"context"
	"time"

	"quartz/internal/domain"
	"quartz/internal/service"
)

type DatabaseService struct {
	manager *service.ConnectionManager
}

func NewDatabaseService(manager *service.ConnectionManager) *DatabaseService {
	return &DatabaseService{
		manager: manager,
	}
}

func (s *DatabaseService) TestConnection(cfg domain.ConnectionConfig) (*domain.TestConnectionResult, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return s.manager.TestConnection(ctx, cfg)
}

func (s *DatabaseService) Connect(cfg domain.ConnectionConfig) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return s.manager.Connect(ctx, cfg)
}

func (s *DatabaseService) Disconnect(connID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return s.manager.Disconnect(ctx, connID)
}

func (s *DatabaseService) ExecuteQuery(connID string, sqlQuery string, limit int) (*domain.QueryResult, error) {
	if limit <= 0 {
		limit = 1000
	}
	opts := domain.ExecuteOptions{
		Limit:          limit,
		TimeoutSeconds: 60,
	}
	ctx := context.Background()
	return s.manager.ExecuteQuery(ctx, connID, sqlQuery, opts)
}

func (s *DatabaseService) ListDatabases(connID string) ([]domain.DatabaseInfo, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return s.manager.ListDatabases(ctx, connID)
}

func (s *DatabaseService) ListSchemas(connID string) ([]domain.SchemaInfo, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return s.manager.ListSchemas(ctx, connID)
}

func (s *DatabaseService) ListTables(connID string, schema string) ([]domain.TableInfo, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return s.manager.ListTables(ctx, connID, schema)
}

func (s *DatabaseService) GetTableDetails(connID string, schema string, table string) (*domain.TableDetails, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	return s.manager.GetTableDetails(ctx, connID, schema, table)
}

func (s *DatabaseService) GetSchemaCatalog(connID string, schema string) (map[string]map[string][]string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return s.manager.GetSchemaCatalog(ctx, connID, schema)
}

func (s *DatabaseService) EnsureDatabaseConnection(parentConnID string, dbName string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return s.manager.EnsureDatabaseConnection(ctx, parentConnID, dbName)
}

func (s *DatabaseService) ListSchemasForDatabase(parentConnID string, dbName string) ([]domain.SchemaInfo, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return s.manager.ListSchemasForDatabase(ctx, parentConnID, dbName)
}

func (s *DatabaseService) ListTablesForDatabase(parentConnID string, dbName string, schema string) ([]domain.TableInfo, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return s.manager.ListTablesForDatabase(ctx, parentConnID, dbName, schema)
}

func (s *DatabaseService) GetTableDetailsForDatabase(parentConnID string, dbName string, schema string, table string) (*domain.TableDetails, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	return s.manager.GetTableDetailsForDatabase(ctx, parentConnID, dbName, schema, table)
}

func (s *DatabaseService) GetSchemaCatalogForDatabase(parentConnID string, dbName string, schema string) (map[string]map[string][]string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return s.manager.GetSchemaCatalogForDatabase(ctx, parentConnID, dbName, schema)
}

func (s *DatabaseService) ExecuteQueryForDatabase(parentConnID string, dbName string, schema string, sqlQuery string, limit int) (*domain.QueryResult, error) {
	if limit <= 0 {
		limit = 1000
	}
	opts := domain.ExecuteOptions{
		Limit:          limit,
		TimeoutSeconds: 60,
		Schema:         schema,
	}
	ctx := context.Background()
	return s.manager.ExecuteQueryForDatabase(ctx, parentConnID, dbName, sqlQuery, opts)
}

func (s *DatabaseService) ExecuteBatchForDatabase(parentConnID string, dbName string, schema string, statements []string) (*domain.BatchResult, error) {
	opts := domain.ExecuteOptions{
		TimeoutSeconds: 60,
		Schema:         schema,
	}
	ctx := context.Background()
	return s.manager.ExecuteBatchForDatabase(ctx, parentConnID, dbName, statements, opts)
}

func (s *DatabaseService) ListSavedConnections() ([]domain.ConnectionConfig, error) {
	return s.manager.ListSavedConnections()
}

func (s *DatabaseService) SaveConnection(cfg domain.ConnectionConfig) (*domain.ConnectionConfig, error) {
	return s.manager.SaveConnection(cfg)
}

func (s *DatabaseService) DeleteConnection(id string) error {
	return s.manager.DeleteConnection(id)
}

