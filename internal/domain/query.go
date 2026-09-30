package domain

type ColumnDef struct {
	Name     string `json:"name"`
	DataType string `json:"dataType"`
	TypeOID  uint32 `json:"typeOid,omitempty"`
	Nullable bool   `json:"nullable"`
}

type QueryResult struct {
	Columns        []ColumnDef `json:"columns"`
	Rows           [][]any     `json:"rows"`
	RowsAffected   int64       `json:"rowsAffected"`
	DurationMs     float64     `json:"durationMs"`
	HasMore        bool        `json:"hasMore"`
	Truncated      bool        `json:"truncated"`
	ExecutionError string      `json:"executionError,omitempty"`
}

type ExecuteOptions struct {
	Limit          int    `json:"limit"`
	Offset         int    `json:"offset"`
	TimeoutSeconds int    `json:"timeoutSeconds"`
	Schema         string `json:"schema,omitempty"`
}

func DefaultExecuteOptions() ExecuteOptions {
	return ExecuteOptions{
		Limit:          1000,
		Offset:         0,
		TimeoutSeconds: 30,
	}
}
