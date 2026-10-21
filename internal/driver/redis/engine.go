package redis

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	goredis "github.com/redis/go-redis/v9"
	"quartz/internal/domain"
)

type RedisEngine struct {
	mu     sync.RWMutex
	client *goredis.Client
	config domain.ConnectionConfig
}

func NewRedisEngine() *RedisEngine {
	return &RedisEngine{}
}

func parseRedisDB(dbStr string) int {
	clean := strings.TrimPrefix(strings.TrimSpace(dbStr), "db")
	if val, err := strconv.Atoi(clean); err == nil && val >= 0 {
		return val
	}
	return 0
}

func buildRedisTLSConfig(host string, sslMode domain.SSLMode) *tls.Config {
	switch sslMode {
	case domain.SSLModeRequire:
		return &tls.Config{
			InsecureSkipVerify: true,
			MinVersion:         tls.VersionTLS12,
		}
	case domain.SSLModeVerifyCA:
		return &tls.Config{
			InsecureSkipVerify: true,
			MinVersion:         tls.VersionTLS12,
			VerifyPeerCertificate: func(rawCerts [][]byte, _ [][]*x509.Certificate) error {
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
			},
		}
	case domain.SSLModeVerifyFull:
		return &tls.Config{
			ServerName: host,
			MinVersion: tls.VersionTLS12,
		}
	default:
		return nil
	}
}

func (e *RedisEngine) Connect(ctx context.Context, cfg domain.ConnectionConfig) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.client != nil {
		_ = e.client.Close()
		e.client = nil
	}

	port := cfg.Port
	if port == 0 {
		port = 6379
	}
	host := cfg.Host
	if host == "" {
		host = "localhost"
	}

	opt := &goredis.Options{
		Addr:         fmt.Sprintf("%s:%d", host, port),
		Password:     cfg.Password,
		DB:           parseRedisDB(cfg.Database),
		DialTimeout:  5 * time.Second,
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 10 * time.Second,
		TLSConfig:    buildRedisTLSConfig(host, cfg.SSLMode),
	}

	if cfg.User != "" && cfg.User != "default" {
		opt.Username = cfg.User
	}

	client := goredis.NewClient(opt)

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	if err := client.Ping(pingCtx).Err(); err != nil {
		_ = client.Close()
		return fmt.Errorf("failed to ping redis server: %w", err)
	}

	e.client = client
	e.config = cfg
	return nil
}

func (e *RedisEngine) Ping(ctx context.Context) error {
	e.mu.RLock()
	client := e.client
	e.mu.RUnlock()

	if client == nil {
		return domain.ErrConnectionNotFound
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return client.Ping(pingCtx).Err()
}

func (e *RedisEngine) Disconnect(ctx context.Context) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.client != nil {
		_ = e.client.Close()
		e.client = nil
	}
	return nil
}

func (e *RedisEngine) Close() error {
	return e.Disconnect(context.Background())
}

func (e *RedisEngine) Client() *goredis.Client {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.client
}

func (e *RedisEngine) ListDatabases(ctx context.Context) ([]domain.DatabaseInfo, error) {
	client := e.Client()
	if client == nil {
		return nil, domain.ErrConnectionNotFound
	}

	// Read keyspace info to determine which databases contain keys
	infoStr, _ := client.Info(ctx, "keyspace").Result()
	keyCounts := make(map[string]string)
	lines := strings.Split(infoStr, "\r\n")
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "db") {
			parts := strings.SplitN(line, ":", 2)
			if len(parts) == 2 {
				dbIndex := strings.TrimPrefix(parts[0], "db")
				// parse keys=...
				subParts := strings.Split(parts[1], ",")
				for _, sp := range subParts {
					if strings.HasPrefix(sp, "keys=") {
						count := strings.TrimPrefix(sp, "keys=")
						keyCounts[dbIndex] = fmt.Sprintf("%s keys", count)
					}
				}
			}
		}
	}

	currentDBIndex := parseRedisDB(e.config.Database)
	dbCount := 16
	if cfgRes, err := client.ConfigGet(ctx, "databases").Result(); err == nil {
		if rawCount, ok := cfgRes["databases"]; ok {
			if parsed, convErr := strconv.Atoi(strings.TrimSpace(rawCount)); convErr == nil && parsed > 0 {
				dbCount = parsed
			}
		}
	}
	if currentDBIndex >= dbCount {
		dbCount = currentDBIndex + 1
	}

	var databases []domain.DatabaseInfo
	for i := 0; i < dbCount; i++ {
		dbName := fmt.Sprintf("%d", i)
		count, exists := keyCounts[dbName]
		if !exists {
			count = "0 keys"
		}
		databases = append(databases, domain.DatabaseInfo{
			Name:       dbName,
			IsCurrent:  i == currentDBIndex,
			SizePretty: count,
		})
	}

	return databases, nil
}

func (e *RedisEngine) ListSchemas(ctx context.Context) ([]domain.SchemaInfo, error) {
	client := e.Client()
	if client == nil {
		return nil, domain.ErrConnectionNotFound
	}

	dbsize, _ := client.DBSize(ctx).Result()
	dbName := fmt.Sprintf("%d", parseRedisDB(e.config.Database))

	return []domain.SchemaInfo{
		{
			Name:       dbName,
			TableCount: int(dbsize),
			ViewCount:  0,
		},
	}, nil
}

// ListTables retrieves keys using non-blocking SCAN and pipelines TYPE lookups to avoid N+1 round-trips.
func (e *RedisEngine) ListTables(ctx context.Context, schema string) ([]domain.TableInfo, error) {
	client := e.Client()
	if client == nil {
		return nil, domain.ErrConnectionNotFound
	}

	// Use SCAN with maximum 250 items to avoid blocking or memory bloat
	iter := client.Scan(ctx, 0, "*", 100).Iterator()
	maxKeys := 250
	keys := make([]string, 0, maxKeys)

	for iter.Next(ctx) {
		keys = append(keys, iter.Val())
		if len(keys) >= maxKeys {
			break
		}
	}

	if err := iter.Err(); err != nil {
		return nil, fmt.Errorf("failed scanning redis keys: %w", err)
	}

	if len(keys) == 0 {
		return []domain.TableInfo{}, nil
	}

	// Pipeline TYPE commands in a single round-trip instead of N+1 sequential calls
	pipe := client.Pipeline()
	typeCmds := make([]*goredis.StatusCmd, len(keys))
	for i, key := range keys {
		typeCmds[i] = pipe.Type(ctx, key)
	}
	_, _ = pipe.Exec(ctx)

	tables := make([]domain.TableInfo, 0, len(keys))
	for i, key := range keys {
		keyType, _ := typeCmds[i].Result()
		if keyType == "" {
			keyType = "key"
		}

		tables = append(tables, domain.TableInfo{
			Schema:            schema,
			Name:              key,
			Type:              keyType,
			ColumnCount:       1,
			EstimatedRowCount: 1,
			TotalSizePretty:   keyType,
		})
	}

	return tables, nil
}

func (e *RedisEngine) GetTableDetails(ctx context.Context, schema string, table string) (*domain.TableDetails, error) {
	client := e.Client()
	if client == nil {
		return nil, domain.ErrConnectionNotFound
	}

	keyType, err := client.Type(ctx, table).Result()
	if err != nil {
		return nil, fmt.Errorf("failed getting key type: %w", err)
	}

	ttl, _ := client.TTL(ctx, table).Result()
	ttlStr := "persisted (no TTL)"
	if ttl > 0 {
		ttlStr = ttl.String()
	} else if ttl == -2 {
		ttlStr = "key expired or does not exist"
	}

	columns := []domain.ColumnInfo{
		{
			Name:            "Key",
			DataType:        "string",
			IsPrimaryKey:    true,
			OrdinalPosition: 1,
		},
		{
			Name:            "Type",
			DataType:        keyType,
			OrdinalPosition: 2,
		},
		{
			Name:            "TTL",
			DataType:        "duration",
			OrdinalPosition: 3,
		},
		{
			Name:            "Value",
			DataType:        "data",
			OrdinalPosition: 4,
		},
	}

	ddl := fmt.Sprintf("# Redis Key Metadata\nKey:  %s\nType: %s\nTTL:  %s\nDB:   %s", table, keyType, ttlStr, schema)

	return &domain.TableDetails{
		Table: domain.TableInfo{
			Schema:      schema,
			Name:        table,
			Type:        keyType,
			ColumnCount: len(columns),
		},
		Columns:     columns,
		Constraints: []domain.ConstraintInfo{},
		Indexes:     []domain.IndexInfo{},
		DDL:         ddl,
	}, nil
}

func parseRedisCommandLine(input string) []string {
	var args []string
	var current strings.Builder
	inQuotes := false
	quoteChar := byte(0)
	escaped := false

	for i := 0; i < len(input); i++ {
		ch := input[i]
		if escaped {
			current.WriteByte(ch)
			escaped = false
			continue
		}
		if ch == '\\' {
			escaped = true
			continue
		}
		if inQuotes {
			if ch == quoteChar {
				inQuotes = false
			} else {
				current.WriteByte(ch)
			}
		} else {
			if ch == '"' || ch == '\'' {
				inQuotes = true
				quoteChar = ch
			} else if ch == ' ' || ch == '\t' || ch == '\n' || ch == '\r' {
				if current.Len() > 0 {
					args = append(args, current.String())
					current.Reset()
				}
			} else {
				current.WriteByte(ch)
			}
		}
	}
	if escaped {
		current.WriteByte('\\')
	}
	if current.Len() > 0 {
		args = append(args, current.String())
	}
	return args
}

// splitRedisScriptCommands splits a multi-line or semicolon-separated Redis script into
// individual command argument slices, preserving newlines and semicolons inside quotes.
func splitRedisScriptCommands(input string) [][]string {
	var commands [][]string
	var currentCmd strings.Builder
	inQuotes := false
	quoteChar := byte(0)
	escaped := false

	for i := 0; i < len(input); i++ {
		ch := input[i]
		if escaped {
			currentCmd.WriteByte(ch)
			escaped = false
			continue
		}
		if ch == '\\' {
			escaped = true
			currentCmd.WriteByte(ch)
			continue
		}
		if inQuotes {
			if ch == quoteChar {
				inQuotes = false
			}
			currentCmd.WriteByte(ch)
		} else {
			if ch == '"' || ch == '\'' {
				inQuotes = true
				quoteChar = ch
				currentCmd.WriteByte(ch)
			} else if ch == '\n' || ch == ';' {
				cmdStr := strings.TrimSpace(currentCmd.String())
				if cmdStr != "" && !strings.HasPrefix(cmdStr, "#") && !strings.HasPrefix(cmdStr, "--") {
					args := parseRedisCommandLine(cmdStr)
					if len(args) > 0 {
						commands = append(commands, args)
					}
				}
				currentCmd.Reset()
			} else {
				currentCmd.WriteByte(ch)
			}
		}
	}

	cmdStr := strings.TrimSpace(currentCmd.String())
	if cmdStr != "" && !strings.HasPrefix(cmdStr, "#") && !strings.HasPrefix(cmdStr, "--") {
		args := parseRedisCommandLine(cmdStr)
		if len(args) > 0 {
			commands = append(commands, args)
		}
	}

	return commands
}

func (e *RedisEngine) ExecuteQuery(ctx context.Context, query string, opts domain.ExecuteOptions) (*domain.QueryResult, error) {
	client := e.Client()
	if client == nil {
		return nil, domain.ErrConnectionNotFound
	}

	trimmed := strings.TrimSpace(query)
	upper := strings.ToUpper(trimmed)

	// Catch accidental SQL queries
	if strings.HasPrefix(upper, "SELECT") || strings.HasPrefix(upper, "INSERT INTO") || strings.HasPrefix(upper, "CREATE TABLE") {
		return &domain.QueryResult{
			DurationMs:     0,
			ExecutionError: "Redis is an in-memory key-value store. Standard SQL is not supported. Please run Redis commands (e.g. GET, SET, HGETALL, SCAN, KEYS, INFO, DBSIZE).",
		}, fmt.Errorf("redis requires Redis commands, not SQL")
	}

	commandBatches := splitRedisScriptCommands(trimmed)
	if len(commandBatches) > 1 {
		start := time.Now()
		pipe := client.Pipeline()
		var cmds []*goredis.Cmd
		for _, args := range commandBatches {
			cmdAny := make([]any, len(args))
			for i, a := range args {
				cmdAny[i] = a
			}
			cmds = append(cmds, pipe.Do(ctx, cmdAny...))
		}
		_, err := pipe.Exec(ctx)
		duration := float64(time.Since(start).Microseconds()) / 1000.0

		var totalAffected int64
		for _, c := range cmds {
			if num, numErr := c.Int64(); numErr == nil {
				totalAffected += num
			} else if val, valErr := c.Result(); valErr == nil && val != nil {
				totalAffected++
			}
		}

		if err != nil && !errors.Is(err, goredis.Nil) {
			return &domain.QueryResult{
				DurationMs:     duration,
				ExecutionError: err.Error(),
				RowsAffected:   totalAffected,
			}, err
		}

		return &domain.QueryResult{
			Columns:      []domain.ColumnDef{{Name: "Result", DataType: "string"}},
			Rows:         [][]any{{fmt.Sprintf("Executed %d commands successfully", len(commandBatches))}},
			RowsAffected: totalAffected,
			DurationMs:   duration,
		}, nil
	}

	var args []string
	if len(commandBatches) == 1 {
		args = commandBatches[0]
	} else {
		args = parseRedisCommandLine(trimmed)
	}

	if len(args) == 0 {
		return &domain.QueryResult{
			Columns: []domain.ColumnDef{},
			Rows:    [][]any{},
		}, nil
	}

	cmdName := strings.ToUpper(args[0])
	start := time.Now()

	// Polymorphic key fetching when GET <key> is invoked on non-string keys
	if cmdName == "GET" && len(args) == 2 {
		key := args[1]
		keyType, typeErr := client.Type(ctx, key).Result()
		if typeErr == nil && keyType != "" && keyType != "string" && keyType != "none" {
			switch keyType {
			case "hash":
				res, err := client.HGetAll(ctx, key).Result()
				duration := float64(time.Since(start).Microseconds()) / 1000.0
				if err != nil {
					return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
				}
				columns := []domain.ColumnDef{
					{Name: "Field", DataType: "string"},
					{Name: "Value", DataType: "string"},
				}
				var rows [][]any
				for k, v := range res {
					rows = append(rows, []any{k, v})
				}
				return &domain.QueryResult{
					Columns:      columns,
					Rows:         rows,
					RowsAffected: int64(len(rows)),
					DurationMs:   duration,
				}, nil
			case "list":
				res, err := client.LRange(ctx, key, 0, -1).Result()
				duration := float64(time.Since(start).Microseconds()) / 1000.0
				if err != nil {
					return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
				}
				columns := []domain.ColumnDef{
					{Name: "Index", DataType: "integer"},
					{Name: "Value", DataType: "string"},
				}
				var rows [][]any
				for idx, item := range res {
					rows = append(rows, []any{idx + 1, item})
				}
				return &domain.QueryResult{
					Columns:      columns,
					Rows:         rows,
					RowsAffected: int64(len(rows)),
					DurationMs:   duration,
				}, nil
			case "set":
				res, err := client.SMembers(ctx, key).Result()
				duration := float64(time.Since(start).Microseconds()) / 1000.0
				if err != nil {
					return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
				}
				columns := []domain.ColumnDef{
					{Name: "Member", DataType: "string"},
				}
				var rows [][]any
				for _, item := range res {
					rows = append(rows, []any{item})
				}
				return &domain.QueryResult{
					Columns:      columns,
					Rows:         rows,
					RowsAffected: int64(len(rows)),
					DurationMs:   duration,
				}, nil
			case "zset":
				res, err := client.ZRangeWithScores(ctx, key, 0, -1).Result()
				duration := float64(time.Since(start).Microseconds()) / 1000.0
				if err != nil {
					return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
				}
				columns := []domain.ColumnDef{
					{Name: "Member", DataType: "string"},
					{Name: "Score", DataType: "float"},
				}
				var rows [][]any
				for _, z := range res {
					rows = append(rows, []any{fmt.Sprintf("%v", z.Member), z.Score})
				}
				return &domain.QueryResult{
					Columns:      columns,
					Rows:         rows,
					RowsAffected: int64(len(rows)),
					DurationMs:   duration,
				}, nil
			}
		}
	}

	// Special handling for HGETALL to format as 2-column table
	if cmdName == "HGETALL" && len(args) > 1 {
		res, err := client.HGetAll(ctx, args[1]).Result()
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		if err != nil {
			return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
		}

		columns := []domain.ColumnDef{
			{Name: "Field", DataType: "string"},
			{Name: "Value", DataType: "string"},
		}
		var rows [][]any
		for k, v := range res {
			rows = append(rows, []any{k, v})
		}
		return &domain.QueryResult{
			Columns:      columns,
			Rows:         rows,
			RowsAffected: int64(len(rows)),
			DurationMs:   duration,
		}, nil
	}

	// Special handling for INFO to format as 2-column table
	if cmdName == "INFO" {
		section := ""
		if len(args) > 1 {
			section = args[1]
		}
		res, err := client.Info(ctx, section).Result()
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		if err != nil {
			return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
		}

		columns := []domain.ColumnDef{
			{Name: "Property", DataType: "string"},
			{Name: "Value", DataType: "string"},
		}
		var rows [][]any
		lines := strings.Split(res, "\r\n")
		for _, l := range lines {
			l = strings.TrimSpace(l)
			if l == "" || strings.HasPrefix(l, "#") {
				continue
			}
			parts := strings.SplitN(l, ":", 2)
			if len(parts) == 2 {
				rows = append(rows, []any{parts[0], parts[1]})
			}
		}
		return &domain.QueryResult{
			Columns:      columns,
			Rows:         rows,
			RowsAffected: int64(len(rows)),
			DurationMs:   duration,
		}, nil
	}

	// Generic Redis command execution
	cmdArgs := make([]any, len(args))
	for i, a := range args {
		cmdArgs[i] = a
	}

	cmd := client.Do(ctx, cmdArgs...)
	val, err := cmd.Result()
	duration := float64(time.Since(start).Microseconds()) / 1000.0

	if err != nil {
		if errors.Is(err, goredis.Nil) {
			return &domain.QueryResult{
				Columns:      []domain.ColumnDef{{Name: "Result", DataType: "string"}},
				Rows:         [][]any{{"(nil)"}},
				RowsAffected: 0,
				DurationMs:   duration,
			}, nil
		}
		return &domain.QueryResult{
			DurationMs:     duration,
			ExecutionError: err.Error(),
		}, err
	}

	// Format result into tabular representation
	columns := []domain.ColumnDef{
		{Name: "Result", DataType: fmt.Sprintf("%T", val)},
	}
	var rows [][]any

	switch v := val.(type) {
	case []any:
		columns = []domain.ColumnDef{
			{Name: "Index", DataType: "integer"},
			{Name: "Value", DataType: "string"},
		}
		for idx, item := range v {
			rows = append(rows, []any{idx + 1, fmt.Sprintf("%v", item)})
		}
	case map[string]any:
		columns = []domain.ColumnDef{
			{Name: "Key", DataType: "string"},
			{Name: "Value", DataType: "string"},
		}
		for k, item := range v {
			rows = append(rows, []any{k, fmt.Sprintf("%v", item)})
		}
	default:
		rows = append(rows, []any{fmt.Sprintf("%v", v)})
	}

	return &domain.QueryResult{
		Columns:      columns,
		Rows:         rows,
		RowsAffected: int64(len(rows)),
		DurationMs:   duration,
	}, nil
}

func (e *RedisEngine) GetSchemaCatalog(ctx context.Context, schema string) (map[string]map[string][]string, error) {
	return make(map[string]map[string][]string), nil
}

// ExecuteBatch runs an array of commands sequentially for Redis.
func (e *RedisEngine) ExecuteBatch(ctx context.Context, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error) {
	executedCount := 0
	for i, stmt := range statements {
		trimmed := strings.TrimSpace(stmt)
		if trimmed == "" {
			continue
		}
		_, err := e.ExecuteQuery(ctx, trimmed, opts)
		if err != nil {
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
	return &domain.BatchResult{
		Success:       true,
		ExecutedCount: executedCount,
		FailedIndex:   -1,
	}, nil
}
