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

	conn, err := pool.Acquire(queryCtx)
	if err != nil {
		duration := float64(time.Since(start).Microseconds()) / 1000.0
		return &domain.QueryResult{
			DurationMs:     duration,
			ExecutionError: err.Error(),
		}, err
	}
	defer conn.Release()

	if opts.Schema != "" && opts.Schema != "<schema>" {
		safeSchema := pgx.Identifier{opts.Schema}.Sanitize()
		if _, setErr := conn.Exec(queryCtx, fmt.Sprintf("SET search_path TO %s, public", safeSchema)); setErr == nil {
			defer func() {
				resetCtx, resetCancel := context.WithTimeout(context.Background(), 2*time.Second)
				defer resetCancel()
				if _, resetErr := conn.Exec(resetCtx, "RESET search_path"); resetErr != nil {
					// Discard connection so a mutated search_path never leaks back into the pool
					_ = conn.Hijack().Close()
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

	// Extract Column Definitions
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

	// Stream Rows efficiently into memory-conscious tuple arrays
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

