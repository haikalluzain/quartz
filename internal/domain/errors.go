package domain

import "errors"

var (
	ErrConnectionNotFound   = errors.New("connection not found")
	ErrUnsupportedEngine    = errors.New("unsupported database engine")
	ErrConnectionFailed     = errors.New("failed to connect to database")
	ErrQueryExecutionFailed = errors.New("failed to execute query")
	ErrKeyringUnavailable   = errors.New("secure credential storage unavailable")
)
