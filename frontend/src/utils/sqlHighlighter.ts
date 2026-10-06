import React from 'react';
import { PostgreSQL, MySQL } from '@codemirror/lang-sql';
import { HighlightStyle } from '@codemirror/language';
import { tags, highlightTree } from '@lezer/highlight';

export interface SqlSegment {
  text: string;
  className: string;
}

/**
 * Quartz Theme Specification for SQL syntax highlighting
 * Matches the colors used across Quartz:
 * - Keywords (ALTER, TABLE, COLUMN, SET, DEFAULT, etc.): #4FA39C (teal, bold)
 * - Types (varchar, timestamp, int, etc.): #7E9F85 (sage green)
 * - Functions (now, count, sum, etc.): #7E9F85 (sage green)
 * - String literals ('hello', '2026-09-17'): #E6B450 (amber)
 * - Quoted Identifiers ("col", `col`): #C4A470 (ochre / warm gold)
 * - Numbers (10, 42): #D4956A (warm orange)
 * - Booleans / NULL: #C97A72 (brick red, bold)
 * - Comments: #78756D (muted gray, italic)
 * - Operators / Punctuation: #9B9A93 (subtle gray)
 * - Identifiers (unquoted names): #FAF9F5 (crisp off-white)
 */
export const sqlHighlightStyle = HighlightStyle.define([
  // Keywords
  { tag: tags.keyword, class: 'text-[#4FA39C] font-semibold' },
  { tag: tags.definitionKeyword, class: 'text-[#4FA39C] font-semibold' },
  { tag: tags.modifier, class: 'text-[#4FA39C] font-semibold' },
  { tag: tags.standard(tags.tagName), class: 'text-[#4FA39C]' },
  { tag: tags.special(tags.keyword), class: 'text-[#4FA39C] font-semibold' },

  // Data Types
  { tag: tags.typeName, class: 'text-[#7E9F85]' },

  // Built-in functions & aggregates
  { tag: tags.function(tags.variableName), class: 'text-[#7E9F85]' },
  { tag: tags.standard(tags.variableName), class: 'text-[#7E9F85]' },

  // String Literals
  { tag: tags.string, class: 'text-[#E6B450]' },

  // Quoted Identifiers ("name", `name`)
  { tag: tags.special(tags.string), class: 'text-[#C4A470]' },

  // Numbers & Numerics
  { tag: tags.number, class: 'text-[#D4956A]' },
  { tag: tags.integer, class: 'text-[#D4956A]' },
  { tag: tags.float, class: 'text-[#D4956A]' },

  // Booleans & Null
  { tag: tags.bool, class: 'text-[#C97A72] font-semibold' },
  { tag: tags.null, class: 'text-[#C97A72] font-semibold' },

  // Comments
  { tag: tags.comment, class: 'text-[#78756D] italic' },
  { tag: tags.lineComment, class: 'text-[#78756D] italic' },
  { tag: tags.blockComment, class: 'text-[#78756D] italic' },

  // Operators & Punctuation
  { tag: tags.operator, class: 'text-[#9B9A93]' },
  { tag: tags.punctuation, class: 'text-[#9B9A93]' },
  { tag: tags.bracket, class: 'text-[#9B9A93]' },
  { tag: tags.paren, class: 'text-[#9B9A93]' },

  // Unquoted Identifiers
  { tag: tags.variableName, class: 'text-[#FAF9F5]' },
  { tag: tags.propertyName, class: 'text-[#FAF9F5]' },
  { tag: tags.name, class: 'text-[#FAF9F5]' },
]);

/**
 * Tokenizes and highlights SQL code using Lezer SQL AST parser and Quartz theme classes.
 */
export function highlightSql(sql: string, isMySQL?: boolean): SqlSegment[] {
  if (!sql) return [];

  const useMySQL = isMySQL ?? (sql.includes('`') || /mariadb|mysql/i.test(sql));
  const dialect = useMySQL ? MySQL : PostgreSQL;

  const segments: SqlSegment[] = [];
  let lastPos = 0;

  try {
    const tree = dialect.language.parser.parse(sql);

    highlightTree(tree, sqlHighlightStyle, (from, to, classes) => {
      if (from > lastPos) {
        segments.push({
          text: sql.slice(lastPos, from),
          className: 'text-[#9B9A93]',
        });
      }

      let cls = classes;
      const tokenText = sql.slice(from, to);

      // Check if an unquoted identifier is immediately followed by '(', indicating a function call (e.g. now())
      if (
        (cls.includes('text-[#FAF9F5]') || !cls) &&
        sql.slice(to).trimStart().startsWith('(')
      ) {
        cls = 'text-[#7E9F85]';
      }

      segments.push({
        text: tokenText,
        className: cls || 'text-[#FAF9F5]',
      });
      lastPos = to;
    });

    if (lastPos < sql.length) {
      segments.push({
        text: sql.slice(lastPos),
        className: 'text-[#9B9A93]',
      });
    }
  } catch {
    return [{ text: sql, className: 'text-[#FAF9F5]' }];
  }

  return segments;
}

/**
 * Parses SQL string into styled React elements for compact single-line and preview displays.
 */
export function renderHighlightedSql(
  sqlText: string,
  maxLen = 300,
  isMySQL?: boolean
): React.ReactNode[] {
  if (!sqlText) return [];
  const text = sqlText.replace(/\s+/g, ' ').trim();
  const truncated = text.length > maxLen ? text.slice(0, maxLen) + '…' : text;
  const segments = highlightSql(truncated, isMySQL);

  return segments.map((seg, idx) =>
    React.createElement('span', { key: idx, className: seg.className }, seg.text)
  );
}
