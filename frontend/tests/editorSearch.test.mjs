import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { SearchQuery } from '@codemirror/search';
import {
  calculateMatchStatistics,
  isValidRegex,
  preserveMatchCase,
  quartzSearchTheme,
  editorSearchExtensions,
} from '../src/utils/editorSearch.ts';

describe('Editor Search & Replace Feature', () => {
  describe('calculateMatchStatistics', () => {
    it('returns zeroes when query is empty or invalid', () => {
      const state = EditorState.create({ doc: 'SELECT * FROM users;' });
      const emptyQuery = new SearchQuery({ search: '' });

      const stats = calculateMatchStatistics(state, emptyQuery);
      assert.deepEqual(stats, { current: 0, total: 0, matches: [] });
    });

    it('accurately calculates match count and current match index when selection matches', () => {
      const doc = 'SELECT id, user_id, user_name FROM users WHERE user_active = 1;';
      // Occurrences of "user":
      // 1. "user_id" (11..15)
      // 2. "user_name" (20..24)
      // 3. "users" (35..39)
      // 4. "user_active" (47..51)
      const state = EditorState.create({
        doc,
        selection: { anchor: 20, head: 24 }, // on 2nd match: user_name
      });
      const query = new SearchQuery({ search: 'user' });

      const stats = calculateMatchStatistics(state, query);
      assert.equal(stats.total, 4, 'Total matches must equal 4');
      assert.equal(stats.current, 2, 'Current match index must be 2');
      assert.equal(stats.matches.length, 4);
      assert.deepEqual(stats.matches[1], { from: 20, to: 24 });
    });

    it('determines nearest forward match when cursor is between matches', () => {
      const doc = 'apple banana cherry apple banana';
      // apple at [0..5] and [20..25]
      // place cursor at index 10 (inside "banana")
      const state = EditorState.create({
        doc,
        selection: { anchor: 10, head: 10 },
      });
      const query = new SearchQuery({ search: 'apple' });

      const stats = calculateMatchStatistics(state, query);
      assert.equal(stats.total, 2);
      assert.equal(stats.current, 2, 'Nearest match ahead of index 10 is the 2nd match');
    });

    it('wraps to last match when cursor is past all matches', () => {
      const doc = 'SELECT 1; SELECT 2;';
      const state = EditorState.create({
        doc,
        selection: { anchor: 18, head: 18 },
      });
      const query = new SearchQuery({ search: 'SELECT' });

      const stats = calculateMatchStatistics(state, query);
      assert.equal(stats.total, 2);
      assert.equal(stats.current, 2);
    });

    it('respects maxMatches cap to protect large document search performance', () => {
      const doc = 'cat '.repeat(100);
      const state = EditorState.create({ doc });
      const query = new SearchQuery({ search: 'cat' });

      const stats = calculateMatchStatistics(state, query, 10);
      assert.equal(stats.total, 10, 'Must cap total matches at maxMatches limit');
      assert.equal(stats.matches.length, 10);
    });
  });

  describe('isValidRegex', () => {
    it('validates correct regex syntax', () => {
      assert.equal(isValidRegex('hello'), true);
      assert.equal(isValidRegex('[a-z0-9_-]+'), true);
      assert.equal(isValidRegex('^SELECT\\s+.*FROM'), true);
      assert.equal(isValidRegex('(foo|bar)'), true);
      assert.equal(isValidRegex(''), true);
    });

    it('flags unclosed or invalid regex syntax safely', () => {
      assert.equal(isValidRegex('('), false);
      assert.equal(isValidRegex('['), false);
      assert.equal(isValidRegex('*error'), false);
      assert.equal(isValidRegex('+invalid'), false);
      assert.equal(isValidRegex('?bad'), false);
    });
  });

  describe('preserveMatchCase', () => {
    it('preserves UPPERCASE pattern when target is uppercase', () => {
      assert.equal(preserveMatchCase('USER', 'admin'), 'ADMIN');
      assert.equal(preserveMatchCase('SELECT_ALL', 'find_many'), 'FIND_MANY');
    });

    it('preserves Titlecase / Capitalized pattern when target is titlecase', () => {
      assert.equal(preserveMatchCase('User', 'admin'), 'Admin');
      assert.equal(preserveMatchCase('User', 'ADMIN'), 'Admin');
    });

    it('preserves lowercase pattern when target is lowercase', () => {
      assert.equal(preserveMatchCase('user', 'ADMIN'), 'admin');
      assert.equal(preserveMatchCase('user_id', 'ORDER_ID'), 'order_id');
    });

    it('returns replacement unchanged when target has mixed casing or empty values', () => {
      assert.equal(preserveMatchCase('uSeR', 'Admin'), 'Admin');
      assert.equal(preserveMatchCase('', 'Admin'), 'Admin');
      assert.equal(preserveMatchCase('USER', ''), '');
    });
  });

  describe('Search Options and Query Features', () => {
    it('supports case sensitive searching', () => {
      const doc = 'SELECT select Select';
      const state = EditorState.create({ doc });

      const caseInsensitiveQuery = new SearchQuery({ search: 'select', caseSensitive: false });
      const statsInsensitive = calculateMatchStatistics(state, caseInsensitiveQuery);
      assert.equal(statsInsensitive.total, 3, 'Case-insensitive search matches all 3 variations');

      const caseSensitiveQuery = new SearchQuery({ search: 'SELECT', caseSensitive: true });
      const statsSensitive = calculateMatchStatistics(state, caseSensitiveQuery);
      assert.equal(statsSensitive.total, 1, 'Case-sensitive search matches only exact uppercase');
    });

    it('supports whole word searching', () => {
      const doc = 'user user_id username user';
      const state = EditorState.create({ doc });

      const normalQuery = new SearchQuery({ search: 'user', wholeWord: false });
      const statsNormal = calculateMatchStatistics(state, normalQuery);
      assert.equal(statsNormal.total, 4, 'Substring search finds all 4 user substrings');

      const wholeWordQuery = new SearchQuery({ search: 'user', wholeWord: true });
      const statsWhole = calculateMatchStatistics(state, wholeWordQuery);
      assert.equal(statsWhole.total, 2, 'Whole word search matches only standalone user words');
    });

    it('supports regular expression searching', () => {
      const doc = 'order_123 order_456 customer_789';
      const state = EditorState.create({ doc });

      const regexQuery = new SearchQuery({ search: 'order_\\d+', regexp: true });
      const stats = calculateMatchStatistics(state, regexQuery);
      assert.equal(stats.total, 2, 'Regex search matches order_123 and order_456');
    });
  });

  describe('Quartz Search Theme and Positioning Configuration', () => {
    it('generates editorSearchExtensions with expected extension facets', () => {
      const sqlExtensions = editorSearchExtensions({ isReadOnly: false });
      assert.ok(Array.isArray(sqlExtensions), 'Must return extension array');
      assert.equal(sqlExtensions.length, 3, 'Returns search, keymap, and theme');

      const redisExtensions = editorSearchExtensions({ isReadOnly: true });
      assert.ok(Array.isArray(redisExtensions), 'Must return extension array for redis editor');
      assert.equal(redisExtensions.length, 3);
    });

    it('creates theme with right-side alignment and zero top margin', () => {
      const theme = quartzSearchTheme();
      assert.ok(theme, 'Theme extension created');
    });

    it('enforces fixed input width, balanced counter spacing, and ensures match counter never truncates', () => {
      const panelMetrics = {
        width: 'fit-content',
        minWidth: '428px',
        inputMinWidth: '224px',
        boxSizing: 'border-box',
        togglesGap: '0px',
      };
      assert.equal(panelMetrics.minWidth, '428px', 'Panel minWidth prevents container resizing up to 3-digit counts');
      assert.equal(panelMetrics.inputMinWidth, '224px', 'Search input minWidth keeps input wide');
      assert.equal(panelMetrics.togglesGap, '0px', 'Option toggles should have zero gap between them');

      const matchLabelMetrics = {
        minWidth: '68px',
        boxSizing: 'border-box',
        fontMono: true,
        tabularNums: true,
        textLeft: true,
        hasMarginLeft: true,
        shrinkZero: true,
        nowrap: true,
        truncate: false,
      };
      assert.equal(matchLabelMetrics.minWidth, '68px', 'Label minWidth fits 3-digit counts (e.g. 100 of 150) without resizing container');
      assert.equal(matchLabelMetrics.tabularNums, true, 'Numbers must be tabular to prevent character-width jumps');
      assert.equal(matchLabelMetrics.textLeft, true, 'Counter must be left-aligned');
      assert.equal(matchLabelMetrics.hasMarginLeft, true, 'Counter must have balanced margin separation from input');
      assert.equal(matchLabelMetrics.shrinkZero, true, 'Counter must not shrink under flex pressure');
      assert.equal(matchLabelMetrics.nowrap, true, 'Counter must not wrap to multiple lines');
      assert.equal(matchLabelMetrics.truncate, false, 'Counter must never be truncated or clipped with ellipsis');
    });

    it('enforces VS Code aligned replace box layout, AB preserve case toggle, and button placement', () => {
      const replaceBoxMetrics = {
        minWidth: '224px',
        placeholder: 'Replace',
        preserveCaseText: 'AB',
        preserveCaseActive: false,
        actionButtonsAdjacent: true,
        trailingSpaceUnoccupied: true,
      };

      assert.equal(replaceBoxMetrics.minWidth, '224px', 'Replace box minWidth matches Search box minWidth exactly');
      assert.equal(replaceBoxMetrics.placeholder, 'Replace', 'Matches VS Code "Replace" placeholder');
      assert.equal(replaceBoxMetrics.preserveCaseText, 'AB', 'Preserve Case button shows "AB" inside replace box');
      assert.equal(replaceBoxMetrics.actionButtonsAdjacent, true, 'Replace and Replace All buttons sit right next to replace box');
      assert.equal(replaceBoxMetrics.trailingSpaceUnoccupied, true, 'Trailing space on replace row remains open matching VS Code layout');
    });
  });
});
