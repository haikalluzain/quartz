import { describe, it } from 'node:test';
import assert from 'node:assert';
import { EditorState } from '@codemirror/state';
import { CompletionContext } from '@codemirror/autocomplete';
import { createContextAwareCompletionSource } from '../src/utils/sqlContextScanner.ts';

const mockCatalog = {
  public: {
    users: ['id', 'name', 'email'],
    orders: ['id', 'user_id', 'amount'],
  },
  config: {
    business_attr: ['id', 'attr_key', 'attr_val'],
  },
  product: {
    offering: ['id', 'sku', 'price'],
    category: ['id', 'title'],
  },
};

describe('DataGrip-Aligned SQL Context Scanner & Completion', () => {
  // Case 1: Cursor after a complete, unaliased table reference
  it('Case 1: SELECT * FROM business_attr | should NOT suggest columns and SHOULD suggest clause keywords', () => {
    const sql = 'SELECT * FROM business_attr ';
    const pos = 28;
    const fn = createContextAwareCompletionSource(mockCatalog, 'config', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    // No column suggestions
    assert.ok(!labels.includes('id'), 'Must not suggest column id');
    assert.ok(!labels.includes('attr_key'), 'Must not suggest column attr_key');
    assert.ok(!labels.includes('attr_val'), 'Must not suggest column attr_val');

    // Continuation keywords should be present
    assert.ok(labels.includes('JOIN'), 'Must suggest JOIN');
    assert.ok(labels.includes('WHERE'), 'Must suggest WHERE');
    assert.ok(labels.includes('ORDER BY'), 'Must suggest ORDER BY');
    assert.ok(labels.includes('LIMIT'), 'Must suggest LIMIT');
    assert.ok(labels.includes('AS'), 'Must suggest AS');
  });

  // Case 1 with dot: SELECT * FROM business_attr.|
  it('Case 1 (with dot): SELECT * FROM business_attr.| should suppress column suggestions', () => {
    const sql = 'SELECT * FROM business_attr.';
    const pos = 28;
    const fn = createContextAwareCompletionSource(mockCatalog, 'config', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    const labels = result ? result.options.map((o) => o.label) : [];
    assert.ok(!labels.includes('id'), 'Must not suggest column id');
    assert.ok(!labels.includes('attr_key'), 'Must not suggest column attr_key');
    assert.ok(!labels.includes('attr_val'), 'Must not suggest column attr_val');
  });

  // Case 2: Depth-agnostic multi-segment: SELECT * FROM product.offering|
  it('Depth-agnostic check: SELECT * FROM product.offering (no dot) should NOT suggest columns', () => {
    const sql = 'SELECT * FROM product.offering';
    const pos = 30;
    const fn = createContextAwareCompletionSource(mockCatalog, undefined, 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    const labels = result ? result.options.map((o) => o.label) : [];
    assert.ok(!labels.includes('id'), 'Must not suggest column id');
    assert.ok(!labels.includes('sku'), 'Must not suggest column sku');
    assert.ok(!labels.includes('price'), 'Must not suggest column price');
  });

  // Case 2 with dot: SELECT * FROM product.offering.| (resolved schema.table with trailing dot)
  it('Depth-agnostic check: SELECT * FROM product.offering.| (second dot) MUST suppress column suggestions', () => {
    const sql = 'SELECT * FROM product.offering.';
    const pos = 31;
    const fn = createContextAwareCompletionSource(mockCatalog, undefined, 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    const labels = result ? result.options.map((o) => o.label) : [];
    assert.ok(!labels.includes('id'), 'Must not suggest column id');
    assert.ok(!labels.includes('sku'), 'Must not suggest column sku');
    assert.ok(!labels.includes('price'), 'Must not suggest column price');
  });

  // Regression check: SELECT * FROM product.| (schema resolved, table not yet)
  it('Regression check: SELECT * FROM product.| should still suggest tables in that schema', () => {
    const sql = 'SELECT * FROM product.';
    const pos = 22;
    const fn = createContextAwareCompletionSource(mockCatalog, undefined, 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result must exist');
    const labels = result.options.map((o) => o.label);

    assert.ok(labels.includes('offering'), 'Must suggest table offering');
    assert.ok(labels.includes('category'), 'Must suggest table category');
    assert.ok(!labels.includes('id'), 'Must not suggest columns');
    assert.ok(!labels.includes('sku'), 'Must not suggest columns');
  });

  // Regression check: WHERE clause after resolved table
  it('Regression check: WHERE product.offering.| should suggest that table columns', () => {
    const sql = 'SELECT * FROM product.offering WHERE product.offering.';
    const pos = sql.length;
    const fn = createContextAwareCompletionSource(mockCatalog, undefined, 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result must exist in WHERE clause');
    const labels = result.options.map((o) => o.label);

    assert.ok(labels.includes('id'), 'Must suggest column id');
    assert.ok(labels.includes('sku'), 'Must suggest column sku');
    assert.ok(labels.includes('price'), 'Must suggest column price');
  });

  // Regression check: SELECT-list after resolved table
  it('Regression check: SELECT product.offering.| FROM product.offering should suggest columns', () => {
    const sql = 'SELECT product.offering. FROM product.offering';
    const pos = 24; // right after "product.offering."
    const fn = createContextAwareCompletionSource(mockCatalog, undefined, 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result must exist in SELECT list');
    const labels = result.options.map((o) => o.label);

    assert.ok(labels.includes('id'), 'Must suggest column id');
    assert.ok(labels.includes('sku'), 'Must suggest column sku');
    assert.ok(labels.includes('price'), 'Must suggest column price');
  });

  // Case 2 (original): Table not yet resolved in FROM
  it('Case 2: SELECT nam| FROM should NOT suggest table columns until FROM names a table', () => {
    const sql = 'SELECT nam FROM ';
    const pos = 10;
    const fn = createContextAwareCompletionSource(mockCatalog, 'public', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    // No table columns should be suggested
    assert.ok(!labels.includes('id'), 'Must not suggest column id');
    assert.ok(!labels.includes('name'), 'Must not suggest column name');
    assert.ok(!labels.includes('email'), 'Must not suggest column email');
    assert.ok(!labels.includes('user_id'), 'Must not suggest column user_id');
    assert.ok(!labels.includes('amount'), 'Must not suggest column amount');

    // Only SQL functions/keywords allowed
    assert.ok(labels.includes('COUNT'), 'Functions like COUNT should be present');
    assert.ok(labels.includes('DISTINCT'), 'Keywords like DISTINCT should be present');
  });

  // Case 3a: No default schema set
  it('Case 3a: SELECT * FROM | with no default schema should ONLY suggest schemas, not tables', () => {
    const sql = 'SELECT * FROM ';
    const pos = 14;
    const fn = createContextAwareCompletionSource(mockCatalog, undefined, 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    // Schemas must be suggested
    assert.ok(labels.includes('public'), 'Must suggest schema public');
    assert.ok(labels.includes('config'), 'Must suggest schema config');
    assert.ok(labels.includes('product'), 'Must suggest schema product');

    // Unqualified tables must NOT be suggested
    assert.ok(!labels.includes('users'), 'Must not suggest unqualified table users');
    assert.ok(!labels.includes('orders'), 'Must not suggest unqualified table orders');
    assert.ok(!labels.includes('business_attr'), 'Must not suggest unqualified table business_attr');
    assert.ok(!labels.includes('offering'), 'Must not suggest unqualified table offering');
  });

  // Case 3b: After schema is resolved with dot
  it('Case 3b: SELECT * FROM config.| should suggest tables in that schema', () => {
    const sql = 'SELECT * FROM config.';
    const pos = 21;
    const fn = createContextAwareCompletionSource(mockCatalog, undefined, 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    // Must suggest tables inside config
    assert.ok(labels.includes('business_attr'), 'Must suggest table business_attr');
    // Must not suggest tables from other schemas
    assert.ok(!labels.includes('users'), 'Must not suggest table users from public');
    assert.ok(!labels.includes('orders'), 'Must not suggest table orders from public');
    // Must not suggest columns
    assert.ok(!labels.includes('attr_key'), 'Must not suggest column attr_key');
  });

  // Case 4: Alias resolved to table
  it('Case 4: SELECT u.name FROM users u WHERE u.| should suggest that table columns', () => {
    const sql = 'SELECT u.name FROM users u WHERE u.';
    const pos = 35;
    const fn = createContextAwareCompletionSource(mockCatalog, 'public', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    // Must suggest columns of users
    assert.ok(labels.includes('id'), 'Must suggest column id');
    assert.ok(labels.includes('name'), 'Must suggest column name');
    assert.ok(labels.includes('email'), 'Must suggest column email');

    // Must not suggest columns from other tables
    assert.ok(!labels.includes('user_id'), 'Must not suggest column from orders');
    assert.ok(!labels.includes('amount'), 'Must not suggest column from orders');
    assert.ok(!labels.includes('attr_key'), 'Must not suggest column from business_attr');
  });

  // Case 5: Multiple tables in scope
  it('Case 5: SELECT | FROM users u JOIN orders o ON ... should merge both tables qualified by alias', () => {
    const sql = 'SELECT  FROM users u JOIN orders o ON u.id = o.user_id';
    const pos = 7;
    const fn = createContextAwareCompletionSource(mockCatalog, 'public', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    // Qualified columns for table u (users)
    assert.ok(labels.includes('u.id'), 'Must suggest u.id');
    assert.ok(labels.includes('u.name'), 'Must suggest u.name');
    assert.ok(labels.includes('u.email'), 'Must suggest u.email');

    // Qualified columns for table o (orders)
    assert.ok(labels.includes('o.id'), 'Must suggest o.id');
    assert.ok(labels.includes('o.user_id'), 'Must suggest o.user_id');
    assert.ok(labels.includes('o.amount'), 'Must suggest o.amount');

    // Alias tokens
    assert.ok(labels.includes('u'), 'Must suggest alias u');
    assert.ok(labels.includes('o'), 'Must suggest alias o');

    // Unrelated tables must NOT appear
    assert.ok(!labels.includes('attr_key'), 'Must not suggest business_attr column');
  });

  // Case 6: Table suggestion position after JOIN
  it('Case 6: FROM users JOIN | should suggest tables in active schema and schemas', () => {
    const sql = 'FROM users JOIN ';
    const pos = 16;
    const fn = createContextAwareCompletionSource(mockCatalog, 'public', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    // Tables in active schema (public)
    assert.ok(labels.includes('orders'), 'Must suggest table orders');
    assert.ok(labels.includes('users'), 'Must suggest table users');

    // Schemas available for qualification
    assert.ok(labels.includes('public'), 'Must suggest schema public');
    assert.ok(labels.includes('config'), 'Must suggest schema config');

    // Columns must NOT be suggested
    assert.ok(!labels.includes('id'), 'Must not suggest column id');
    assert.ok(!labels.includes('name'), 'Must not suggest column name');
  });

  it('Case 6b: FROM users JOIN | without default schema should only suggest schemas', () => {
    const sql = 'FROM users JOIN ';
    const pos = 16;
    const fn = createContextAwareCompletionSource(mockCatalog, undefined, 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    assert.ok(labels.includes('public'), 'Must suggest schema public');
    assert.ok(labels.includes('config'), 'Must suggest schema config');
    assert.ok(!labels.includes('orders'), 'Must not suggest unqualified table orders');
  });

  // Quoted identifiers & Table View console queries
  it('Case 7: SELECT * FROM "offering" ORDER BY cr should suggest offering columns for quoted table name', () => {
    const sql = 'SELECT * FROM "offering" ORDER BY cr';
    const pos = sql.length;
    const fn = createContextAwareCompletionSource(mockCatalog, 'product', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    assert.ok(labels.includes('id'), 'Must suggest column id');
    assert.ok(labels.includes('sku'), 'Must suggest column sku');
    assert.ok(labels.includes('price'), 'Must suggest column price');
    assert.ok(!labels.includes('email'), 'Must not suggest column from users');
  });

  it('Case 7b: SELECT * FROM "offering" ORDER BY cr; with cursor before semicolon', () => {
    const sql = 'SELECT * FROM "offering" ORDER BY cr;';
    const pos = sql.length - 1; // right at 'r', before ';'
    const fn = createContextAwareCompletionSource(mockCatalog, 'product', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist before semicolon');
    const labels = result.options.map((o) => o.label);

    assert.ok(labels.includes('id'), 'Must suggest column id');
    assert.ok(labels.includes('sku'), 'Must suggest column sku');
    assert.ok(labels.includes('price'), 'Must suggest column price');
  });

  it('Case 7c: SELECT * FROM `offering` WHERE p should suggest offering columns for backtick quoted table', () => {
    const sql = 'SELECT * FROM `offering` WHERE p';
    const pos = sql.length;
    const fn = createContextAwareCompletionSource(mockCatalog, 'product', 'mydb');
    const state = EditorState.create({ doc: sql });
    const ctx = new CompletionContext(state, pos, true);
    const result = fn(ctx);

    assert.ok(result, 'Completion result should exist');
    const labels = result.options.map((o) => o.label);

    assert.ok(labels.includes('price'), 'Must suggest column price');
    assert.ok(labels.includes('sku'), 'Must suggest column sku');
  });
});
