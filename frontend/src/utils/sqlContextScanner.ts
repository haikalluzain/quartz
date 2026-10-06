import { CompletionContext } from '@codemirror/autocomplete';
import type { CompletionResult } from '@codemirror/autocomplete';

/**
 * Context-aware SQL scanner for intelligent CodeMirror autocomplete matching DataGrip semantics.
 * Tracks clause boundaries (SELECT, FROM, JOIN, WHERE, ON, etc.), query table scope,
 * aliases, and dotted member access.
 */

export type SqlClause =
  | 'SELECT_LIST'      // In SELECT clause before FROM (e.g. "SELECT nam| FROM users")
  | 'FROM_TABLE'       // In FROM clause expecting table/schema (e.g. "SELECT * FROM |")
  | 'JOIN_TABLE'       // In JOIN clause expecting table/schema (e.g. "FROM users JOIN |")
  | 'AFTER_TABLE_REF'  // After complete table/alias in FROM/JOIN (e.g. "SELECT * FROM business_attr |")
  | 'EXPRESSION'       // In WHERE, ON, HAVING, ORDER BY, GROUP BY, SET (e.g. "WHERE u.|")
  | 'OTHER';

export interface TableScopeRef {
  raw: string;
  schema?: string;
  table: string;
  alias?: string;
}

export interface DottedAccess {
  isDotted: boolean;
  isDoubleDotted: boolean;
  schemaPrefix?: string;
  tableOrAliasPrefix?: string;
  typedAfterDot: string;
  dotFromPos: number;
}

export interface SqlCursorContext {
  clause: SqlClause;
  tablesInScope: TableScopeRef[];
  dotted: DottedAccess;
  wordBefore: string;
  wordFromPos: number;
  isAfterCompleteTableInFrom: boolean;
}

const RESERVED_CLAUSE_WORDS = new Set([
  'SELECT',
  'FROM',
  'JOIN',
  'LEFT',
  'RIGHT',
  'INNER',
  'OUTER',
  'CROSS',
  'FULL',
  'NATURAL',
  'STRAIGHT_JOIN',
  'WHERE',
  'ON',
  'USING',
  'GROUP',
  'HAVING',
  'ORDER',
  'LIMIT',
  'OFFSET',
  'UNION',
  'INTERSECT',
  'EXCEPT',
  'SET',
  'INTO',
  'UPDATE',
  'TABLE',
]);

const COMMON_CLAUSE_KEYWORDS = [
  { label: 'JOIN', type: 'keyword', boost: 25 },
  { label: 'LEFT JOIN', type: 'keyword', boost: 24 },
  { label: 'INNER JOIN', type: 'keyword', boost: 23 },
  { label: 'RIGHT JOIN', type: 'keyword', boost: 22 },
  { label: 'CROSS JOIN', type: 'keyword', boost: 21 },
  { label: 'WHERE', type: 'keyword', boost: 25 },
  { label: 'GROUP BY', type: 'keyword', boost: 20 },
  { label: 'HAVING', type: 'keyword', boost: 19 },
  { label: 'ORDER BY', type: 'keyword', boost: 20 },
  { label: 'LIMIT', type: 'keyword', boost: 20 },
  { label: 'AS', type: 'keyword', boost: 22 },
];

const SQL_FUNCTIONS = [
  { label: 'COUNT', type: 'function', boost: 12 },
  { label: 'AVG', type: 'function', boost: 11 },
  { label: 'SUM', type: 'function', boost: 11 },
  { label: 'MIN', type: 'function', boost: 11 },
  { label: 'MAX', type: 'function', boost: 11 },
  { label: 'DISTINCT', type: 'keyword', boost: 12 },
  { label: 'COALESCE', type: 'function', boost: 11 },
  { label: 'NULLIF', type: 'function', boost: 11 },
  { label: 'CASE', type: 'keyword', boost: 11 },
  { label: 'NOW', type: 'function', boost: 10 },
  { label: 'CONCAT', type: 'function', boost: 10 },
];

interface Token {
  text: string;
  upper: string;
  from: number;
  to: number;
}

/**
 * Tokenizes SQL text into words, dots, commas, operators, and semicolons,
 * skipping single-line and multi-line comments and quoted strings.
 */
function tokenizeSql(sql: string): Token[] {
  const tokens: Token[] = [];
  const len = sql.length;
  let i = 0;

  while (i < len) {
    const char = sql[i];
    const nextChar = i + 1 < len ? sql[i + 1] : '';

    // 1. Whitespace
    if (/\s/.test(char)) {
      i++;
      continue;
    }

    // 2. Line comment: -- or #
    if ((char === '-' && nextChar === '-') || char === '#') {
      while (i < len && sql[i] !== '\n') i++;
      continue;
    }

    // 3. Block comment: /* ... */
    if (char === '/' && nextChar === '*') {
      i += 2;
      while (i < len && !(sql[i] === '*' && i + 1 < len && sql[i + 1] === '/')) {
        i++;
      }
      if (i < len) i += 2;
      continue;
    }

    // 4. String literal: '...'
    if (char === "'") {
      i++;
      while (i < len) {
        if (sql[i] === "'" && i + 1 < len && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }

    // 5. Quoted identifier: "..." or `...`
    if (char === '"' || char === '`') {
      const quote = char;
      const start = i;
      i++;
      while (i < len && sql[i] !== quote) {
        i++;
      }
      if (i < len) i++;
      const text = sql.slice(start, i);
      tokens.push({ text, upper: text.toUpperCase(), from: start, to: i });
      continue;
    }

    // 6. Dot
    if (char === '.') {
      tokens.push({ text: '.', upper: '.', from: i, to: i + 1 });
      i++;
      continue;
    }

    // 7. Comma
    if (char === ',') {
      tokens.push({ text: ',', upper: ',', from: i, to: i + 1 });
      i++;
      continue;
    }

    // 8. Semicolon
    if (char === ';') {
      tokens.push({ text: ';', upper: ';', from: i, to: i + 1 });
      i++;
      continue;
    }

    // 9. Word (identifiers, keywords, numbers)
    if (/[a-zA-Z0-9_]/.test(char)) {
      const start = i;
      while (i < len && /[a-zA-Z0-9_]/.test(sql[i])) {
        i++;
      }
      const text = sql.slice(start, i);
      tokens.push({ text, upper: text.toUpperCase(), from: start, to: i });
      continue;
    }

    // 10. Other operators / punctuation
    tokens.push({ text: char, upper: char, from: i, to: i + 1 });
    i++;
  }

  return tokens;
}

/**
 * Extracts all tables referenced in FROM and JOIN clauses for a statement.
 */
export function extractTablesInScope(sql: string): TableScopeRef[] {
  const tokens = tokenizeSql(sql);
  const tables: TableScopeRef[] = [];
  const len = tokens.length;
  let i = 0;

  while (i < len) {
    const t = tokens[i];
    if (t.upper === 'FROM' || t.upper === 'JOIN') {
      i++;
      // Parse table references until end of FROM/JOIN list
      while (i < len) {
        // Skip JOIN keyword modifiers like LEFT, RIGHT, INNER, OUTER, CROSS, FULL, NATURAL
        while (
          i < len &&
          ['LEFT', 'RIGHT', 'INNER', 'OUTER', 'CROSS', 'FULL', 'NATURAL'].includes(tokens[i].upper)
        ) {
          i++;
        }
        if (i < len && tokens[i].upper === 'JOIN') {
          i++;
          continue;
        }

        if (i >= len) break;

        // Check if next token is a clause terminator
        if (
          [
            'WHERE',
            'GROUP',
            'HAVING',
            'ORDER',
            'LIMIT',
            'OFFSET',
            'UNION',
            'ON',
            'USING',
            ';',
          ].includes(tokens[i].upper)
        ) {
          break;
        }

        // Parse [schema.]table
        const firstToken = tokens[i];
        if (!/^[a-zA-Z0-9_"`]+$/.test(firstToken.text)) {
          i++;
          break;
        }

        let schemaPart: string | undefined = undefined;
        let tablePart = firstToken.text.replace(/["`]/g, '');
        i++;

        // Check for dot: schema.table
        if (i < len && tokens[i].text === '.') {
          i++; // skip dot
          if (i < len && /^[a-zA-Z0-9_"`]+$/.test(tokens[i].text)) {
            schemaPart = tablePart;
            tablePart = tokens[i].text.replace(/["`]/g, '');
            i++;
          } else {
            // Trailing dot with no table identifier yet! e.g. "FROM config."
            tablePart = '';
          }
        }

        // Check for alias: [AS] aliasName
        let aliasPart: string | undefined = undefined;
        if (i < len && tokens[i].upper === 'AS') {
          i++; // skip AS
          if (
            i < len &&
            !RESERVED_CLAUSE_WORDS.has(tokens[i].upper) &&
            /^[a-zA-Z0-9_"`]+$/.test(tokens[i].text)
          ) {
            aliasPart = tokens[i].text.replace(/["`]/g, '');
            i++;
          }
        } else if (
          i < len &&
          !RESERVED_CLAUSE_WORDS.has(tokens[i].upper) &&
          tokens[i].text !== ',' &&
          tokens[i].text !== '.' &&
          tokens[i].text !== ';' &&
          /^[a-zA-Z0-9_"`]+$/.test(tokens[i].text)
        ) {
          aliasPart = tokens[i].text.replace(/["`]/g, '');
          i++;
        }

        // Add table to scope
        if (tablePart && !RESERVED_CLAUSE_WORDS.has(tablePart.toUpperCase())) {
          tables.push({
            raw: schemaPart ? `${schemaPart}.${tablePart}` : tablePart,
            schema: schemaPart,
            table: tablePart,
            alias: aliasPart,
          });
        }

        // Check if comma follows for multi-table FROM: "FROM u1, u2"
        if (i < len && tokens[i].text === ',') {
          i++; // consume comma and parse next table
          continue;
        } else {
          break;
        }
      }
      continue;
    }
    i++;
  }

  return tables;
}

/**
 * Parses dotted access at cursor position.
 */
export function parseDottedAccess(beforePos: string, pos: number): DottedAccess {
  // Double dot: "schema.table." or "schema.table.colTyped"
  const doubleDotMatch = beforePos.match(
    /(?:"?([a-zA-Z0-9_]+)"?)\.(?:"?([a-zA-Z0-9_]+)"?)\.("?[a-zA-Z0-9_]*)$/
  );
  if (doubleDotMatch) {
    const sPrefix = doubleDotMatch[1];
    const tPrefix = doubleDotMatch[2];
    const colTyped = doubleDotMatch[3] || '';
    return {
      isDotted: true,
      isDoubleDotted: true,
      schemaPrefix: sPrefix,
      tableOrAliasPrefix: tPrefix,
      typedAfterDot: colTyped,
      dotFromPos: pos - colTyped.length,
    };
  }

  // Single dot: "prefix." or "prefix.typed"
  const singleDotMatch = beforePos.match(/(?:"?([a-zA-Z0-9_]+)"?)\.("?[a-zA-Z0-9_]*)$/);
  if (singleDotMatch) {
    const prefix = singleDotMatch[1];
    const typedAfterDot = singleDotMatch[2] || '';
    return {
      isDotted: true,
      isDoubleDotted: false,
      tableOrAliasPrefix: prefix,
      typedAfterDot,
      dotFromPos: pos - typedAfterDot.length,
    };
  }

  return {
    isDotted: false,
    isDoubleDotted: false,
    typedAfterDot: '',
    dotFromPos: pos,
  };
}

/**
 * Returns full cursor context including active SQL clause, in-scope tables, and dotted access.
 */
export function getSqlCursorContext(doc: string, pos: number): SqlCursorContext {
  const beforePos = doc.slice(0, pos);
  const dotted = parseDottedAccess(beforePos, pos);

  // Extract current word
  const wordMatch = beforePos.match(/[a-zA-Z0-9_]*$/);
  const wordBefore = wordMatch ? wordMatch[0] : '';
  const wordFromPos = pos - wordBefore.length;

  // Identify statement boundaries around pos
  let stmtStart = 0;
  let stmtEnd = doc.length;

  // Find last semicolon before pos
  const lastSemi = beforePos.lastIndexOf(';');
  if (lastSemi >= 0) {
    stmtStart = lastSemi + 1;
  }
  // Find next semicolon after pos
  const nextSemi = doc.indexOf(';', pos);
  if (nextSemi >= 0) {
    stmtEnd = nextSemi;
  }

  const stmtText = doc.slice(stmtStart, stmtEnd);
  const beforeInStmt = doc.slice(stmtStart, pos);

  // Extract all tables in scope for this statement
  const tablesInScope = extractTablesInScope(stmtText);

  // Tokenize statement up to cursor to determine clause
  const tokensBefore = tokenizeSql(beforeInStmt);

  // Determine active clause by scanning backwards through tokensBefore
  let clause: SqlClause = 'OTHER';
  let isAfterCompleteTableInFrom = false;

  let lastKeywordIdx = -1;
  for (let i = tokensBefore.length - 1; i >= 0; i--) {
    const t = tokensBefore[i];
    if (RESERVED_CLAUSE_WORDS.has(t.upper)) {
      lastKeywordIdx = i;
      break;
    }
  }

  if (lastKeywordIdx >= 0) {
    const kw = tokensBefore[lastKeywordIdx].upper;
    const tokensAfterKw = tokensBefore.slice(lastKeywordIdx + 1);

    if (kw === 'SELECT') {
      clause = 'SELECT_LIST';
    } else if (kw === 'FROM' || kw === 'JOIN') {
      const isJoin = kw === 'JOIN';
      if (tokensAfterKw.length === 0) {
        clause = isJoin ? 'JOIN_TABLE' : 'FROM_TABLE';
      } else {
        const trailingWhitespace = /\s$/.test(beforeInStmt);
        const lastTok = tokensAfterKw[tokensAfterKw.length - 1];

        if (lastTok.text === ',') {
          clause = 'FROM_TABLE';
        } else if (lastTok.text === '.') {
          clause = isJoin ? 'JOIN_TABLE' : 'FROM_TABLE';
        } else if (!trailingWhitespace && tokensAfterKw.length <= 3) {
          clause = isJoin ? 'JOIN_TABLE' : 'FROM_TABLE';
        } else {
          clause = 'AFTER_TABLE_REF';
          isAfterCompleteTableInFrom = true;
        }
      }
    } else if (['WHERE', 'ON', 'USING', 'HAVING', 'ORDER', 'GROUP', 'SET'].includes(kw)) {
      clause = 'EXPRESSION';
    } else {
      clause = 'OTHER';
    }
  } else {
    clause = 'OTHER';
  }

  // Refine SELECT_LIST: if FROM appears anywhere after pos in the statement
  if (clause === 'OTHER' || clause === 'SELECT_LIST') {
    const afterInStmt = doc.slice(pos, stmtEnd);
    if (/^\s*[a-zA-Z0-9_,\s*]*\bFROM\b/i.test(afterInStmt) || /^\s*\bFROM\b/i.test(afterInStmt)) {
      clause = 'SELECT_LIST';
    }
  }

  // Check if wordBefore exactly matches an in-scope table followed by space
  if (
    (clause === 'FROM_TABLE' || clause === 'JOIN_TABLE') &&
    !dotted.isDotted &&
    tablesInScope.length > 0
  ) {
    const matchingTable = tablesInScope.find(
      (t) => t.table.toLowerCase() === wordBefore.toLowerCase()
    );
    if (matchingTable && /\s$/.test(beforeInStmt)) {
      clause = 'AFTER_TABLE_REF';
      isAfterCompleteTableInFrom = true;
    }
  }

  return {
    clause,
    tablesInScope,
    dotted,
    wordBefore,
    wordFromPos,
    isAfterCompleteTableInFrom,
  };
}

/**
 * Creates a context-aware autocomplete source matching DataGrip semantics:
 * 1. Tracks clauses (FROM, JOIN, SELECT, WHERE/ON/HAVING).
 * 2. Enforces hierarchy: database > schema > table/alias > column.
 * 3. Never suggests columns until FROM names a table in scope.
 * 4. In multiple table scope, qualifies columns by alias.
 * 5. Suppresses columns after complete table in FROM/JOIN.
 */
export function createContextAwareCompletionSource(
  schema: Record<string, any> | undefined,
  activeSchema?: string,
  activeDatabase?: string
) {
  if (!schema || Object.keys(schema).length === 0) {
    return () => null;
  }

  const isAllSchemas = !activeSchema || activeSchema === '<schema>' || activeSchema === 'all';
  const defaultSchema = isAllSchemas ? undefined : activeSchema;

  // Pre-index schemas and tables
  const schemaNames = Object.keys(schema);
  const schemaCompletions = schemaNames.map((s) => ({
    label: s,
    type: 'type',
    detail: 'schema',
    boost: 25,
  }));

  // Helper to determine if segments resolve to a table in the catalog
  const isFullyResolvedTable = (segments: string[]): boolean => {
    if (!segments || segments.length === 0) return false;

    // 1 segment: bare table name
    if (segments.length === 1) {
      const name = segments[0].toLowerCase();
      // If name matches a schema, it is not a resolved table
      if (schemaNames.some((s) => s.toLowerCase() === name)) {
        return false;
      }
      // If defaultSchema is set, check in defaultSchema
      if (defaultSchema) {
        const sEntry = Object.entries(schema).find(
          ([s]) => s.toLowerCase() === defaultSchema.toLowerCase()
        );
        if (sEntry && sEntry[1] && typeof sEntry[1] === 'object') {
          if (Object.keys(sEntry[1]).some((t) => t.toLowerCase() === name)) return true;
        }
      }
      // Check across all schemas
      for (const [, tables] of Object.entries(schema)) {
        if (tables && typeof tables === 'object') {
          if (Object.keys(tables).some((t) => t.toLowerCase() === name)) return true;
        }
      }
      return false;
    }

    // 2 segments: schema.table
    if (segments.length === 2) {
      const sName = segments[0].toLowerCase();
      const tName = segments[1].toLowerCase();
      const sEntry = Object.entries(schema).find(([s]) => s.toLowerCase() === sName);
      if (sEntry && sEntry[1] && typeof sEntry[1] === 'object') {
        return Object.keys(sEntry[1]).some((t) => t.toLowerCase() === tName);
      }
      return false;
    }

    // 3 segments: db.schema.table
    if (segments.length === 3) {
      const sName = segments[1].toLowerCase();
      const tName = segments[2].toLowerCase();
      const sEntry = Object.entries(schema).find(([s]) => s.toLowerCase() === sName);
      if (sEntry && sEntry[1] && typeof sEntry[1] === 'object') {
        return Object.keys(sEntry[1]).some((t) => t.toLowerCase() === tName);
      }
      return false;
    }

    return false;
  };

  return (context: CompletionContext): CompletionResult | null => {
    const doc = context.state.doc.toString();
    const pos = context.pos;
    const scan = getSqlCursorContext(doc, pos);

    const isFromOrJoin =
      scan.clause === 'FROM_TABLE' ||
      scan.clause === 'JOIN_TABLE' ||
      scan.clause === 'AFTER_TABLE_REF';

    // -------------------------------------------------------------
    // Depth-agnostic suppression in FROM / JOIN:
    // If cursor is in FROM/JOIN immediately after a fully resolved table reference
    // (bare table name, schema.table, or alias), no further dot should trigger column completion.
    // -------------------------------------------------------------
    if (isFromOrJoin && scan.dotted.isDotted) {
      const segments =
        scan.dotted.isDoubleDotted && scan.dotted.schemaPrefix
          ? [scan.dotted.schemaPrefix, scan.dotted.tableOrAliasPrefix || '']
          : [scan.dotted.tableOrAliasPrefix || ''];

      const isAliasMatch = scan.tablesInScope.some(
        (t) =>
          t.alias &&
          t.alias.toLowerCase() === (scan.dotted.tableOrAliasPrefix || '').toLowerCase()
      );

      if (isAliasMatch || isFullyResolvedTable(segments)) {
        return null;
      }
    }

    // -------------------------------------------------------------
    // 1. DOTTED ACCESS (schema.table.column OR alias.column OR schema.table)
    // -------------------------------------------------------------
    if (scan.dotted.isDotted) {
      // 1a. Double dot: schema.table.colTyped
      if (scan.dotted.isDoubleDotted && scan.dotted.schemaPrefix && scan.dotted.tableOrAliasPrefix) {
        const sPrefix = scan.dotted.schemaPrefix.toLowerCase();
        const tPrefix = scan.dotted.tableOrAliasPrefix.toLowerCase();
        const sEntry = Object.entries(schema).find(([s]) => s.toLowerCase() === sPrefix);
        if (sEntry && sEntry[1]) {
          const tEntry = Object.entries(sEntry[1]).find(([t]) => t.toLowerCase() === tPrefix);
          if (tEntry && Array.isArray(tEntry[1])) {
            const cols = tEntry[1];
            return {
              from: scan.dotted.dotFromPos,
              options: cols.map((c) => ({
                label: typeof c === 'string' ? c : (c as any).label || String(c),
                type: 'property',
                detail: `${tEntry[0]} column`,
                boost: 35,
              })),
              validFor: /^[a-zA-Z0-9_]*$/,
            };
          }
        }
        return null;
      }

      // 1b. Single dot: prefix.typed
      const prefix = (scan.dotted.tableOrAliasPrefix || '').toLowerCase();
      const dotPos = scan.dotted.dotFromPos;

      // Check 1: Does prefix match an alias of an in-scope table?
      const aliasMatch = scan.tablesInScope.find(
        (t) => t.alias && t.alias.toLowerCase() === prefix
      );
      if (aliasMatch) {
        const targetTable = aliasMatch.table.toLowerCase();
        const targetSchema = aliasMatch.schema ? aliasMatch.schema.toLowerCase() : undefined;

        for (const [sName, sTables] of Object.entries(schema)) {
          if (targetSchema && sName.toLowerCase() !== targetSchema) continue;
          if (!sTables || typeof sTables !== 'object') continue;
          const tEntry = Object.entries(sTables).find(([t]) => t.toLowerCase() === targetTable);
          if (tEntry && Array.isArray(tEntry[1])) {
            return {
              from: dotPos,
              options: tEntry[1].map((c) => ({
                label: typeof c === 'string' ? c : (c as any).label || String(c),
                type: 'property',
                detail: `${tEntry[0]} column`,
                boost: 35,
              })),
              validFor: /^[a-zA-Z0-9_]*$/,
            };
          }
        }
      }

      // Check 2: Does prefix match a schema in the catalog?
      const schemaEntry = Object.entries(schema).find(([s]) => s.toLowerCase() === prefix);
      if (schemaEntry && schemaEntry[1]) {
        const tablesInSchema = Object.keys(schemaEntry[1]).map((tbl) => ({
          label: tbl,
          type: 'class',
          detail: `table (${schemaEntry[0]})`,
          boost: 30,
        }));
        return {
          from: dotPos,
          options: tablesInSchema,
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }

      // Check 3: Does prefix match a table name in scope or in default schema?
      for (const [sName, sTables] of Object.entries(schema)) {
        if (defaultSchema && sName.toLowerCase() !== defaultSchema.toLowerCase()) continue;
        if (!sTables || typeof sTables !== 'object') continue;
        const tEntry = Object.entries(sTables).find(([t]) => t.toLowerCase() === prefix);
        if (tEntry && Array.isArray(tEntry[1])) {
          return {
            from: dotPos,
            options: tEntry[1].map((c) => ({
              label: typeof c === 'string' ? c : (c as any).label || String(c),
              type: 'property',
              detail: `${tEntry[0]} column`,
              boost: 35,
            })),
            validFor: /^[a-zA-Z0-9_]*$/,
          };
        }
      }

      return null;
    }

    // -------------------------------------------------------------
    // 2. AFTER COMPLETE TABLE IN FROM / JOIN (Case 1)
    // -------------------------------------------------------------
    if (scan.clause === 'AFTER_TABLE_REF') {
      const fromPos = scan.wordFromPos;
      return {
        from: fromPos,
        options: COMMON_CLAUSE_KEYWORDS,
        validFor: /^[a-zA-Z0-9_]*$/,
      };
    }

    // -------------------------------------------------------------
    // 3. TABLE POSITION IN FROM / JOIN (Cases 3a, 3b, 6)
    // -------------------------------------------------------------
    if (scan.clause === 'FROM_TABLE' || scan.clause === 'JOIN_TABLE') {
      const fromPos = scan.wordFromPos;
      // Object hierarchy: database > schema > table/alias > column
      // If no default schema is set/implied -> ONLY suggest schemas!
      if (!defaultSchema) {
        return {
          from: fromPos,
          options: schemaCompletions,
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }

      // Default schema IS set -> suggest tables in that default schema, plus schemas
      const tablesInDefault: Array<{ label: string; type: string; detail?: string; boost?: number }> = [];
      const defaultTablesObj = Object.entries(schema).find(
        ([s]) => s.toLowerCase() === defaultSchema.toLowerCase()
      );
      if (defaultTablesObj && defaultTablesObj[1]) {
        for (const tName of Object.keys(defaultTablesObj[1])) {
          tablesInDefault.push({
            label: tName,
            type: 'class',
            detail: 'table',
            boost: 25,
          });
        }
      }

      const otherSchemas = schemaNames.map((s) => ({
        label: s,
        type: 'type',
        detail: 'schema',
        boost: 12,
      }));

      return {
        from: fromPos,
        options: [...tablesInDefault, ...otherSchemas],
        validFor: /^[a-zA-Z0-9_]*$/,
      };
    }

    // -------------------------------------------------------------
    // 4. SELECT LIST & EXPRESSIONS (WHERE, ON, HAVING, ORDER BY, etc.) (Cases 2, 5)
    // -------------------------------------------------------------
    if (scan.clause === 'SELECT_LIST' || scan.clause === 'EXPRESSION') {
      const fromPos = scan.wordFromPos;

      // If no tables are in scope yet (Case 2: "SELECT nam| FROM "):
      // Suppress table columns completely until FROM names a table!
      if (scan.tablesInScope.length === 0) {
        return {
          from: fromPos,
          options: SQL_FUNCTIONS,
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }

      const options: Array<{ label: string; type: string; detail?: string; boost?: number }> = [];
      const seen = new Set<string>();

      // Case 5: Multiple tables in scope -> qualify by alias!
      const hasMultipleTables = scan.tablesInScope.length > 1;

      for (const ref of scan.tablesInScope) {
        const tNameLower = ref.table.toLowerCase();
        const sNameLower = ref.schema ? ref.schema.toLowerCase() : undefined;

        for (const [sName, sTables] of Object.entries(schema)) {
          if (sNameLower && sName.toLowerCase() !== sNameLower) continue;
          if (!sTables || typeof sTables !== 'object') continue;

          const tEntry = Object.entries(sTables).find(([t]) => t.toLowerCase() === tNameLower);
          if (tEntry && Array.isArray(tEntry[1])) {
            const cols = tEntry[1];
            const realTableName = tEntry[0];

            // 1. Alias qualification: e.g. "u.id", "u.name"
            if (ref.alias) {
              const alias = ref.alias;
              // Add alias token: "u", "o"
              const aliasKey = `alias:${alias}`;
              if (!seen.has(aliasKey)) {
                seen.add(aliasKey);
                options.push({
                  label: alias,
                  type: 'constant',
                  detail: `table alias (${realTableName})`,
                  boost: 26,
                });
              }

              for (const c of cols) {
                const colName = typeof c === 'string' ? c : (c as any).label || String(c);
                const qualifiedLabel = `${alias}.${colName}`;
                if (!seen.has(qualifiedLabel)) {
                  seen.add(qualifiedLabel);
                  options.push({
                    label: qualifiedLabel,
                    type: 'property',
                    detail: `${realTableName} column`,
                    boost: 30,
                  });
                }
              }

              // All columns insertion item: "u.col1, u.col2, ..."
              if (cols.length > 1) {
                const allColsJoined = cols
                  .map((c) => `${alias}.${typeof c === 'string' ? c : (c as any).label || String(c)}`)
                  .join(', ');
                options.push({
                  label: allColsJoined,
                  type: 'text',
                  detail: `(${alias} all columns)`,
                  boost: 26,
                });
              }
            } else {
              // Unaliased all columns insertion item
              if (cols.length > 1) {
                const allColsJoined = cols
                  .map((c) => (typeof c === 'string' ? c : (c as any).label || String(c)))
                  .join(', ');
                options.push({
                  label: allColsJoined,
                  type: 'text',
                  detail: `(${realTableName} all columns)`,
                  boost: 26,
                });
              }
            }

            // 2. Unqualified column suggestions:
            // If single table in scope, unqualified columns have high boost (30).
            // If multiple tables in scope, unqualified columns have lower boost (18) to prefer alias qualification.
            for (const c of cols) {
              const colName = typeof c === 'string' ? c : (c as any).label || String(c);
              const unqualKey = `unqual:${colName}:${realTableName}`;
              if (!seen.has(unqualKey)) {
                seen.add(unqualKey);
                options.push({
                  label: colName,
                  type: 'property',
                  detail: ref.alias ? `(${ref.alias}) ${realTableName}` : realTableName,
                  boost: hasMultipleTables ? 18 : 30,
                });
              }
            }
          }
        }
      }

      // Also append SQL functions
      options.push(...SQL_FUNCTIONS);

      return {
        from: fromPos,
        options,
        validFor: /^[a-zA-Z0-9_.]*$/,
      };
    }

    return null;
  };
}
