package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"quartz/internal/domain"
)

func resolvePgIsoLevel(mode string) pgx.TxIsoLevel {
	switch strings.ToLower(strings.TrimSpace(mode)) {
	case "read_committed":
		return pgx.ReadCommitted
	case "repeatable_read":
		return pgx.RepeatableRead
	case "serializable":
		return pgx.Serializable
	default:
		return ""
	}
}

func (e *PostgresEngine) SetTransactionMode(ctx context.Context, mode string) error {
	normalized := strings.ToLower(strings.TrimSpace(mode))
	if normalized == "" {
		normalized = "auto"
	}

	e.txMu.Lock()
	defer e.txMu.Unlock()

	if normalized == "auto" && e.activeTx != nil {
		rollbackCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		_ = e.activeTx.Rollback(rollbackCtx)
		cancel()
		e.activeTx = nil
		if e.activeConn != nil {
			e.activeConn.Release()
			e.activeConn = nil
		}
	}

	e.txMode = normalized
	return nil
}

func (e *PostgresEngine) CommitTransaction(ctx context.Context) error {
	e.txMu.Lock()
	defer e.txMu.Unlock()

	if e.activeTx == nil {
		return nil
	}

	commitCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	err := e.activeTx.Commit(commitCtx)
	e.activeTx = nil
	if e.activeConn != nil {
		e.activeConn.Release()
		e.activeConn = nil
	}
	return err
}

func (e *PostgresEngine) RollbackTransaction(ctx context.Context) error {
	e.txMu.Lock()
	defer e.txMu.Unlock()

	if e.activeTx == nil {
		return nil
	}

	rollbackCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	err := e.activeTx.Rollback(rollbackCtx)
	e.activeTx = nil
	if e.activeConn != nil {
		e.activeConn.Release()
		e.activeConn = nil
	}
	return err
}

func (e *PostgresEngine) ExecuteQuery(ctx context.Context, sqlQuery string, opts domain.ExecuteOptions) (*domain.QueryResult, error) {
	e.mu.RLock()
	pool := e.pool
	e.mu.RUnlock()

	if pool == nil {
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
	trimmedUpper := strings.TrimSuffix(strings.TrimSpace(strings.ToUpper(sqlQuery)), ";")

	e.txMu.Lock()
	manualMode := e.txMode != "" && e.txMode != "auto"
	if manualMode || e.activeTx != nil {
		if trimmedUpper == "COMMIT" || trimmedUpper == "END" {
			e.txMu.Unlock()
			err := e.CommitTransaction(queryCtx)
			duration := float64(time.Since(start).Microseconds()) / 1000.0
			if err != nil {
				return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
			}
			return &domain.QueryResult{Columns: []domain.ColumnDef{}, Rows: [][]any{}, DurationMs: duration}, nil
		}
		if trimmedUpper == "ROLLBACK" || trimmedUpper == "ABORT" {
			e.txMu.Unlock()
			err := e.RollbackTransaction(queryCtx)
			duration := float64(time.Since(start).Microseconds()) / 1000.0
			if err != nil {
				return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
			}
			return &domain.QueryResult{Columns: []domain.ColumnDef{}, Rows: [][]any{}, DurationMs: duration}, nil
		}
	}

	if manualMode {
		defer e.txMu.Unlock()

		if e.activeTx == nil {
			conn, err := pool.Acquire(queryCtx)
			if err != nil {
				duration := float64(time.Since(start).Microseconds()) / 1000.0
				return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
			}
			txOpts := pgx.TxOptions{IsoLevel: resolvePgIsoLevel(e.txMode)}
			tx, err := conn.BeginTx(queryCtx, txOpts)
			if err != nil {
				conn.Release()
				duration := float64(time.Since(start).Microseconds()) / 1000.0
				return &domain.QueryResult{DurationMs: duration, ExecutionError: err.Error()}, err
			}
			e.activeConn = conn
			e.activeTx = tx
		}

		if opts.Schema != "" && opts.Schema != "<schema>" {
			safeSchema := pgx.Identifier{opts.Schema}.Sanitize()
			_, _ = e.activeTx.Exec(queryCtx, fmt.Sprintf("SET LOCAL search_path TO %s, public", safeSchema))
		}

		rows, err := e.activeTx.Query(queryCtx, sqlQuery)
		if err != nil {
			duration := float64(time.Since(start).Microseconds()) / 1000.0
			return &domain.QueryResult{
				DurationMs:     duration,
				ExecutionError: err.Error(),
			}, err
		}
		defer rows.Close()

		return scanPostgresRows(rows, limit, start)
	}
	e.txMu.Unlock()

	conn, err := pool.Acquire(queryCtx)
	if err != nil {
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		return &domain.QueryResult{
			DurationMs:     duration,
			ExecutionError: err.Error(),
		}, err
	}
	hijacked := false
	defer func() {
		if !hijacked {
			conn.Release()
		}
	}()

	if opts.Schema != "" && opts.Schema != "<schema>" {
		safeSchema := pgx.Identifier{opts.Schema}.Sanitize()
		if _, setErr := conn.Exec(queryCtx, fmt.Sprintf("SET search_path TO %s, public", safeSchema)); setErr == nil {
			defer func() {
				resetCtx, resetCancel := context.WithTimeout(context.Background(), 2*time.Second)
				defer resetCancel()
				if _, resetErr := conn.Exec(resetCtx, "RESET search_path"); resetErr != nil {
					// Discard connection so a mutated search_path never leaks back into the pool
					hijacked = true
					_ = conn.Hijack().Close(resetCtx)
				}
			}()
		}
	}

	rows, err := conn.Query(queryCtx, sqlQuery)
	if err != nil {
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		return &domain.QueryResult{
			DurationMs:     duration,
			ExecutionError: err.Error(),
		}, err
	}
	defer rows.Close()

	return scanPostgresRows(rows, limit, start)
}

func scanPostgresRows(rows pgx.Rows, limit int, start time.Time) (*domain.QueryResult, error) {
	fields := rows.FieldDescriptions()
	columns := make([]domain.ColumnDef, len(fields))
	typeMap := pgtype.NewMap()

	for i, f := range fields {
		dataTypeName := fmt.Sprintf("oid_%d", f.DataTypeOID)
		if dt, ok := typeMap.TypeForOID(f.DataTypeOID); ok {
			dataTypeName = dt.Name
		}
		columns[i] = domain.ColumnDef{
			Name:     string(f.Name),
			DataType: dataTypeName,
			TypeOID:  f.DataTypeOID,
			Nullable: true,
		}
	}

	capacity := limit
	if capacity > 1000 {
		capacity = 1000
	}
	resultRows := make([][]any, 0, capacity)
	var hasMore bool

	for rows.Next() {
		if len(resultRows) >= limit {
			hasMore = true
			break
		}

		values, err := rows.Values()
		if err != nil {
			duration := float64(time.Since(start).Microseconds()) / 1000.0
			return &domain.QueryResult{
				Columns:        columns,
				Rows:           resultRows,
				DurationMs:     duration,
				ExecutionError: fmt.Sprintf("error scanning row: %v", err),
			}, err
		}

		row := make([]any, len(values))
		for i, val := range values {
			row[i] = NormalizeValue(val)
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
	tag := rows.CommandTag()

	return &domain.QueryResult{
		Columns:      columns,
		Rows:         resultRows,
		RowsAffected: tag.RowsAffected(),
		DurationMs:   duration,
		HasMore:      hasMore,
		Truncated:    hasMore,
	}, nil
}

// ExecuteBatch runs an array of SQL statements within a single atomic transaction.
// If any statement fails, the entire transaction is rolled back and the failing statement and index are returned.
func (e *PostgresEngine) ExecuteBatch(ctx context.Context, statements []string, opts domain.ExecuteOptions) (*domain.BatchResult, error) {
	e.mu.RLock()
	pool := e.pool
	e.mu.RUnlock()

	if pool == nil {
		return nil, domain.ErrConnectionNotFound
	}

	timeout := opts.TimeoutSeconds
	if timeout <= 0 {
		timeout = 60
	}
	queryCtx, cancel := context.WithTimeout(ctx, time.Duration(timeout)*time.Second)
	defer cancel()

	conn, err := pool.Acquire(queryCtx)
	if err != nil {
		return &domain.BatchResult{
			Success:     false,
			FailedIndex: -1,
			Error:       fmt.Sprintf("failed to acquire connection: %v", err),
		}, err
	}
	defer conn.Release()

	tx, err := conn.Begin(queryCtx)
	if err != nil {
		return &domain.BatchResult{
			Success:     false,
			FailedIndex: -1,
			Error:       fmt.Sprintf("failed to begin transaction: %v", err),
		}, err
	}
	defer tx.Rollback(queryCtx)

	if opts.Schema != "" && opts.Schema != "<schema>" {
		safeSchema := pgx.Identifier{opts.Schema}.Sanitize()
		_, _ = tx.Exec(queryCtx, fmt.Sprintf("SET LOCAL search_path TO %s, public", safeSchema))
	}

	executedCount := 0
	for i, stmt := range statements {
		trimmed := strings.TrimSpace(stmt)
		if trimmed == "" {
			continue
		}
		_, err := tx.Exec(queryCtx, trimmed)
		if err != nil {
			_ = tx.Rollback(queryCtx)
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

	if err := tx.Commit(queryCtx); err != nil {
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
