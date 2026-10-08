import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { highlightSql } from '../src/utils/sqlHighlighter.ts';

describe('Dialect-Aware SQL Syntax Highlighter', () => {
  test('Faithfully reconstructs original SQL text from segments', () => {
    const query = 'ALTER TABLE "configuration"."business_attr" ALTER COLUMN "sys_creation_date" SET DEFAULT now();';
    const segments = highlightSql(query, false);

    const reconstructed = segments.map((s) => s.text).join('');
    assert.equal(reconstructed, query);
  });

  test('Highlights PostgreSQL DDL keywords, quoted identifiers, and functions', () => {
    const query = 'ALTER TABLE "configuration"."business_attr" ALTER COLUMN "sys_creation_date" SET DEFAULT now();';
    const segments = highlightSql(query, false);

    const alterTokens = segments.filter((s) => s.text === 'ALTER');
    assert.ok(alterTokens.length >= 2);
    alterTokens.forEach((t) => assert.ok(t.className.includes('text-[#4FA39C]')));

    const tableToken = segments.find((s) => s.text === 'TABLE');
    assert.ok(tableToken?.className.includes('text-[#4FA39C]'));

    const schemaToken = segments.find((s) => s.text === '"configuration"');
    assert.ok(schemaToken?.className.includes('text-[#C4A470]'));

    const tblToken = segments.find((s) => s.text === '"business_attr"');
    assert.ok(tblToken?.className.includes('text-[#C4A470]'));

    const colToken = segments.find((s) => s.text === '"sys_creation_date"');
    assert.ok(colToken?.className.includes('text-[#C4A470]'));

    const nowToken = segments.find((s) => s.text === 'now');
    assert.ok(nowToken?.className.includes('text-[#7E9F85]'));
  });

  test('Highlights MySQL DDL backticks, types, nulls, and auto-update keywords', () => {
    const query = 'ALTER TABLE `hiredata_backend`.`accounts` MODIFY COLUMN `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;';
    const segments = highlightSql(query, true);

    const reconstructed = segments.map((s) => s.text).join('');
    assert.equal(reconstructed, query);

    const schemaToken = segments.find((s) => s.text === '`hiredata_backend`');
    assert.ok(schemaToken?.className.includes('text-[#C4A470]'));

    const tableToken = segments.find((s) => s.text === '`accounts`');
    assert.ok(tableToken?.className.includes('text-[#C4A470]'));

    const colToken = segments.find((s) => s.text === '`updated_at`');
    assert.ok(colToken?.className.includes('text-[#C4A470]'));

    const typeToken = segments.find((s) => s.text === 'timestamp');
    assert.ok(typeToken?.className.includes('text-[#7E9F85]'));

    const nullToken = segments.find((s) => s.text === 'NULL');
    assert.ok(nullToken?.className.includes('text-[#C97A72]'));

    const onUpdateTokens = segments.filter((s) => s.text === 'CURRENT_TIMESTAMP');
    assert.ok(onUpdateTokens.length >= 1);
    onUpdateTokens.forEach((t) => assert.ok(t.className.includes('text-[#4FA39C]')));
  });

  test('Highlights string literals with gold/amber color', () => {
    const query = "ALTER TABLE `users` ADD COLUMN `status` varchar(50) NOT NULL DEFAULT 'pending';";
    const segments = highlightSql(query, true);

    const strToken = segments.find((s) => s.text === "'pending'");
    assert.ok(strToken?.className.includes('text-[#E6B450]'));

    const typeToken = segments.find((s) => s.text === 'varchar');
    assert.ok(typeToken?.className.includes('text-[#7E9F85]'));

    const numToken = segments.find((s) => s.text === '50');
    assert.ok(numToken?.className.includes('text-[#D4956A]'));
  });

  test('Gracefully handles empty or blank strings', () => {
    assert.deepEqual(highlightSql(''), []);
    assert.deepEqual(highlightSql(null), []);
    assert.deepEqual(highlightSql(undefined), []);
  });
});
