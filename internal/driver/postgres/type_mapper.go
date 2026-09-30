package postgres

import (
	"encoding/hex"
	"fmt"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"
)

// NormalizeValue transforms database-specific types into standard JSON-serializable primitives.
// This ensures that complex PostgreSQL types (UUIDs, JSONB, bytea, timestamps, intervals, numerics)
// are serialized predictably without throwing JSON marshalling errors.
func NormalizeValue(val any) any {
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
	case [16]byte: // standard UUID array
		return fmt.Sprintf("%x-%x-%x-%x-%x", v[0:4], v[4:6], v[6:8], v[8:10], v[10:16])
	case pgtype.Numeric:
		if !v.Valid {
			return nil
		}
		text, err := v.Value()
		if err != nil {
			return nil
		}
		return text
	case []any:
		res := make([]any, len(v))
		for i, item := range v {
			res[i] = NormalizeValue(item)
		}
		return res
	default:
		return v
	}
}
