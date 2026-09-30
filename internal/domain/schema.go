package domain

// DatabaseInfo represents a database instance in the DBMS catalog.
type DatabaseInfo struct {
	Name       string `json:"name"`
	IsCurrent  bool   `json:"isCurrent"`
	SizePretty string `json:"sizePretty,omitempty"`
}

// SchemaInfo represents a namespace/schema in the database.
type SchemaInfo struct {
	Name       string `json:"name"`
	TableCount int    `json:"tableCount"`
	ViewCount  int    `json:"viewCount"`
}

// TableInfo represents a table or view in a schema.
type TableInfo struct {
	Schema            string `json:"schema"`
	Name              string `json:"name"`
	Type              string `json:"type"` // "BASE TABLE", "VIEW", "MATERIALIZED VIEW"
	ColumnCount       int    `json:"columnCount"`
	EstimatedRowCount int64  `json:"estimatedRowCount"`
	TotalSizePretty   string `json:"totalSizePretty,omitempty"`
}

// ColumnInfo represents a column definition within a table.
type ColumnInfo struct {
	Name            string `json:"name"`
	DataType        string `json:"dataType"`
	IsNullable      bool   `json:"isNullable"`
	DefaultValue    string `json:"defaultValue,omitempty"`
	IsPrimaryKey    bool   `json:"isPrimaryKey"`
	IsForeignKey    bool   `json:"isForeignKey"`
	ForeignTable    string `json:"foreignTable,omitempty"`
	ForeignColumn   string `json:"foreignColumn,omitempty"`
	OrdinalPosition int      `json:"ordinalPosition"`
	EnumValues      []string `json:"enumValues,omitempty"`
	IsAutoIncrement bool     `json:"isAutoIncrement"`
	Extra           string   `json:"extra,omitempty"`
}

// ConstraintInfo represents a constraint (PK, FK, UNIQUE, CHECK).
type ConstraintInfo struct {
	Name          string `json:"name"`
	Type          string `json:"type"` // "PRIMARY KEY", "FOREIGN KEY", "UNIQUE", "CHECK"
	ColumnName    string `json:"columnName"`
	ForeignSchema string `json:"foreignSchema,omitempty"`
	ForeignTable  string `json:"foreignTable,omitempty"`
	ForeignColumn string `json:"foreignColumn,omitempty"`
	CheckClause   string `json:"checkClause,omitempty"`
}

// IndexInfo represents an index on a table.
type IndexInfo struct {
	Name       string   `json:"name"`
	Type       string   `json:"type"` // "btree", "hash", "gin", "gist", etc.
	IsUnique   bool     `json:"isUnique"`
	IsPrimary  bool     `json:"isPrimary"`
	Columns    []string `json:"columns"`
	Definition string   `json:"definition,omitempty"`
}

// TableDetails aggregates full metadata and DDL for a single table.
type TableDetails struct {
	Table       TableInfo        `json:"table"`
	Columns     []ColumnInfo     `json:"columns"`
	Constraints []ConstraintInfo `json:"constraints"`
	Indexes     []IndexInfo      `json:"indexes"`
	DDL         string           `json:"ddl"`
}

// BatchResult represents the outcome of an atomic transaction execution containing multiple statements.
type BatchResult struct {
	Success         bool   `json:"success"`
	ExecutedCount   int    `json:"executedCount"`
	FailedIndex     int    `json:"failedIndex"`
	FailedStatement string `json:"failedStatement,omitempty"`
	Error           string `json:"error,omitempty"`
}
