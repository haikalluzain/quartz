package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"quartz/internal/domain"
)

// ListDatabases queries accessible databases on the PostgreSQL server.
func (e *PostgresEngine) ListDatabases(ctx context.Context) ([]domain.DatabaseInfo, error) {
	pool := e.Pool()
	if pool == nil {
		return nil, domain.ErrConnectionNotFound
	}

	query := `
		SELECT 
			datname, 
			COALESCE(pg_size_pretty(pg_database_size(datname)), '0 bytes') AS size_pretty,
			datname = current_database() AS is_current
		FROM pg_database 
		WHERE datistemplate = false AND datallowconn = true
		ORDER BY (datname = current_database()) DESC, datname ASC;
	`

	rows, err := pool.Query(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("failed to list databases: %w", err)
	}
	defer rows.Close()

	var databases []domain.DatabaseInfo
	for rows.Next() {
		var db domain.DatabaseInfo
		if err := rows.Scan(&db.Name, &db.SizePretty, &db.IsCurrent); err != nil {
			return nil, fmt.Errorf("failed scanning database row: %w", err)
		}
		databases = append(databases, db)
	}

	return databases, rows.Err()
}

// ListSchemas queries user schemas in the current PostgreSQL database.
func (e *PostgresEngine) ListSchemas(ctx context.Context) ([]domain.SchemaInfo, error) {
	pool := e.Pool()
	if pool == nil {
		return nil, domain.ErrConnectionNotFound
	}

	query := `
		SELECT 
			s.schema_name,
			COUNT(DISTINCT CASE WHEN t.table_type = 'BASE TABLE' THEN t.table_name END) AS table_count,
			COUNT(DISTINCT CASE WHEN t.table_type IN ('VIEW', 'MATERIALIZED VIEW') THEN t.table_name END) AS view_count
		FROM information_schema.schemata s
		LEFT JOIN information_schema.tables t ON s.schema_name = t.table_schema
		WHERE s.schema_name NOT LIKE 'pg_%' AND s.schema_name != 'information_schema'
		GROUP BY s.schema_name
		ORDER BY (s.schema_name = 'public') DESC, s.schema_name ASC;
	`

	rows, err := pool.Query(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("failed to list schemas: %w", err)
	}
	defer rows.Close()

	var schemas []domain.SchemaInfo
	for rows.Next() {
		var sc domain.SchemaInfo
		if err := rows.Scan(&sc.Name, &sc.TableCount, &sc.ViewCount); err != nil {
			return nil, fmt.Errorf("failed scanning schema row: %w", err)
		}
		schemas = append(schemas, sc)
	}

	return schemas, rows.Err()
}

// ListTables queries all tables and views within a schema.
func (e *PostgresEngine) ListTables(ctx context.Context, schema string) ([]domain.TableInfo, error) {
	pool := e.Pool()
	if pool == nil {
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
			COALESCE(c.reltuples::bigint, 0) AS estimated_row_count,
			COALESCE(pg_size_pretty(pg_total_relation_size(c.oid)), '0 bytes') AS total_size_pretty
		FROM information_schema.tables t
		LEFT JOIN pg_class c ON c.relname = t.table_name AND c.relnamespace = (
			SELECT oid FROM pg_namespace WHERE nspname = t.table_schema
		)
		WHERE t.table_schema = $1
		ORDER BY t.table_name ASC;
	`

	rows, err := pool.Query(ctx, query, schema)
	if err != nil {
		return nil, fmt.Errorf("failed to list tables for schema %s: %w", schema, err)
	}
	defer rows.Close()

	var tables []domain.TableInfo
	for rows.Next() {
		var tbl domain.TableInfo
		if err := rows.Scan(
			&tbl.Schema,
			&tbl.Name,
			&tbl.Type,
			&tbl.ColumnCount,
			&tbl.EstimatedRowCount,
			&tbl.TotalSizePretty,
		); err != nil {
			return nil, fmt.Errorf("failed scanning table row: %w", err)
		}
		tables = append(tables, tbl)
	}

	return tables, rows.Err()
}

// GetTableDetails retrieves columns, constraints, indexes, and synthesized DDL for a table.
func (e *PostgresEngine) GetTableDetails(ctx context.Context, schema string, table string) (*domain.TableDetails, error) {
	pool := e.Pool()
	if pool == nil {
		return nil, domain.ErrConnectionNotFound
	}

	// 1. Table Summary
	tables, err := e.ListTables(ctx, schema)
	if err != nil {
		return nil, err
	}

	var currentTable domain.TableInfo
	for _, t := range tables {
		if t.Name == table {
			currentTable = t
			break
		}
	}
	if currentTable.Name == "" {
		currentTable = domain.TableInfo{
			Schema: schema,
			Name:   table,
			Type:   "BASE TABLE",
		}
	}

	// 2. Query Columns
	colQuery := `
		SELECT 
			c.column_name,
			CASE 
				WHEN c.data_type = 'character varying' AND c.character_maximum_length IS NOT NULL 
					THEN 'character varying(' || c.character_maximum_length || ')'
				WHEN c.data_type = 'character' AND c.character_maximum_length IS NOT NULL 
					THEN 'character(' || c.character_maximum_length || ')'
				WHEN (c.data_type = 'numeric' OR c.data_type = 'decimal') AND c.numeric_precision IS NOT NULL AND c.numeric_scale IS NOT NULL
					THEN c.data_type || '(' || c.numeric_precision || ',' || c.numeric_scale || ')'
				WHEN (c.data_type = 'numeric' OR c.data_type = 'decimal') AND c.numeric_precision IS NOT NULL
					THEN c.data_type || '(' || c.numeric_precision || ')'
				ELSE c.data_type
			END AS data_type,
			c.is_nullable = 'YES' AS is_nullable,
			COALESCE(c.column_default, '') AS column_default,
			c.ordinal_position,
			(
				COALESCE(c.is_identity, 'NO') = 'YES'
				OR COALESCE(c.column_default, '') LIKE '%nextval(%'
			) AS is_auto_increment
		FROM information_schema.columns c
		WHERE c.table_schema = $1 AND c.table_name = $2
		ORDER BY c.ordinal_position ASC;
	`
	colRows, err := pool.Query(ctx, colQuery, schema, table)
	if err != nil {
		return nil, fmt.Errorf("failed querying columns: %w", err)
	}
	defer colRows.Close()

	var columns []domain.ColumnInfo
	for colRows.Next() {
		var col domain.ColumnInfo
		if err := colRows.Scan(
			&col.Name,
			&col.DataType,
			&col.IsNullable,
			&col.DefaultValue,
			&col.OrdinalPosition,
			&col.IsAutoIncrement,
		); err != nil {
			return nil, fmt.Errorf("failed scanning column: %w", err)
		}
		columns = append(columns, col)
	}

	// 2b. Query Enum Labels for user-defined enum columns
	enumQuery := `
		SELECT 
			c.column_name,
			e.enumlabel
		FROM information_schema.columns c
		JOIN pg_type t ON t.typname = c.udt_name
		JOIN pg_enum e ON e.enumtypid = t.oid
		WHERE c.table_schema = $1 AND c.table_name = $2
		ORDER BY c.column_name, e.enumsortorder;
	`
	enumRows, err := pool.Query(ctx, enumQuery, schema, table)
	if err == nil {
		defer enumRows.Close()
		colEnums := make(map[string][]string)
		for enumRows.Next() {
			var colName, label string
			if err := enumRows.Scan(&colName, &label); err == nil {
				colEnums[colName] = append(colEnums[colName], label)
			}
		}
		for i := range columns {
			if labels, ok := colEnums[columns[i].Name]; ok {
				columns[i].EnumValues = labels
			}
		}
	}

	// 3. Query Constraints
	conQuery := `
		SELECT
			tc.constraint_name,
			tc.constraint_type,
			COALESCE(kcu.column_name, ccu.column_name, '') AS column_name,
			COALESCE(ccu.table_schema, '') AS foreign_schema,
			COALESCE(ccu.table_name, '') AS foreign_table,
			COALESCE(ccu.column_name, '') AS foreign_column,
			COALESCE(cc.check_clause, '') AS check_clause
		FROM information_schema.table_constraints tc
		LEFT JOIN information_schema.key_column_usage kcu
			ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
		LEFT JOIN information_schema.constraint_column_usage ccu
			ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
		LEFT JOIN information_schema.check_constraints cc
			ON tc.constraint_name = cc.constraint_name AND tc.constraint_schema = cc.constraint_schema
		WHERE tc.table_schema = $1 AND tc.table_name = $2
		ORDER BY tc.constraint_type ASC, tc.constraint_name ASC;
	`
	conRows, err := pool.Query(ctx, conQuery, schema, table)
	if err != nil {
		return nil, fmt.Errorf("failed querying constraints: %w", err)
	}
	defer conRows.Close()

	var constraints []domain.ConstraintInfo
	for conRows.Next() {
		var con domain.ConstraintInfo
		if err := conRows.Scan(
			&con.Name,
			&con.Type,
			&con.ColumnName,
			&con.ForeignSchema,
			&con.ForeignTable,
			&con.ForeignColumn,
			&con.CheckClause,
		); err != nil {
			return nil, fmt.Errorf("failed scanning constraint: %w", err)
		}
		constraints = append(constraints, con)
	}

	// Map PK and FK flags to columns
	for i := range columns {
		for _, con := range constraints {
			if con.ColumnName == columns[i].Name {
				if con.Type == "PRIMARY KEY" {
					columns[i].IsPrimaryKey = true
				} else if con.Type == "FOREIGN KEY" {
					columns[i].IsForeignKey = true
					columns[i].ForeignTable = con.ForeignTable
					columns[i].ForeignColumn = con.ForeignColumn
				}
			}
		}
	}

	// 4. Query Indexes
	idxQuery := `
		SELECT
			i.relname AS index_name,
			am.amname AS index_type,
			ix.indisunique AS is_unique,
			ix.indisprimary AS is_primary,
			COALESCE(pg_get_indexdef(ix.indexrelid), '') AS definition
		FROM pg_index ix
		JOIN pg_class t ON t.oid = ix.indrelid
		JOIN pg_class i ON i.oid = ix.indexrelid
		JOIN pg_namespace n ON n.oid = t.relnamespace
		JOIN pg_am am ON am.oid = i.relam
		WHERE n.nspname = $1 AND t.relname = $2
		ORDER BY i.relname ASC;
	`
	idxRows, err := pool.Query(ctx, idxQuery, schema, table)
	if err != nil {
		return nil, fmt.Errorf("failed querying indexes: %w", err)
	}
	defer idxRows.Close()

	var indexes []domain.IndexInfo
	for idxRows.Next() {
		var idx domain.IndexInfo
		if err := idxRows.Scan(
			&idx.Name,
			&idx.Type,
			&idx.IsUnique,
			&idx.IsPrimary,
			&idx.Definition,
		); err != nil {
			return nil, fmt.Errorf("failed scanning index: %w", err)
		}
		indexes = append(indexes, idx)
	}

	// 5. Generate Reconstructed DDL
	ddl := generateDDL(schema, table, columns, constraints, indexes)

	currentTable.ColumnCount = len(columns)

	return &domain.TableDetails{
		Table:       currentTable,
		Columns:     columns,
		Constraints: constraints,
		Indexes:     indexes,
		DDL:         ddl,
	}, nil
}

func generateDDL(
	schema, table string,
	cols []domain.ColumnInfo,
	cons []domain.ConstraintInfo,
	indexes []IndexInfoOrDef,
) string {
	var sb strings.Builder
	qualifiedTable := pgx.Identifier{schema, table}.Sanitize()
	if schema == "" {
		qualifiedTable = pgx.Identifier{table}.Sanitize()
	}
	sb.WriteString(fmt.Sprintf("CREATE TABLE %s (\n", qualifiedTable))

	var lines []string
	for _, col := range cols {
		safeCol := pgx.Identifier{col.Name}.Sanitize()
		line := fmt.Sprintf("    %-22s %s", safeCol, col.DataType)
		if col.DefaultValue != "" {
			line += " DEFAULT " + col.DefaultValue
		}
		if !col.IsNullable {
			line += " NOT NULL"
		}
		lines = append(lines, line)
	}

	// Add Table Constraints to DDL
	for _, con := range cons {
		safeConName := pgx.Identifier{con.Name}.Sanitize()
		safeColName := pgx.Identifier{con.ColumnName}.Sanitize()
		switch con.Type {
		case "PRIMARY KEY":
			lines = append(lines, fmt.Sprintf("    CONSTRAINT %s PRIMARY KEY (%s)", safeConName, safeColName))
		case "FOREIGN KEY":
			foreignRef := pgx.Identifier{con.ForeignSchema, con.ForeignTable}.Sanitize()
			if con.ForeignSchema == "" {
				foreignRef = pgx.Identifier{con.ForeignTable}.Sanitize()
			}
			safeForeignCol := pgx.Identifier{con.ForeignColumn}.Sanitize()
			lines = append(lines, fmt.Sprintf("    CONSTRAINT %s FOREIGN KEY (%s) REFERENCES %s(%s)", safeConName, safeColName, foreignRef, safeForeignCol))
		case "CHECK":
			if con.CheckClause != "" {
				lines = append(lines, fmt.Sprintf("    CONSTRAINT %s CHECK (%s)", safeConName, con.CheckClause))
			}
		}
	}

	sb.WriteString(strings.Join(lines, ",\n"))
	sb.WriteString("\n);\n")

	// Append Index Definitions
	var indexDefs []string
	for _, idx := range indexes {
		if !idx.IsPrimary && idx.Definition != "" {
			indexDefs = append(indexDefs, idx.Definition+";")
		}
	}
	if len(indexDefs) > 0 {
		sb.WriteString("\n" + strings.Join(indexDefs, "\n") + "\n")
	}

	return sb.String()
}

// GetSchemaCatalog fetches all user tables and their columns in the database for autocompletion.
// It returns a mapping: map[schemaName]map[tableName][]columnNames.
func (e *PostgresEngine) GetSchemaCatalog(ctx context.Context, schema string) (map[string]map[string][]string, error) {
	pool := e.Pool()
	if pool == nil {
		return nil, domain.ErrConnectionNotFound
	}

	catalog := make(map[string]map[string][]string)

	// 1. Discover all tables/views across user schemas
	tblQuery := `
		SELECT table_schema, table_name
		FROM information_schema.tables
		WHERE table_schema NOT IN ('information_schema', 'pg_catalog')
		  AND table_schema NOT LIKE 'pg_%'
		ORDER BY table_schema ASC, table_name ASC;
	`
	tblRows, err := pool.Query(ctx, tblQuery)
	if err == nil {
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
		tblRows.Close()
	}

	// 2. Discover all columns across user schemas
	colQuery := `
		SELECT table_schema, table_name, column_name
		FROM information_schema.columns
		WHERE table_schema NOT IN ('information_schema', 'pg_catalog')
		  AND table_schema NOT LIKE 'pg_%'
		ORDER BY table_schema ASC, table_name ASC, ordinal_position ASC;
	`

	rows, err := pool.Query(ctx, colQuery)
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

type IndexInfoOrDef = domain.IndexInfo
