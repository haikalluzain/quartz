/**
 * Utility to parse SQL text into individual statements with character offsets,
 * respecting single quotes, double quotes, backticks, comments, and PostgreSQL dollar-quoted strings.
 */

export interface SqlStatement {
  text: string;          // The statement SQL including trailing semicolon
  trimmedText: string;   // Without trailing semicolon or outer whitespace
  from: number;          // Start index of actual statement content (first non-whitespace)
  to: number;            // End index of statement (inclusive of semicolon)
  rawFrom: number;       // Start index including preceding whitespace
  rawTo: number;         // End index including following whitespace/newline
  startLine: number;     // 1-based start line
  endLine: number;       // 1-based end line
}

export interface TargetSqlResult {
  query: string;
  type: 'selection' | 'statement' | 'all' | 'empty';
  from?: number;
  to?: number;
  statementIndex?: number;
}

/**
 * Splits SQL document text into individual executable statements.
 */
export function parseSqlStatements(docText: string): SqlStatement[] {
  const statements: SqlStatement[] = [];
  const len = docText.length;
  if (len === 0) return statements;

  let currentStart = -1;
  let currentRawStart = 0;
  let i = 0;

  // Track line numbers
  let currentLine = 1;
  let statementStartLine = 1;

  while (i < len) {
    const char = docText[i];
    const nextChar = i + 1 < len ? docText[i + 1] : '';

    if (char === '\n') {
      currentLine++;
    }

    // Skip leading whitespace and comments when no statement is started
    if (currentStart === -1) {
      if (/\s/.test(char)) {
        i++;
        continue;
      }
      // Single-line comment before statement
      if ((char === '-' && nextChar === '-') || char === '#') {
        while (i < len && docText[i] !== '\n') {
          i++;
        }
        continue;
      }
      // Block comment before statement
      if (char === '/' && nextChar === '*') {
        i += 2;
        while (i < len && !(docText[i] === '*' && i + 1 < len && docText[i + 1] === '/')) {
          if (docText[i] === '\n') currentLine++;
          i++;
        }
        if (i < len) i += 2;
        continue;
      }

      // Non-whitespace, non-comment character found -> start of statement
      currentStart = i;
      statementStartLine = currentLine;
    }

    // 1. Single-line comment inside statement: -- or #
    if ((char === '-' && nextChar === '-') || char === '#') {
      while (i < len && docText[i] !== '\n') {
        i++;
      }
      continue;
    }

    // 2. Block comment inside statement: /* ... */
    if (char === '/' && nextChar === '*') {
      i += 2;
      while (i < len && !(docText[i] === '*' && i + 1 < len && docText[i + 1] === '/')) {
        if (docText[i] === '\n') currentLine++;
        i++;
      }
      if (i < len) i += 2; // skip */
      continue;
    }

    // 3. Single quote string: '...' (handles '' escaping)
    if (char === "'") {
      i++;
      while (i < len) {
        if (docText[i] === '\n') currentLine++;
        if (docText[i] === "'") {
          // Check for escaped quote ''
          if (i + 1 < len && docText[i + 1] === "'") {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (docText[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        i++;
      }
      continue;
    }

    // 4. Double quote identifier / string: "..."
    if (char === '"') {
      i++;
      while (i < len) {
        if (docText[i] === '\n') currentLine++;
        if (docText[i] === '"') {
          if (i + 1 < len && docText[i + 1] === '"') {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (docText[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        i++;
      }
      continue;
    }

    // 5. Backtick identifier: `...`
    if (char === '`') {
      i++;
      while (i < len) {
        if (docText[i] === '\n') currentLine++;
        if (docText[i] === '`') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // 6. PostgreSQL Dollar-quoted string: $tag$ ... $tag$
    if (char === '$') {
      const tagMatch = docText.slice(i).match(/^\$([a-zA-Z0-9_]*)\$/);
      if (tagMatch) {
        const fullTag = tagMatch[0];
        i += fullTag.length;
        const closeIdx = docText.indexOf(fullTag, i);
        if (closeIdx !== -1) {
          // Count newlines inside dollar quote
          for (let k = i; k < closeIdx + fullTag.length; k++) {
            if (docText[k] === '\n') currentLine++;
          }
          i = closeIdx + fullTag.length;
          continue;
        }
      }
    }

    // 7. Statement delimiter: Semicolon
    if (char === ';') {
      const stmtEnd = i + 1; // include semicolon
      const rawText = docText.slice(currentStart, stmtEnd);
      const text = rawText.trim();

      if (text.length > 0) {
        let trimmed = text;
        if (trimmed.endsWith(';')) {
          trimmed = trimmed.slice(0, -1).trim();
        }

        statements.push({
          text: rawText,
          trimmedText: trimmed,
          from: currentStart,
          to: stmtEnd,
          rawFrom: currentRawStart,
          rawTo: stmtEnd,
          startLine: statementStartLine,
          endLine: currentLine,
        });
      }

      currentStart = -1;
      i++;

      // Skip any inline trailing whitespace or trailing single-line comment on the same line
      while (i < len && (docText[i] === ' ' || docText[i] === '\t')) {
        i++;
      }
      if (i < len && ((docText[i] === '-' && i + 1 < len && docText[i + 1] === '-') || docText[i] === '#')) {
        while (i < len && docText[i] !== '\n') {
          i++;
        }
      }
      currentRawStart = i;
      continue;
    }

    i++;
  }

  // Handle final statement without trailing semicolon
  if (currentStart !== -1) {
    const rawText = docText.slice(currentStart, len);
    const text = rawText.trim();
    if (text.length > 0) {
      // Find where trailing whitespace begins
      let actualEnd = len;
      while (actualEnd > currentStart && /\s/.test(docText[actualEnd - 1])) {
        actualEnd--;
      }

      let trimmed = text;
      if (trimmed.endsWith(';')) {
        trimmed = trimmed.slice(0, -1).trim();
      }

      statements.push({
        text: docText.slice(currentStart, actualEnd),
        trimmedText: trimmed,
        from: currentStart,
        to: actualEnd,
        rawFrom: currentRawStart,
        rawTo: len,
        startLine: statementStartLine,
        endLine: currentLine,
      });
    }
  }

  // If no statements found with semicolons, but doc has multiple blank-line separated blocks:
  if (statements.length <= 1 && docText.includes('\n\n')) {
    const blocks = parseBlankLineStatements(docText);
    if (blocks.length > 1) {
      return blocks;
    }
  }

  return statements;
}

/**
 * Fallback parser for semicolon-less queries separated by empty lines.
 */
function parseBlankLineStatements(docText: string): SqlStatement[] {
  const statements: SqlStatement[] = [];
  const lines = docText.split('\n');
  let currentStart = -1;
  let charOffset = 0;
  let blockStartLine = 1;
  let blockLines: string[] = [];
  let blockCharStart = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const lineNum = lineIdx + 1;
    const isBlank = line.trim().length === 0;

    if (!isBlank) {
      if (currentStart === -1) {
        currentStart = charOffset + (line.length - line.trimStart().length);
        blockCharStart = currentStart;
        blockStartLine = lineNum;
        blockLines = [line];
      } else {
        blockLines.push(line);
      }
    } else if (currentStart !== -1) {
      // End of block
      const fullBlock = blockLines.join('\n');
      const trimmed = fullBlock.trim();
      const endOffset = blockCharStart + fullBlock.length;

      statements.push({
        text: fullBlock,
        trimmedText: trimmed.endsWith(';') ? trimmed.slice(0, -1).trim() : trimmed,
        from: blockCharStart,
        to: endOffset,
        rawFrom: blockCharStart,
        rawTo: charOffset,
        startLine: blockStartLine,
        endLine: lineNum - 1,
      });

      currentStart = -1;
      blockLines = [];
    }

    charOffset += line.length + 1; // +1 for '\n'
  }

  if (currentStart !== -1 && blockLines.length > 0) {
    const fullBlock = blockLines.join('\n');
    const trimmed = fullBlock.trim();
    statements.push({
      text: fullBlock,
      trimmedText: trimmed.endsWith(';') ? trimmed.slice(0, -1).trim() : trimmed,
      from: blockCharStart,
      to: blockCharStart + fullBlock.length,
      rawFrom: blockCharStart,
      rawTo: docText.length,
      startLine: blockStartLine,
      endLine: lines.length,
    });
  }

  return statements;
}

/**
 * Given full SQL text and editor selection/cursor, determine the target SQL to execute.
 */
export function getTargetSql(
  docText: string,
  selection: { from: number; to: number }
): TargetSqlResult {
  if (!docText || !docText.trim()) {
    return { query: '', type: 'empty' };
  }

  // 1. Highlighted selection has priority
  if (selection.from !== selection.to) {
    const selected = docText.slice(
      Math.min(selection.from, selection.to),
      Math.max(selection.from, selection.to)
    );
    const trimmed = selected.trim();
    if (trimmed.length > 0) {
      return {
        query: trimmed,
        type: 'selection',
        from: Math.min(selection.from, selection.to),
        to: Math.max(selection.from, selection.to),
      };
    }
  }

  // 2. Cursor placed at statement
  const statements = parseSqlStatements(docText);
  if (statements.length === 0) {
    return { query: docText.trim(), type: 'all' };
  }

  const cursor = selection.from;

  // Find statement directly containing cursor
  for (let idx = 0; idx < statements.length; idx++) {
    const stmt = statements[idx];
    // Inside statement or on statement semicolon / trailing boundary
    if (cursor >= stmt.from && cursor <= stmt.to) {
      return {
        query: stmt.trimmedText,
        type: 'statement',
        from: stmt.from,
        to: stmt.to,
        statementIndex: idx,
      };
    }
  }

  // If cursor is on leading whitespace before statement
  for (let idx = 0; idx < statements.length; idx++) {
    const stmt = statements[idx];
    if (cursor >= stmt.rawFrom && cursor < stmt.from) {
      return {
        query: stmt.trimmedText,
        type: 'statement',
        from: stmt.from,
        to: stmt.to,
        statementIndex: idx,
      };
    }
  }

  // If cursor is past statement but before next statement
  for (let idx = 0; idx < statements.length; idx++) {
    const stmt = statements[idx];
    const nextStmt = statements[idx + 1];
    if (cursor > stmt.to && (!nextStmt || cursor < nextStmt.from)) {
      // Affinity to preceding statement
      return {
        query: stmt.trimmedText,
        type: 'statement',
        from: stmt.from,
        to: stmt.to,
        statementIndex: idx,
      };
    }
  }

  // Default to first statement or entire doc
  const fallback = statements[0];
  return {
    query: fallback ? fallback.trimmedText : docText.trim(),
    type: 'statement',
    from: fallback?.from,
    to: fallback?.to,
    statementIndex: 0,
  };
}
