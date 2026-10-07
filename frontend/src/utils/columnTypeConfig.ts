/**
 * Data Type Configuration & Normalizer
 * Provides structured select options, parser, and builder for database column data types
 * with specific configurations (e.g. Timestamp timezones & precision, Varchar length, Numeric scale).
 */

export type BaseType =
  | 'varchar'
  | 'char'
  | 'text'
  | 'longtext'
  | 'timestamp'
  | 'datetime'
  | 'date'
  | 'time'
  | 'integer'
  | 'bigint'
  | 'smallint'
  | 'decimal'
  | 'float'
  | 'boolean'
  | 'uuid'
  | 'jsonb'
  | 'json'
  | 'bytea'
  | 'custom';

export interface TypeConfig {
  baseType: BaseType;
  length?: number | string;
  precision?: number | string;
  scale?: number | string;
  withTimezone?: boolean;
  onUpdateCurrentTimestamp?: boolean;
  isUnsigned?: boolean;
  customType?: string;
}

export interface TypeGroupOption {
  group: string;
  options: { label: string; value: BaseType }[];
}

export function getTypeGroupOptions(isMySQL: boolean): TypeGroupOption[] {
  const groups: TypeGroupOption[] = [
    {
      group: 'Text & Strings',
      options: [
        { label: 'VARCHAR — Variable text with length', value: 'varchar' },
        { label: 'TEXT — Unbounded long text', value: 'text' },
        { label: 'CHAR — Fixed length character', value: 'char' },
        ...(isMySQL ? [{ label: 'LONGTEXT — Maximum capacity text', value: 'longtext' as BaseType }] : []),
      ],
    },
    {
      group: 'Date & Time',
      options: isMySQL
        ? [
            { label: 'DATETIME — Date and time (YYYY-MM-DD HH:MM:SS)', value: 'datetime' },
            { label: 'TIMESTAMP — Unix timestamp with auto-update', value: 'timestamp' },
            { label: 'DATE — Calendar date (YYYY-MM-DD)', value: 'date' },
            { label: 'TIME — Time of day (HH:MM:SS)', value: 'time' },
          ]
        : [
            { label: 'TIMESTAMPTZ — Timestamp with Time Zone', value: 'timestamp' },
            { label: 'TIMESTAMP — Timestamp without Time Zone', value: 'datetime' },
            { label: 'DATE — Calendar date (YYYY-MM-DD)', value: 'date' },
            { label: 'TIME — Time of day', value: 'time' },
          ],
    },
    {
      group: 'Numeric & Integers',
      options: [
        { label: isMySQL ? 'INT — 32-bit Integer' : 'INTEGER — 32-bit Integer', value: 'integer' },
        { label: 'BIGINT — 64-bit Large Integer', value: 'bigint' },
        { label: 'SMALLINT — 16-bit Small Integer', value: 'smallint' },
        { label: isMySQL ? 'DECIMAL — Exact fixed-point numeric' : 'NUMERIC / DECIMAL — Exact fixed-point', value: 'decimal' },
        { label: isMySQL ? 'DOUBLE — Floating point' : 'DOUBLE PRECISION — Floating point', value: 'float' },
      ],
    },
    {
      group: 'Boolean',
      options: [
        { label: isMySQL ? 'BOOLEAN (TINYINT 1)' : 'BOOLEAN (TRUE / FALSE)', value: 'boolean' },
      ],
    },
    {
      group: 'Identifiers, JSON & Binary',
      options: isMySQL
        ? [
            { label: 'CHAR(36) — UUID String', value: 'uuid' },
            { label: 'JSON — JSON document', value: 'json' },
            { label: 'BLOB — Binary data', value: 'bytea' },
          ]
        : [
            { label: 'UUID — Universally Unique Identifier', value: 'uuid' },
            { label: 'JSONB — Binary JSON (Indexed & Queryable)', value: 'jsonb' },
            { label: 'JSON — Plain JSON text', value: 'json' },
            { label: 'BYTEA — Binary byte array', value: 'bytea' },
          ],
    },
    {
      group: 'Custom',
      options: [
        { label: 'Custom / Other Data Type...', value: 'custom' },
      ],
    },
  ];

  return groups;
}

/**
 * Detects whether a MySQL column definition or extra string specifies ON UPDATE CURRENT_TIMESTAMP.
 */
export function hasMySQLOnUpdate(extra?: string, rawDataType?: string): boolean {
  return Boolean(
    (extra && /on\s+update\s+current_timestamp/i.test(extra)) ||
    (rawDataType && /on\s+update\s+current_timestamp/i.test(rawDataType))
  );
}

/**
 * Parses an existing raw database data type string into a structured TypeConfig.
 */
export function parseDataType(rawDataType: string, isMySQL: boolean, extra?: string): TypeConfig {
  let raw = (rawDataType || '').trim();
  const hasOnUpdate = isMySQL && hasMySQLOnUpdate(extra, raw);

  // Strip any inline ON UPDATE CURRENT_TIMESTAMP from raw for clean base matching
  raw = raw.replace(/\s+on\s+update\s+current_timestamp(?:\s*\(\s*\d*\s*\))?/i, '').trim();
  const lower = raw.toLowerCase();

  // 1. Check for varchar / character varying
  const varcharMatch = lower.match(/^(?:character varying|varchar)\s*(?:\(\s*(\d+)\s*\))?/i);
  if (varcharMatch) {
    return {
      baseType: 'varchar',
      length: varcharMatch[1] ? parseInt(varcharMatch[1], 10) : (isMySQL ? 255 : undefined),
    };
  }

  // 2. Check for char / character
  const charMatch = lower.match(/^(?:char|character)\s*(?:\(\s*(\d+)\s*\))?/i);
  if (charMatch) {
    const len = charMatch[1] ? parseInt(charMatch[1], 10) : 1;
    if (len === 36) {
      return { baseType: 'uuid' };
    }
    return {
      baseType: 'char',
      length: len,
    };
  }

  // 3. Text types
  if (lower === 'text') return { baseType: 'text' };
  if (lower === 'longtext') return { baseType: 'longtext' };

  // 4. Timestamp types
  // PostgreSQL "timestamp with time zone" or "timestamptz" or "timestamp(6) with time zone"
  const tsWithTzMatch = lower.match(/^timestamp\s*(?:\(\s*(\d+)\s*\))?\s*with time zone|^timestamptz(?:\s*\(\s*(\d+)\s*\))?/i);
  if (tsWithTzMatch) {
    const prec = tsWithTzMatch[1] || tsWithTzMatch[2] || '';
    return {
      baseType: 'timestamp',
      withTimezone: true,
      precision: prec ? parseInt(prec, 10) : undefined,
    };
  }

  // "timestamp without time zone" or "timestamp"
  const tsWithoutTzMatch = lower.match(/^timestamp\s*(?:\(\s*(\d+)\s*\))?\s*(?:without time zone)?$/i);
  if (tsWithoutTzMatch) {
    const prec = tsWithoutTzMatch[1] || '';
    if (isMySQL) {
      return {
        baseType: 'timestamp',
        precision: prec ? parseInt(prec, 10) : undefined,
        onUpdateCurrentTimestamp: hasOnUpdate,
      };
    }
    return {
      baseType: 'datetime', // PostgreSQL timestamp without time zone
      withTimezone: false,
      precision: prec ? parseInt(prec, 10) : undefined,
    };
  }

  // MySQL datetime or datetime(6)
  const dtMatch = lower.match(/^datetime\s*(?:\(\s*(\d+)\s*\))?/i);
  if (dtMatch) {
    const prec = dtMatch[1] || '';
    return {
      baseType: 'datetime',
      precision: prec ? parseInt(prec, 10) : undefined,
      onUpdateCurrentTimestamp: hasOnUpdate,
    };
  }

  // Date
  if (lower === 'date') return { baseType: 'date' };

  // Time
  const timeMatch = lower.match(/^time\s*(?:\(\s*(\d+)\s*\))?(?:\s*(with|without) time zone)?/i);
  if (timeMatch) {
    const prec = timeMatch[1] || '';
    const withTz = timeMatch[2]?.toLowerCase() === 'with';
    return {
      baseType: 'time',
      precision: prec ? parseInt(prec, 10) : undefined,
      withTimezone: withTz,
    };
  }

  // 5. Numeric & Integers
  const decimalMatch = lower.match(/^(?:decimal|numeric)\s*(?:\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\))?/i);
  if (decimalMatch) {
    return {
      baseType: 'decimal',
      precision: decimalMatch[1] ? parseInt(decimalMatch[1], 10) : (isMySQL ? 10 : 12),
      scale: decimalMatch[2] !== undefined ? parseInt(decimalMatch[2], 10) : 2,
    };
  }

  const isUnsigned = lower.includes('unsigned');

  if (lower.startsWith('int') || lower.startsWith('integer')) {
    return { baseType: 'integer', isUnsigned };
  }
  if (lower.startsWith('bigint')) {
    return { baseType: 'bigint', isUnsigned };
  }
  if (lower.startsWith('smallint')) {
    return { baseType: 'smallint', isUnsigned };
  }
  if (lower.startsWith('float') || lower.startsWith('double') || lower.startsWith('real')) {
    return { baseType: 'float' };
  }

  // 6. Boolean
  if (lower === 'bool' || lower === 'boolean' || lower === 'tinyint(1)') {
    return { baseType: 'boolean' };
  }

  // 7. Identifiers, JSON, Binary
  if (lower === 'uuid') return { baseType: 'uuid' };
  if (lower === 'jsonb') return { baseType: 'jsonb' };
  if (lower === 'json') return { baseType: 'json' };
  if (lower === 'bytea' || lower === 'blob' || lower.includes('blob')) return { baseType: 'bytea' };

  // Fallback to custom
  return {
    baseType: 'custom',
    customType: raw,
  };
}

/**
 * Builds the database-ready SQL data type string and optional ON UPDATE clause from TypeConfig.
 */
export function buildFormattedDataType(config: TypeConfig, isMySQL: boolean): { dataType: string; onUpdateClause?: string } {
  const { baseType, length, precision, scale, withTimezone, onUpdateCurrentTimestamp, isUnsigned, customType } = config;

  switch (baseType) {
    case 'varchar': {
      if (length !== undefined && String(length).trim() !== '') {
        return { dataType: `varchar(${length})` };
      }
      return { dataType: isMySQL ? 'varchar(255)' : 'varchar' };
    }
    case 'char': {
      const len = length !== undefined && String(length).trim() !== '' ? length : 1;
      return { dataType: `char(${len})` };
    }
    case 'text':
      return { dataType: 'text' };
    case 'longtext':
      return { dataType: isMySQL ? 'longtext' : 'text' };

    case 'timestamp': {
      const prec = precision !== undefined && String(precision).trim() !== '' ? `(${precision})` : '';
      if (isMySQL) {
        return {
          dataType: `timestamp${prec}`,
          onUpdateClause: onUpdateCurrentTimestamp ? 'ON UPDATE CURRENT_TIMESTAMP' : undefined,
        };
      }
      // PostgreSQL
      const tz = withTimezone === false ? 'without time zone' : 'with time zone';
      return { dataType: `timestamp${prec} ${tz}` };
    }

    case 'datetime': {
      const prec = precision !== undefined && String(precision).trim() !== '' ? `(${precision})` : '';
      if (isMySQL) {
        return {
          dataType: `datetime${prec}`,
          onUpdateClause: onUpdateCurrentTimestamp ? 'ON UPDATE CURRENT_TIMESTAMP' : undefined,
        };
      }
      // PostgreSQL without time zone
      return { dataType: `timestamp${prec} without time zone` };
    }

    case 'date':
      return { dataType: 'date' };

    case 'time': {
      const prec = precision !== undefined && String(precision).trim() !== '' ? `(${precision})` : '';
      if (isMySQL) {
        return { dataType: `time${prec}` };
      }
      const tz = withTimezone ? ' with time zone' : '';
      return { dataType: `time${prec}${tz}` };
    }

    case 'integer':
      if (isMySQL) {
        return { dataType: isUnsigned ? 'int unsigned' : 'int' };
      }
      return { dataType: 'integer' };

    case 'bigint':
      if (isMySQL) {
        return { dataType: isUnsigned ? 'bigint unsigned' : 'bigint' };
      }
      return { dataType: 'bigint' };

    case 'smallint':
      if (isMySQL) {
        return { dataType: isUnsigned ? 'smallint unsigned' : 'smallint' };
      }
      return { dataType: 'smallint' };

    case 'decimal': {
      const p = precision !== undefined && String(precision).trim() !== '' ? precision : (isMySQL ? 10 : 12);
      const s = scale !== undefined && String(scale).trim() !== '' ? scale : 2;
      return { dataType: isMySQL ? `decimal(${p}, ${s})` : `numeric(${p}, ${s})` };
    }

    case 'float':
      return { dataType: isMySQL ? 'double' : 'double precision' };

    case 'boolean':
      return { dataType: isMySQL ? 'tinyint(1)' : 'boolean' };

    case 'uuid':
      return { dataType: isMySQL ? 'char(36)' : 'uuid' };

    case 'jsonb':
      return { dataType: isMySQL ? 'json' : 'jsonb' };

    case 'json':
      return { dataType: 'json' };

    case 'bytea':
      return { dataType: isMySQL ? 'blob' : 'bytea' };

    case 'custom':
    default:
      return { dataType: customType?.trim() || 'text' };
  }
}

/**
 * Normalizes a database data type string into its canonical representation for safe equivalence comparison.
 * Handles dialect-specific aliases (e.g. PostgreSQL "character varying" vs "varchar", "int4" vs "integer",
 * "timestamp" vs "timestamp without time zone", and MySQL "int(11)" vs "int").
 */
export function normalizeDataType(raw: string, isMySQL: boolean): string {
  if (!raw) return '';
  let str = raw.trim().toLowerCase().replace(/\s+/g, ' ');

  // Strip extraneous spaces around parentheses: e.g. "varchar ( 255 )" -> "varchar(255)"
  str = str.replace(/\s*\(\s*/g, '(').replace(/\s*\)/g, ')');

  // Strip inline update clause if any
  str = str.replace(/\s+on\s+update\s+current_timestamp(?:\(\d*\))?/i, '').trim();

  if (isMySQL) {
    // In MySQL, int(11), int(10), etc. are identical to int in MySQL 8.0
    if (str === 'integer' || /^int\(\d+\)$/.test(str)) {
      return 'int';
    }
    if (/^bigint\(\d+\)$/.test(str)) {
      return 'bigint';
    }
    if (/^smallint\(\d+\)$/.test(str)) {
      return 'smallint';
    }
    if (/^tinyint\(1\)$/.test(str) || str === 'bool' || str === 'boolean') {
      return 'boolean';
    }
    if (/^tinyint\(\d+\)$/.test(str)) {
      return 'tinyint';
    }
    if (str.startsWith('dec(') || str.startsWith('decimal(') || str.startsWith('numeric(')) {
      return str.replace(/^(?:dec|numeric)\(/, 'decimal(');
    }
    // MySQL varchar without length defaults to varchar(255)
    if (str === 'varchar') {
      return 'varchar(255)';
    }
    return str;
  }

  // PostgreSQL normalization:
  // 1. character varying <-> varchar
  if (str.startsWith('character varying')) {
    str = str.replace(/^character varying/, 'varchar');
  }
  // 2. character <-> char
  if (str.startsWith('character(') || str === 'character') {
    str = str.replace(/^character/, 'char');
  }
  if (str === 'char') {
    str = 'char(1)';
  }
  // 3. integer aliases: int, int4 -> integer
  if (str === 'int' || str === 'int4') {
    str = 'integer';
  }
  // 4. bigint aliases: int8 -> bigint
  if (str === 'int8') {
    str = 'bigint';
  }
  // 5. smallint aliases: int2 -> smallint
  if (str === 'int2') {
    str = 'smallint';
  }
  // 6. boolean aliases: bool -> boolean
  if (str === 'bool') {
    str = 'boolean';
  }
  // 7. decimal -> numeric
  if (str.startsWith('decimal')) {
    str = str.replace(/^decimal/, 'numeric');
  }
  // 8. float8 -> double precision
  if (str === 'float8') {
    str = 'double precision';
  }
  // 9. float4 -> real
  if (str === 'float4') {
    str = 'real';
  }
  // 10. timestamptz -> timestamp with time zone
  if (str.startsWith('timestamptz')) {
    const precMatch = str.match(/^timestamptz(?:\((\d+)\))?/);
    const prec = precMatch && precMatch[1] ? `(${precMatch[1]})` : '';
    str = `timestamp${prec} with time zone`;
  }
  // 11. timestamp -> timestamp without time zone (PostgreSQL default)
  if (str === 'timestamp' || /^timestamp\(\d+\)$/.test(str)) {
    str = `${str} without time zone`;
  }
  // 12. timetz -> time with time zone
  if (str.startsWith('timetz')) {
    const precMatch = str.match(/^timetz(?:\((\d+)\))?/);
    const prec = precMatch && precMatch[1] ? `(${precMatch[1]})` : '';
    str = `time${prec} with time zone`;
  }
  // 13. time -> time without time zone
  if (str === 'time' || /^time\(\d+\)$/.test(str)) {
    str = `${str} without time zone`;
  }

  return str;
}

/**
 * Compares two data type strings for semantic equivalence under the target database dialect.
 */
export function isSameDataType(typeA: string, typeB: string, isMySQL: boolean): boolean {
  if (!typeA && !typeB) return true;
  if (!typeA || !typeB) return false;
  return normalizeDataType(typeA, isMySQL) === normalizeDataType(typeB, isMySQL);
}

