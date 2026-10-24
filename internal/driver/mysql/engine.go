package mysql

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	mysqlDriver "github.com/go-sql-driver/mysql"
	"quartz/internal/domain"
)

const mysqlTLSConfigVerifyCA = "quartz-verify-ca"

func init() {
	_ = mysqlDriver.RegisterTLSConfig(mysqlTLSConfigVerifyCA, &tls.Config{
		InsecureSkipVerify:    true,
		MinVersion:            tls.VersionTLS12,
		VerifyPeerCertificate: verifyPeerCertCAOnly,
	})
}

func verifyPeerCertCAOnly(rawCerts [][]byte, _ [][]*x509.Certificate) error {
	if len(rawCerts) == 0 {
		return errors.New("tls: no certificates presented by server")
	}
	certs := make([]*x509.Certificate, len(rawCerts))
	for i, asn1Data := range rawCerts {
		cert, err := x509.ParseCertificate(asn1Data)
		if err != nil {
			return fmt.Errorf("tls: failed to parse server certificate: %w", err)
		}
		certs[i] = cert
	}
	intermediates := x509.NewCertPool()
	for _, cert := range certs[1:] {
		intermediates.AddCert(cert)
	}
	_, err := certs[0].Verify(x509.VerifyOptions{
		Intermediates: intermediates,
	})
	return err
}

func escapeBacktick(ident string) string {
	return strings.ReplaceAll(ident, "`", "``")
}

// stripLeadingSQLComments removes leading whitespace, single-line comments (-- or #),
// and block comments (/* ... */) to expose the effective SQL statement verb.
func stripLeadingSQLComments(sqlQuery string) string {
	s := strings.TrimSpace(sqlQuery)
	for len(s) > 0 {
		if strings.HasPrefix(s, "--") || strings.HasPrefix(s, "#") {
			if idx := strings.IndexByte(s, '\n'); idx != -1 {
				s = strings.TrimSpace(s[idx+1:])
			} else {
				return ""
			}
		} else if strings.HasPrefix(s, "/*") {
			if idx := strings.Index(s, "*/"); idx != -1 {
				s = strings.TrimSpace(s[idx+2:])
			} else {
				return ""
			}
		} else {
			break
		}
	}
	return s
}

func isExecStatement(sqlQuery string) bool {
	cleaned := strings.ToUpper(stripLeadingSQLComments(sqlQuery))
	if cleaned == "" {
		return false
	}
	// Statements with a RETURNING clause (e.g. MariaDB INSERT/DELETE ... RETURNING) return rows
	if strings.Contains(cleaned, " RETURNING ") || strings.Contains(cleaned, "\nRETURNING ") {
		return false
	}
	execPrefixes := []string{
		"INSERT",
		"REPLACE",
		"UPDATE",
		"DELETE",
		"CREATE",
		"ALTER",
		"DROP",
		"TRUNCATE",
		"RENAME",
		"SET",
		"USE",
		"GRANT",
		"REVOKE",
	}
	for _, prefix := range execPrefixes {
		if strings.HasPrefix(cleaned, prefix+" ") ||
			strings.HasPrefix(cleaned, prefix+"\t") ||
			strings.HasPrefix(cleaned, prefix+"\n") ||
			strings.HasPrefix(cleaned, prefix+"\r") {
			return true
		}
	}
	return false
}

type MySQLEngine struct {
	mu     sync.RWMutex
	db     *sql.DB
	config domain.ConnectionConfig

	txMu     sync.Mutex
	txMode   string
	activeTx *sql.Tx
}

func NewMySQLEngine() *MySQLEngine {
	return &MySQLEngine{
		txMode: "auto",
	}
}

func resolveMySQLIsoLevel(mode string) sql.IsolationLevel {
	switch strings.ToLower(strings.TrimSpace(mode)) {
	case "read_committed":
		return sql.LevelReadCommitted
	case "repeatable_read":
		return sql.LevelRepeatableRead
	case "serializable":
		return sql.LevelSerializable
	default:
		return sql.LevelDefault
	}
}

func (e *MySQLEngine) SetTransactionMode(ctx context.Context, mode string) error {
	normalized := strings.ToLower(strings.TrimSpace(mode))
	if normalized == "" {
		normalized = "auto"
	}

	e.txMu.Lock()
	defer e.txMu.Unlock()

	if normalized == "auto" && e.activeTx != nil {
		_ = e.activeTx.Rollback()
		e.activeTx = nil
	}

	e.txMode = normalized
	return nil
}

func (e *MySQLEngine) CommitTransaction(ctx context.Context) error {
	e.txMu.Lock()
	defer e.txMu.Unlock()

	if e.activeTx == nil {
		return nil
	}

	err := e.activeTx.Commit()
	e.activeTx = nil
	return err
}

func (e *MySQLEngine) RollbackTransaction(ctx context.Context) error {
	e.txMu.Lock()
	defer e.txMu.Unlock()

	if e.activeTx == nil {
		return nil
	}

	err := e.activeTx.Rollback()
	e.activeTx = nil
	return err
}

func resolveMySQLTLSConfig(sslMode domain.SSLMode) string {
	switch sslMode {
	case domain.SSLModeRequire:
		return "skip-verify"
	case domain.SSLModeVerifyCA:
		return mysqlTLSConfigVerifyCA
	case domain.SSLModeVerifyFull:
		return "true"
	default:
		return "false"
	}
}

func formatDSN(cfg domain.ConnectionConfig) string {
	port := cfg.Port
	if port == 0 {
		port = 3306
	}
	host := cfg.Host
	if host == "" {
		host = "localhost"
	}
	user := cfg.User
	if user == "" {
		user = "root"
	}

	mc := mysqlDriver.NewConfig()
	mc.User = user
	mc.Passwd = cfg.Password
	mc.Net = "tcp"
	mc.Addr = fmt.Sprintf("%s:%d", host, port)
	mc.DBName = cfg.Database
	mc.ParseTime = true
	mc.Loc = time.Local
	mc.Timeout = 10 * time.Second
	mc.TLSConfig = resolveMySQLTLSConfig(cfg.SSLMode)

	if len(cfg.Options) > 0 {
		mc.Params = make(map[string]string, len(cfg.Options))
		for k, v := range cfg.Options {
			mc.Params[k] = v
		}
	}

	return mc.FormatDSN()
}

func (e *MySQLEngine) Connect(ctx context.Context, cfg domain.ConnectionConfig) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	e.txMu.Lock()
	if e.activeTx != nil {
		_ = e.activeTx.Rollback()
		e.activeTx = nil
	}
	e.txMu.Unlock()

	if e.db != nil {
		_ = e.db.Close()
		e.db = nil
	}

	dsn := formatDSN(cfg)
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		return fmt.Errorf("failed to open mysql connection: %w", err)
	}

	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(2)
	db.SetConnMaxIdleTime(5 * time.Minute)

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	if err := db.PingContext(pingCtx); err != nil {
		_ = db.Close()
		return fmt.Errorf("failed to ping mysql server: %w", err)
	}

	e.db = db
	e.config = cfg
	return nil
}

func (e *MySQLEngine) Ping(ctx context.Context) error {
	e.mu.RLock()
	db := e.db
	e.mu.RUnlock()

	if db == nil {
		return domain.ErrConnectionNotFound
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return db.PingContext(pingCtx)
}

func (e *MySQLEngine) Disconnect(ctx context.Context) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	e.txMu.Lock()
	if e.activeTx != nil {
		_ = e.activeTx.Rollback()
		e.activeTx = nil
	}
	e.txMu.Unlock()

	if e.db != nil {
		_ = e.db.Close()
		e.db = nil
	}
	return nil
}

func (e *MySQLEngine) Close() error {
	return e.Disconnect(context.Background())
}

func (e *MySQLEngine) DB() *sql.DB {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.db
}

func (e *MySQLEngine) ExecuteQuery(ctx context.Context, sqlQuery string, opts domain.ExecuteOptions) (*domain.QueryResult, error) {
	e.mu.RLock()
	db := e.db
	e.mu.RUnlock()

	if db == nil {
		return nil, domain.ErrConnectionNotFound
	}

	timeout := opts.TimeoutSeconds
	if timeout <= 0 {
		timeout = 30
	}
	queryCtx, cancel := context.WithTimeout(ctx, time.Duration(timeout)*time.Second)
	defer cancel()

	limit := opts.Limit
	if limit <= 0 {
		limit = 1000
	}

	start := time.Now()
	trimmedUpper := strings.TrimSuffix(strings.TrimSpace(strings.ToUpper(stripLeadingSQLComments(sqlQuery))), ";")

	e.txMu.Lock()
	manualMode := e.txMode != "" && e.txMode != "auto"
	if manualMode || e.activeTx != nil {
		if trimmedUpper == "COMMIT" {
			e.txMu.Unlock()
			err := e.CommitTransaction(queryCtx)
			duration := float64(time.Since(start).Microseconds()) / 1000.0
			if err != nil {
				return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
			}
			return &domain.QueryResult{Columns: []domain.ColumnDef{}, Rows: [][]any{}, DurationMs: duration}, nil
		}
		if trimmedUpper == "ROLLBACK" {
			e.txMu.Unlock()
			err := e.RollbackTransaction(queryCtx)
			duration := float64(time.Since(start).Microseconds()) / 1000.0
			if err != nil {
				return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
			}
			return &domain.QueryResult{Columns: []domain.ColumnDef{}, Rows: [][]any{}, DurationMs: duration}, nil
		}
	}

	var execFn func(context.Context, string, ...any) (sql.Result, error) = db.ExecContext
	var queryFn func(context.Context, string, ...any) (*sql.Rows, error) = db.QueryContext

	if manualMode {
		defer e.txMu.Unlock()
		if e.activeTx == nil {
			tx, err := db.BeginTx(queryCtx, &sql.TxOptions{Isolation: resolveMySQLIsoLevel(e.txMode)})
			if err != nil {
				duration := float64(time.Since(start).Microseconds()) / 1000.0
				return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
			}
			e.activeTx = tx
		}
		execFn = e.activeTx.ExecContext
		queryFn = e.activeTx.QueryContext
	} else {
		e.txMu.Unlock()
	}

	if isExecStatement(sqlQuery) {
		res, err := execFn(queryCtx, sqlQuery)
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		if err != nil {
			return &domain.QueryResult{
				DurationMs:     duration,
				ExecutionError: err.Error(),
			}, err
		}

		affected, _ := res.RowsAffected()
		return &domain.QueryResult{
			Columns:      []domain.ColumnDef{},
			Rows:         [][]any{},
			RowsAffected: affected,
			DurationMs:   duration,
		}, nil
	}

	rows, err := queryFn(queryCtx, sqlQuery)
	if err != nil {
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		return &domain.QueryResult{
			DurationMs:     duration,
			ExecutionError: err.Error(),
		}, err
	}
	defer rows.Close()

	colNames, err := rows.Columns()
	if err != nil {
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		return &domain.QueryResult{
			DurationMs:     duration,
			ExecutionError: err.Error(),
		}, err
	}

	colTypes, _ := rows.ColumnTypes()
	columns := make([]domain.ColumnDef, len(colNames))
	for i, name := range colNames {
		dataType := "VARCHAR"
		if i < len(colTypes) && colTypes[i] != nil {
			dataType = colTypes[i].DatabaseTypeName()
		}
		columns[i] = domain.ColumnDef{
			Name:     name,
			DataType: dataType,
			Nullable: true,
		}
	}

	resultRows := make([][]any, 0, 100)
	var hasMore bool

	for rows.Next() {
		if len(resultRows) >= limit {
			hasMore = true
			break
		}

		rawValues := make([]any, len(columns))
		pointers := make([]any, len(columns))
		for i := range rawValues {
			pointers[i] = &rawValues[i]
		}

		if err := rows.Scan(pointers...); err != nil {
			duration := float64(time.Since(start).Microseconds()) / 1000.0
			return &domain.QueryResult{
				Columns:        columns,
				Rows:           resultRows,
				DurationMs:     duration,
				ExecutionError: fmt.Sprintf("error scanning row: %v", err),
			}, err
		}

		row := make([]any, len(columns))
		for i, val := range rawValues {
			row[i] = normalizeMySQLValue(val)
		}
		resultRows = append(resultRows, row)
	}

	if err := rows.Err(); err != nil {
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		return &domain.QueryResult{
			Columns:        columns,
			Rows:           resultRows,
			DurationMs:     duration,
			ExecutionError: err.Error(),
		}, err
	}

	duration := float64(time.Since(start).Microseconds()) / 1000.0
	return &domain.QueryResult{
		Columns:      columns,
		Rows:         resultRows,
		RowsAffected: int64(len(resultRows)),
		DurationMs:   duration,
		HasMore:      hasMore,
	}, nil
}

// ExecuteBatch runs an array of SQL statements within a single atomic transaction.
func (e *MySQLEngine) ExecuteBatch(ctx context.Context, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error) {
	e.mu.RLock()
	db := e.db
	e.mu.RUnlock()

	if db == nil {
		return nil, domain.ErrConnectionNotFound
	}

	timeout := opts.TimeoutSeconds
	if timeout <= 0 {
		timeout = 60
	}
	queryCtx, cancel := context.WithTimeout(ctx, time.Duration(timeout)*time.Second)
	defer cancel()

	tx, err := db.BeginTx(queryCtx, nil)
	if err != nil {
		return &domain.BatchResult{
			Success:     false,
			FailedIndex: -1,
			Error:       fmt.Sprintf("failed to begin transaction: %v", err),
		}, err
	}
	defer tx.Rollback()

	executedCount := 0
	for i, stmt := range statements {
		trimmed := strings.TrimSpace(stmt)
		if trimmed == "" {
			continue
		}
		_, err := tx.ExecContext(queryCtx, trimmed)
		if err != nil {
			_ = tx.Rollback()
			return &domain.BatchResult{
				Success:         false,
				ExecutedCount:   executedCount,
				FailedIndex:     i,
				FailedStatement: trimmed,
				Error:           err.Error(),
			}, err
		}
		executedCount++
	}

	if err := tx.Commit(); err != nil {
		return &domain.BatchResult{
			Success:         false,
			ExecutedCount:   executedCount,
			FailedIndex:     -1,
			FailedStatement: "COMMIT",
			Error:           fmt.Sprintf("failed to commit transaction: %v", err),
		}, err
	}

	return &domain.BatchResult{
		Success:       true,
		ExecutedCount: executedCount,
		FailedIndex:   -1,
	}, nil
}

func normalizeMySQLValue(val any) any {
	if val == nil {
		return nil
	}

	switch v := val.(type) {
	case time.Time:
		return v.Format(time.RFC3339Nano)
	case *time.Time:
		if v == nil {
			return nil
		}
		return v.Format(time.RFC3339Nano)
	case []byte:
		if utf8.Valid(v) {
			return string(v)
		}
		return "\\x" + hex.EncodeToString(v)
	case fmt.Stringer:
		return v.String()
	default:
		return v
	}
}

func (e *MySQLEngine) ListDatabases(ctx context.Context) ([]domain.DatabaseInfo, error) {
	db := e.DB()
	if db == nil {
		return nil, domain.ErrConnectionNotFound
	}

	query := `
		SELECT 
			s.schema_name,
			COALESCE(SUM(t.data_length + t.index_length), 0) AS total_bytes,
			s.schema_name = COALESCE(DATABASE(), '') AS is_current
		FROM information_schema.schemata s
		LEFT JOIN information_schema.tables t ON s.schema_name = t.table_schema
		WHERE s.schema_name NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')
		GROUP BY s.schema_name
		ORDER BY (s.schema_name = COALESCE(DATABASE(), '')) DESC, s.schema_name ASC;
	`

	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		// Fallback to simple SHOW DATABASES if information_schema permission is restricted
		fallbackRows, fbErr := db.QueryContext(ctx, "SHOW DATABASES")
		if fbErr != nil {
			return nil, fmt.Errorf("failed listing databases: %w", err)
		}
		defer fallbackRows.Close()

		var databases []domain.DatabaseInfo
		for fallbackRows.Next() {
			var name string
			if err := fallbackRows.Scan(&name); err == nil {
				if name != "information_schema" && name != "performance_schema" && name != "mysql" && name != "sys" {
					databases = append(databases, domain.DatabaseInfo{
						Name:       name,
						IsCurrent:  name == e.config.Database,
						SizePretty: "0 B",
					})
				}
			}
		}
		return databases, nil
	}
	defer rows.Close()

	var databases []domain.DatabaseInfo
	for rows.Next() {
		var name string
		var totalBytes int64
		var isCurrent bool
		if err := rows.Scan(&name, &totalBytes, &isCurrent); err != nil {
			return nil, fmt.Errorf("failed scanning database: %w", err)
		}
		databases = append(databases, domain.DatabaseInfo{
			Name:       name,
			IsCurrent:  isCurrent,
			SizePretty: formatByteSize(totalBytes),
		})
	}

	return databases, rows.Err()
}

func (e *MySQLEngine) ListSchemas(ctx context.Context) ([]domain.SchemaInfo, error) {
	db := e.DB()
	if db == nil {
		return nil, domain.ErrConnectionNotFound
	}

	// In MySQL, schemas are databases. List active database or all databases as schemas.
	query := `
		SELECT 
			table_schema AS schema_name,
			COUNT(DISTINCT CASE WHEN table_type = 'BASE TABLE' THEN table_name END) AS table_count,
			COUNT(DISTINCT CASE WHEN table_type = 'VIEW' THEN table_name END) AS view_count
		FROM information_schema.tables
		WHERE table_schema NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')
		  AND (DATABASE() IS NULL OR DATABASE() = '' OR table_schema = DATABASE())
		GROUP BY table_schema
		ORDER BY table_schema ASC;
	`

	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("failed to list schemas: %w", err)
	}
	defer rows.Close()

	var schemas []domain.SchemaInfo
	for rows.Next() {
		var sc domain.SchemaInfo
		if err := rows.Scan(&sc.Name, &sc.TableCount, &sc.ViewCount); err != nil {
			return nil, fmt.Errorf("failed scanning schema: %w", err)
		}
		schemas = append(schemas, sc)
	}

	if len(schemas) == 0 && e.config.Database != "" {
		schemas = append(schemas, domain.SchemaInfo{
			Name:       e.config.Database,
			TableCount: 0,
			ViewCount:  0,
		})
	}

	return schemas, rows.Err()
}

func (e *MySQLEngine) ListTables(ctx context.Context, schema string) ([]domain.TableInfo, error) {
	db := e.DB()
	if db == nil {
		return nil, domain.ErrConnectionNotFound
	}

	query := `
		SELECT 
			t.table_schema,
			t.table_name,
			t.table_type,
			(
				SELECT COUNT(*) 
				FROM information_schema.columns c 
				WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name
			) AS column_count,
			COALESCE(t.table_rows, 0) AS estimated_row_count,
			COALESCE(t.data_length + t.index_length, 0) AS total_bytes
		FROM information_schema.tables t
		WHERE t.table_schema = ?
		ORDER BY t.table_name ASC;
	`

	rows, err := db.QueryContext(ctx, query, schema)
	if err != nil {
		return nil, fmt.Errorf("failed to list tables: %w", err)
	}
	defer rows.Close()

	var tables []domain.TableInfo
	for rows.Next() {
		var tbl domain.TableInfo
		var totalBytes int64
		if err := rows.Scan(&tbl.Schema, &tbl.Name, &tbl.Type, &tbl.ColumnCount, &tbl.EstimatedRowCount, &totalBytes); err != nil {
			return nil, fmt.Errorf("failed scanning table: %w", err)
		}
		tbl.TotalSizePretty = formatByteSize(totalBytes)
		tables = append(tables, tbl)
	}

	return tables, rows.Err()
}

func (e *MySQLEngine) GetTableDetails(ctx context.Context, schema string, table string) (*domain.TableDetails, error) {
	db := e.DB()
	if db == nil {
		return nil, domain.ErrConnectionNotFound
	}

	// 1. Column Metadata
	colQuery := `
		SELECT 
			column_name,
			data_type,
			COALESCE(column_type, '') AS column_type,
			is_nullable = 'YES' AS is_nullable,
			COALESCE(column_default, '') AS default_value,
			column_key = 'PRI' AS is_primary_key,
			ordinal_position,
			COALESCE(extra, '') LIKE '%auto_increment%' AS is_auto_increment,
			COALESCE(extra, '') AS extra
		FROM information_schema.columns
		WHERE table_schema = ? AND table_name = ?
		ORDER BY ordinal_position ASC;
	`

	colRows, err := db.QueryContext(ctx, colQuery, schema, table)
	if err != nil {
		return nil, fmt.Errorf("failed querying columns: %w", err)
	}
	defer colRows.Close()

	var columns []domain.ColumnInfo
	for colRows.Next() {
		var c domain.ColumnInfo
		var colType string
		if err := colRows.Scan(&c.Name, &c.DataType, &colType, &c.IsNullable, &c.DefaultValue, &c.IsPrimaryKey, &c.OrdinalPosition, &c.IsAutoIncrement, &c.Extra); err != nil {
			return nil, fmt.Errorf("failed scanning column: %w", err)
		}
		if strings.EqualFold(c.DataType, "enum") || strings.HasPrefix(strings.ToLower(colType), "enum(") {
			c.EnumValues = parseMySQLEnumValues(colType)
		} else if colType != "" {
			c.DataType = colType
		}
		columns = append(columns, c)
	}

	// 2. Constraints & Foreign Keys
	conQuery := `
		SELECT 
			tc.constraint_name,
			tc.constraint_type,
			kcu.column_name,
			COALESCE(kcu.referenced_table_schema, '') AS foreign_schema,
			COALESCE(kcu.referenced_table_name, '') AS foreign_table,
			COALESCE(kcu.referenced_column_name, '') AS foreign_column
		FROM information_schema.table_constraints tc
		JOIN information_schema.key_column_usage kcu
		  ON tc.constraint_schema = kcu.constraint_schema
		 AND tc.table_name = kcu.table_name
		 AND tc.constraint_name = kcu.constraint_name
		WHERE tc.table_schema = ? AND tc.table_name = ?
		ORDER BY tc.constraint_name ASC;
	`

	conRows, err := db.QueryContext(ctx, conQuery, schema, table)
	var constraints []domain.ConstraintInfo
	if err == nil {
		defer conRows.Close()
		for conRows.Next() {
			var con domain.ConstraintInfo
			if err := conRows.Scan(&con.Name, &con.Type, &con.ColumnName, &con.ForeignSchema, &con.ForeignTable, &con.ForeignColumn); err == nil {
				constraints = append(constraints, con)
			}
		}
	}

	// 3. Indexes
	idxQuery := `
		SELECT 
			index_name,
			index_type,
			non_unique = 0 AS is_unique,
			index_name = 'PRIMARY' AS is_primary,
			column_name
		FROM information_schema.statistics
		WHERE table_schema = ? AND table_name = ?
		ORDER BY index_name ASC, seq_in_index ASC;
	`

	idxRows, err := db.QueryContext(ctx, idxQuery, schema, table)
	var indexes []domain.IndexInfo
	if err == nil {
		defer idxRows.Close()
		idxMap := make(map[string]*domain.IndexInfo)
		for idxRows.Next() {
			var name, idxType, colName string
			var isUnique, isPrimary bool
			if err := idxRows.Scan(&name, &idxType, &isUnique, &isPrimary, &colName); err == nil {
				if existing, exists := idxMap[name]; exists {
					existing.Columns = append(existing.Columns, colName)
				} else {
					idxMap[name] = &domain.IndexInfo{
						Name:      name,
						Type:      idxType,
						IsUnique:  isUnique,
						IsPrimary: isPrimary,
						Columns:   []string{colName},
					}
				}
			}
		}
		for _, idx := range idxMap {
			indexes = append(indexes, *idx)
		}
	}

	// 4. DDL
	var ddl string
	createRow := db.QueryRowContext(ctx, fmt.Sprintf("SHOW CREATE TABLE `%s`.`%s`", escapeBacktick(schema), escapeBacktick(table)))
	var dummyTableName string
	_ = createRow.Scan(&dummyTableName, &ddl)

	return &domain.TableDetails{
		Table: domain.TableInfo{
			Schema:      schema,
			Name:        table,
			Type:        "BASE TABLE",
			ColumnCount: len(columns),
		},
		Columns:     columns,
		Constraints: constraints,
		Indexes:     indexes,
		DDL:         ddl,
	}, nil
}

func formatByteSize(b int64) string {
	const unit = 1024
	if b < unit {
		return fmt.Sprintf("%d B", b)
	}
	div, exp := int64(unit), 0
	for n := b / unit; n >= unit; n /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %cB", float64(b)/float64(div), "KMGTPE"[exp])
}

// GetSchemaCatalog fetches all tables and their columns in the database for autocompletion.
// It returns a mapping: map[schemaName]map[tableName][]columnNames.
func (e *MySQLEngine) GetSchemaCatalog(ctx context.Context, schema string) (map[string]map[string][]string, error) {
	db := e.DB()
	if db == nil {
		return nil, domain.ErrConnectionNotFound
	}

	catalog := make(map[string]map[string][]string)

	var tblQuery string
	var colQuery string
	var args []any

	if schema != "" {
		tblQuery = `
			SELECT table_schema, table_name
			FROM information_schema.tables
			WHERE table_schema = ?
			ORDER BY table_name ASC;
		`
		colQuery = `
			SELECT table_schema, table_name, column_name
			FROM information_schema.columns
			WHERE table_schema = ?
			ORDER BY table_schema ASC, table_name ASC, ordinal_position ASC;
		`
		args = append(args, schema)
	} else {
		tblQuery = `
			SELECT table_schema, table_name
			FROM information_schema.tables
			WHERE table_schema = DATABASE()
			ORDER BY table_name ASC;
		`
		colQuery = `
			SELECT table_schema, table_name, column_name
			FROM information_schema.columns
			WHERE table_schema = DATABASE()
			ORDER BY table_schema ASC, table_name ASC, ordinal_position ASC;
		`
	}

	tblRows, err := db.QueryContext(ctx, tblQuery, args...)
	if err == nil {
		defer tblRows.Close()
		for tblRows.Next() {
			var sName, tName string
			if err := tblRows.Scan(&sName, &tName); err == nil {
				if _, exists := catalog[sName]; !exists {
					catalog[sName] = make(map[string][]string)
				}
				if _, exists := catalog[sName][tName]; !exists {
					catalog[sName][tName] = []string{}
				}
			}
		}
	}

	rows, err := db.QueryContext(ctx, colQuery, args...)
	if err != nil {
		if len(catalog) > 0 {
			return catalog, nil
		}
		return nil, fmt.Errorf("failed querying schema catalog: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var sName, tName, cName string
		if err := rows.Scan(&sName, &tName, &cName); err != nil {
			return nil, fmt.Errorf("failed scanning catalog row: %w", err)
		}
		if _, exists := catalog[sName]; !exists {
			catalog[sName] = make(map[string][]string)
		}
		catalog[sName][tName] = append(catalog[sName][tName], cName)
	}

	return catalog, rows.Err()
}

func parseMySQLEnumValues(colType string) []string {
	colType = strings.TrimSpace(colType)
	if !strings.HasPrefix(strings.ToLower(colType), "enum(") || !strings.HasSuffix(colType, ")") {
		return nil
	}
	inner := colType[5 : len(colType)-1]
	var values []string
	var current strings.Builder
	inQuote := false
	for i := 0; i < len(inner); i++ {
		ch := inner[i]
		if ch == '\'' {
			if inQuote && i+1 < len(inner) && inner[i+1] == '\'' {
				current.WriteByte('\'')
				i++
			} else {
				inQuote = !inQuote
			}
		} else if ch == ',' && !inQuote {
			values = append(values, current.String())
			current.Reset()
		} else if inQuote {
			current.WriteByte(ch)
		}
	}
	if current.Len() > 0 || inQuote {
		values = append(values, current.String())
	}
	return values
}

