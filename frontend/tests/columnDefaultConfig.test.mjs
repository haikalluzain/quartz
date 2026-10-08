import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  getDefaultOptionsForType,
  parseDefaultValue,
  buildDefaultValueString,
  getDefaultTimestampNow,
} from '../src/utils/columnDefaultConfig.ts';

describe('Column Default Value Config & Normalizer', () => {
  test('Returns strict options for timestamp and datetime types', () => {
    const tsOptions = getDefaultOptionsForType('timestamp', false);
    const dtOptions = getDefaultOptionsForType('datetime', true);

    assert.ok(tsOptions.some((o) => o.mode === 'none'));
    assert.ok(tsOptions.some((o) => o.mode === 'current_timestamp'));
    assert.ok(tsOptions.some((o) => o.mode === 'now'));
    assert.ok(tsOptions.some((o) => o.mode === 'specific_datetime'));
    assert.ok(tsOptions.some((o) => o.mode === 'custom_expression'));

    // Check MySQL specific labels
    const mysqlNow = dtOptions.find((o) => o.mode === 'now');
    assert.equal(mysqlNow?.label, 'NOW()');
  });

  test('Returns strict options for boolean type (no arbitrary text)', () => {
    const pgBool = getDefaultOptionsForType('boolean', false);
    const myBool = getDefaultOptionsForType('boolean', true);

    assert.ok(pgBool.some((o) => o.mode === 'boolean_true'));
    assert.ok(pgBool.some((o) => o.mode === 'boolean_false'));
    assert.ok(myBool.some((o) => o.mode === 'boolean_true' && o.label.includes('1')));
  });

  test('Returns strict options for numeric and integer types', () => {
    const intOptions = getDefaultOptionsForType('integer', false);
    assert.ok(intOptions.some((o) => o.mode === 'zero'));
    assert.ok(intOptions.some((o) => o.mode === 'specific_number'));

    const decOptions = getDefaultOptionsForType('decimal', false);
    assert.ok(decOptions.some((o) => o.mode === 'zero'));
    assert.ok(decOptions.some((o) => o.mode === 'specific_number'));
  });

  test('Parses timestamp default values correctly', () => {
    // Empty or NULL
    assert.equal(parseDefaultValue('', 'timestamp', false).mode, 'none');
    assert.equal(parseDefaultValue(null, 'timestamp', false).mode, 'none');
    assert.equal(parseDefaultValue('NULL', 'timestamp', false).mode, 'none');

    // CURRENT_TIMESTAMP
    assert.equal(parseDefaultValue('CURRENT_TIMESTAMP', 'timestamp', false).mode, 'current_timestamp');
    assert.equal(parseDefaultValue('current_timestamp', 'timestamp', false).mode, 'current_timestamp');

    // now()
    assert.equal(parseDefaultValue('now()', 'timestamp', false).mode, 'now');
    assert.equal(parseDefaultValue('NOW()', 'timestamp', true).mode, 'now');

    // Specific timestamp literal
    const parsedTs = parseDefaultValue("'2026-09-17 12:30:00'", 'timestamp', false);
    assert.equal(parsedTs.mode, 'specific_datetime');
    assert.equal(parsedTs.customValue, '2026-09-17 12:30:00');

    // Postgres cast literal
    const parsedPgTs = parseDefaultValue("'2026-09-17 12:30:00'::timestamp without time zone", 'timestamp', false);
    assert.equal(parsedPgTs.mode, 'specific_datetime');
    assert.equal(parsedPgTs.customValue, '2026-09-17 12:30:00');

    // Complex custom expression
    const parsedExpr = parseDefaultValue("CURRENT_TIMESTAMP + INTERVAL '1 day'", 'timestamp', false);
    assert.equal(parsedExpr.mode, 'custom_expression');
    assert.equal(parsedExpr.customValue, "CURRENT_TIMESTAMP + INTERVAL '1 day'");
  });

  test('Parses boolean and integer defaults correctly', () => {
    assert.equal(parseDefaultValue('true', 'boolean', false).mode, 'boolean_true');
    assert.equal(parseDefaultValue('false', 'boolean', false).mode, 'boolean_false');
    assert.equal(parseDefaultValue('1', 'boolean', true).mode, 'boolean_true');
    assert.equal(parseDefaultValue('0', 'boolean', true).mode, 'boolean_false');

    assert.equal(parseDefaultValue('0', 'integer', false).mode, 'zero');
    assert.equal(parseDefaultValue('42', 'integer', false).mode, 'specific_number');
    assert.equal(parseDefaultValue('-15', 'integer', false).mode, 'specific_number');
  });

  test('Parses string literals and empty strings correctly', () => {
    assert.equal(parseDefaultValue("''", 'varchar', false).mode, 'empty_string');
    assert.equal(parseDefaultValue("''::text", 'varchar', false).mode, 'empty_string');

    const parsedLit = parseDefaultValue("'active'", 'varchar', false);
    assert.equal(parsedLit.mode, 'string_literal');
    assert.equal(parsedLit.customValue, 'active');

    const parsedPgLit = parseDefaultValue("'in_progress'::character varying", 'varchar', false);
    assert.equal(parsedPgLit.mode, 'string_literal');
    assert.equal(parsedPgLit.customValue, 'in_progress');
  });

  test('Builds formatted SQL default values correctly', () => {
    assert.equal(buildDefaultValueString('none', '', 'timestamp', false), '');
    assert.equal(buildDefaultValueString('current_timestamp', '', 'timestamp', false), 'CURRENT_TIMESTAMP');
    assert.equal(buildDefaultValueString('now', '', 'timestamp', false), 'now()');
    assert.equal(buildDefaultValueString('now', '', 'timestamp', true), 'NOW()');

    // Specific datetime
    assert.equal(
      buildDefaultValueString('specific_datetime', '2026-09-17T12:30:00', 'timestamp', false),
      "'2026-09-17 12:30:00'"
    );

    // Booleans
    assert.equal(buildDefaultValueString('boolean_true', '', 'boolean', false), 'TRUE');
    assert.equal(buildDefaultValueString('boolean_true', '', 'boolean', true), '1');
    assert.equal(buildDefaultValueString('boolean_false', '', 'boolean', false), 'FALSE');
    assert.equal(buildDefaultValueString('boolean_false', '', 'boolean', true), '0');

    // String literals safely quoted
    assert.equal(buildDefaultValueString('empty_string', '', 'varchar', false), "''");
    assert.equal(buildDefaultValueString('string_literal', 'active', 'varchar', false), "'active'");
    assert.equal(buildDefaultValueString('string_literal', "O'Reilly", 'varchar', false), "'O''Reilly'");

    // UUID
    assert.equal(buildDefaultValueString('uuid_generate', '', 'uuid', false), 'gen_random_uuid()');
    assert.equal(buildDefaultValueString('uuid_generate', '', 'uuid', true), '(UUID())');
  });
});
