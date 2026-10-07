import type { BaseType } from './columnTypeConfig.ts';

export type DefaultValueMode =
  | 'none'
  | 'current_timestamp'
  | 'now'
  | 'current_date'
  | 'current_time'
  | 'specific_datetime'
  | 'specific_date'
  | 'specific_time'
  | 'boolean_true'
  | 'boolean_false'
  | 'zero'
  | 'specific_number'
  | 'uuid_generate'
  | 'specific_uuid'
  | 'empty_string'
  | 'string_literal'
  | 'empty_json_object'
  | 'empty_json_array'
  | 'specific_json'
  | 'custom_expression';

export interface DefaultConfigOption {
  mode: DefaultValueMode;
  label: string;
}

export interface ParsedDefault {
  mode: DefaultValueMode;
  customValue: string;
}

/**
 * Returns available preset modes for a given BaseType and database engine.
 */
export function getDefaultOptionsForType(baseType: BaseType, isMySQL: boolean): DefaultConfigOption[] {
  switch (baseType) {
    case 'timestamp':
    case 'datetime':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'current_timestamp', label: 'CURRENT_TIMESTAMP (Current time)' },
        { mode: 'now', label: isMySQL ? 'NOW()' : 'now() (Current time)' },
        { mode: 'specific_datetime', label: 'Specific Date & Time...' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'date':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'current_date', label: 'CURRENT_DATE (Current date)' },
        { mode: 'specific_date', label: 'Specific Date...' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'time':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'current_time', label: 'CURRENT_TIME (Current time)' },
        { mode: 'specific_time', label: 'Specific Time...' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'boolean':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'boolean_true', label: isMySQL ? 'TRUE (1)' : 'TRUE' },
        { mode: 'boolean_false', label: isMySQL ? 'FALSE (0)' : 'FALSE' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'integer':
    case 'bigint':
    case 'smallint':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'zero', label: '0 (Zero)' },
        { mode: 'specific_number', label: 'Specific Integer...' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'decimal':
    case 'float':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'zero', label: '0 (Zero)' },
        { mode: 'specific_number', label: 'Specific Number...' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'uuid':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'uuid_generate', label: isMySQL ? 'UUID() (Auto-generate)' : 'gen_random_uuid() (Auto-generate)' },
        { mode: 'specific_uuid', label: 'Specific UUID...' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'json':
    case 'jsonb':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'empty_json_object', label: "'{}' (Empty Object)" },
        { mode: 'empty_json_array', label: "'[]' (Empty Array)" },
        { mode: 'specific_json', label: 'Custom JSON Document...' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'varchar':
    case 'char':
    case 'text':
    case 'longtext':
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'empty_string', label: "'' (Empty String)" },
        { mode: 'string_literal', label: 'String Literal...' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];

    case 'bytea':
    case 'custom':
    default:
      return [
        { mode: 'none', label: 'None (NULL)' },
        { mode: 'custom_expression', label: 'Custom SQL Expression...' },
      ];
  }
}

/**
 * Returns current timestamp formatted as YYYY-MM-DD HH:mm:ss for date & time picker.
 */
export function getDefaultTimestampNow(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Returns today's date formatted as YYYY-MM-DD for date input.
 */
export function getDefaultDateToday(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Returns current time formatted as HH:mm:ss for time input.
 */
export function getDefaultTimeNow(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Parses raw default expression from database or user draft into a structured mode and value.
 */
export function parseDefaultValue(
  rawDefault: string | undefined | null,
  baseType: BaseType,
  isMySQL: boolean
): ParsedDefault {
  if (!rawDefault || rawDefault.trim() === '' || rawDefault.trim().toUpperCase() === 'NULL') {
    return { mode: 'none', customValue: '' };
  }

  const trimmed = rawDefault.trim();

  // Strip Postgres type cast suffix for literal matching: e.g. "'active'::text" -> "'active'"
  let uncast = trimmed;
  const castMatch = trimmed.match(/^('[\s\S]*')(?:::[\w\s"()]+)$/);
  if (castMatch) {
    uncast = castMatch[1];
  }

  switch (baseType) {
    case 'timestamp':
    case 'datetime': {
      if (/^current_timestamp(\(\d*\))?$/i.test(trimmed)) {
        return { mode: 'current_timestamp', customValue: '' };
      }
      if (/^now\(\)$/i.test(trimmed)) {
        return { mode: 'now', customValue: '' };
      }
      const tsMatch = uncast.match(/^'(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?)'/i);
      if (tsMatch) {
        const dtVal = tsMatch[1].replace('T', ' ').slice(0, 19);
        return { mode: 'specific_datetime', customValue: dtVal };
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    case 'date': {
      if (/^current_date$/i.test(trimmed)) {
        return { mode: 'current_date', customValue: '' };
      }
      const dMatch = uncast.match(/^'(\d{4}-\d{2}-\d{2})'/i);
      if (dMatch) {
        return { mode: 'specific_date', customValue: dMatch[1] };
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    case 'time': {
      if (/^current_time$/i.test(trimmed)) {
        return { mode: 'current_time', customValue: '' };
      }
      const tMatch = uncast.match(/^'(\d{2}:\d{2}(?::\d{2})?)'/i);
      if (tMatch) {
        return { mode: 'specific_time', customValue: tMatch[1] };
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    case 'boolean': {
      if (/^(true|'true'|1)$/i.test(trimmed)) {
        return { mode: 'boolean_true', customValue: '' };
      }
      if (/^(false|'false'|0)$/i.test(trimmed)) {
        return { mode: 'boolean_false', customValue: '' };
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    case 'integer':
    case 'bigint':
    case 'smallint': {
      if (trimmed === '0') {
        return { mode: 'zero', customValue: '' };
      }
      if (/^-?\d+$/.test(trimmed)) {
        return { mode: 'specific_number', customValue: trimmed };
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    case 'decimal':
    case 'float': {
      if (trimmed === '0' || trimmed === '0.0' || trimmed === "'0'") {
        return { mode: 'zero', customValue: '' };
      }
      if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
        return { mode: 'specific_number', customValue: trimmed };
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    case 'uuid': {
      if (/^(gen_random_uuid\(\)|\(?uuid\(\)\)?)$/i.test(trimmed)) {
        return { mode: 'uuid_generate', customValue: '' };
      }
      const uuidMatch = trimmed.match(/^'?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'?$/i);
      if (uuidMatch) {
        return { mode: 'specific_uuid', customValue: uuidMatch[1] };
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    case 'json':
    case 'jsonb': {
      if (uncast === "'{}'" || trimmed === '{}') {
        return { mode: 'empty_json_object', customValue: '' };
      }
      if (uncast === "'[]'" || trimmed === '[]') {
        return { mode: 'empty_json_array', customValue: '' };
      }
      if (uncast.startsWith("'") && uncast.endsWith("'")) {
        const jsonContent = uncast.slice(1, -1).replace(/''/g, "'");
        try {
          JSON.parse(jsonContent);
          return { mode: 'specific_json', customValue: jsonContent };
        } catch {
          // not valid json literal
        }
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    case 'varchar':
    case 'char':
    case 'text':
    case 'longtext': {
      if (uncast === "''") {
        return { mode: 'empty_string', customValue: '' };
      }
      if (uncast.startsWith("'") && uncast.endsWith("'")) {
        const strContent = uncast.slice(1, -1).replace(/''/g, "'");
        return { mode: 'string_literal', customValue: strContent };
      }
      return { mode: 'custom_expression', customValue: trimmed };
    }

    default:
      return { mode: 'custom_expression', customValue: trimmed };
  }
}

/**
 * Builds formatted SQL default clause expression from mode and contextual value.
 */
export function buildDefaultValueString(
  mode: DefaultValueMode,
  customVal: string,
  baseType: BaseType,
  isMySQL: boolean
): string {
  switch (mode) {
    case 'none':
      return '';

    case 'current_timestamp':
      return 'CURRENT_TIMESTAMP';

    case 'now':
      return isMySQL ? 'NOW()' : 'now()';

    case 'current_date':
      return 'CURRENT_DATE';

    case 'current_time':
      return 'CURRENT_TIME';

    case 'specific_datetime': {
      if (!customVal.trim()) return '';
      let normalized = customVal.trim().replace('T', ' ');
      if (normalized.length === 16) {
        normalized += ':00';
      }
      return `'${normalized}'`;
    }

    case 'specific_date':
      return customVal.trim() ? `'${customVal.trim()}'` : '';

    case 'specific_time': {
      if (!customVal.trim()) return '';
      let normalized = customVal.trim();
      if (normalized.length === 5) {
        normalized += ':00';
      }
      return `'${normalized}'`;
    }

    case 'boolean_true':
      return isMySQL ? '1' : 'TRUE';

    case 'boolean_false':
      return isMySQL ? '0' : 'FALSE';

    case 'zero':
      return '0';

    case 'specific_number':
      return customVal.trim();

    case 'uuid_generate':
      return isMySQL ? '(UUID())' : 'gen_random_uuid()';

    case 'specific_uuid': {
      const clean = customVal.trim().replace(/'/g, '');
      return clean ? `'${clean}'` : '';
    }

    case 'empty_string':
      return "''";

    case 'string_literal':
      return `'${customVal.replace(/'/g, "''")}'`;

    case 'empty_json_object':
      return "'{}'";

    case 'empty_json_array':
      return "'[]'";

    case 'specific_json':
      return customVal.trim() ? `'${customVal.trim().replace(/'/g, "''")}'` : '';

    case 'custom_expression':
      return customVal.trim();

    default:
      return customVal.trim();
  }
}
