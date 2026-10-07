import type { ColumnInfo, ConstraintInfo } from '../../bindings/quartz/internal/domain/models'

export type ColumnEditorKind =
  | 'boolean'
  | 'enum'
  | 'date'
  | 'time'
  | 'datetime'
  | 'text'

/**
 * Extract allowed string values from a SQL CHECK constraint clause.
 * Supports PostgreSQL '= ANY (ARRAY[...])', 'IN (...)', and chained 'OR col = ...' formats.
 */
export function extractCheckConstraintValues(
  colName: string,
  constraints?: ConstraintInfo[] | null,
): string[] {
  if (!constraints || constraints.length === 0 || !colName) return []

  const checkConstraints = constraints.filter(
    (c) =>
      c.type === 'CHECK' &&
      c.checkClause &&
      (c.columnName === '' || c.columnName.toLowerCase() === colName.toLowerCase()),
  )

  for (const con of checkConstraints) {
    const clause = con.checkClause || ''
    const lowerClause = clause.toLowerCase()
    const lowerCol = colName.toLowerCase()

    // Must mention the target column name
    if (!lowerClause.includes(lowerCol)) continue

    const matches: string[] = []

    // Pattern 1: IN ('a', 'b', 'c')
    // Pattern 2: = ANY (ARRAY['a'::text, 'b'::text])
    // Pattern 3: (status = 'a' OR status = 'b')
    const regex = /'([^']+)'/g
    let match: RegExpExecArray | null

    while ((match = regex.exec(clause)) !== null) {
      const val = match[1]
      if (val && !matches.includes(val)) {
        matches.push(val)
      }
    }

    if (matches.length > 0 && matches.length <= 50) {
      return matches
    }
  }

  return []
}

/**
 * Determines whether a column is auto-incrementing (or sequence/identity-generated).
 */
export function isAutoIncrementColumn(
  col?:
    | ColumnInfo
    | {
        name: string
        dataType?: string
        defaultValue?: string
        isAutoIncrement?: boolean
      }
    | null,
): boolean {
  if (!col) return false
  if (col.isAutoIncrement) return true
  const def = (col.defaultValue || '').toLowerCase()
  if (def.includes('nextval(')) return true
  const dt = (col.dataType || '').toLowerCase()
  if (dt === 'serial' || dt === 'bigserial' || dt === 'smallserial') return true
  return false
}

/**
 * Classifies a database column into the appropriate specialized cell editor kind.
 */
export function classifyColumnEditor(
  col: ColumnInfo | { name: string; dataType: string; isNullable?: boolean; enumValues?: string[] | null },
  constraints?: ConstraintInfo[] | null,
  cellSampleValue?: any,
): { kind: ColumnEditorKind; options?: string[] } {
  const rawType = (col.dataType || '').toLowerCase().trim()
  const colName = col.name || ''

  // 1. Boolean classification
  if (
    rawType === 'bool' ||
    rawType === 'boolean' ||
    rawType === 'tinyint(1)' ||
    (typeof cellSampleValue === 'boolean' && (!rawType || rawType === 'unknown'))
  ) {
    return { kind: 'boolean' }
  }

  // 2. Explicit Database Enum values
  if (col.enumValues && col.enumValues.length > 0) {
    return { kind: 'enum', options: col.enumValues }
  }

  // MySQL ENUM in dataType string: enum('a','b','c')
  if (rawType.startsWith('enum(') && rawType.endsWith(')')) {
    const inner = rawType.slice(5, -1)
    const options = inner
      .split(',')
      .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean)
    if (options.length > 0) {
      return { kind: 'enum', options }
    }
  }

  // 3. CHECK constraint options
  const checkOptions = extractCheckConstraintValues(colName, constraints)
  if (checkOptions.length > 0) {
    return { kind: 'enum', options: checkOptions }
  }

  // 4. Date only
  if (rawType === 'date') {
    return { kind: 'date' }
  }

  // 5. Time only
  if (
    rawType === 'time' ||
    rawType === 'timetz' ||
    rawType.startsWith('time without time zone') ||
    rawType.startsWith('time with time zone')
  ) {
    return { kind: 'time' }
  }

  // 6. DateTime / Timestamp
  if (
    rawType === 'datetime' ||
    rawType === 'timestamp' ||
    rawType === 'timestamptz' ||
    rawType.startsWith('timestamp without time zone') ||
    rawType.startsWith('timestamp with time zone')
  ) {
    return { kind: 'datetime' }
  }

  // Fallback to standard seamless text/number input
  return { kind: 'text' }
}
