import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  getTypeGroupOptions,
  parseDataType,
  buildFormattedDataType,
  isSameDataType,
} from '../src/utils/columnTypeConfig.ts';

describe('Column Type Config & Normalizer', () => {
  test('Returns appropriate type groups for PostgreSQL and MySQL', () => {
    const pgGroups = getTypeGroupOptions(false);
    const myGroups = getTypeGroupOptions(true);

    assert.ok(pgGroups.length > 0);
    assert.ok(myGroups.length > 0);

    // Postgres should feature timestamptz and jsonb
    const pgDateGroup = pgGroups.find((g) => g.group === 'Date & Time');
    assert.ok(pgDateGroup?.options.some((o) => o.label.includes('TIMESTAMPTZ')));

    const pgBinGroup = pgGroups.find((g) => g.group.includes('JSON'));
    assert.ok(pgBinGroup?.options.some((o) => o.value === 'jsonb'));

    // MySQL should feature datetime and longtext
    const myTextGroup = myGroups.find((g) => g.group === 'Text & Strings');
    assert.ok(myTextGroup?.options.some((o) => o.value === 'longtext'));
  });

  test('Parses existing PostgreSQL data types correctly', () => {
    // Timestamp with time zone
    const tsTz = parseDataType('timestamp with time zone', false);
    assert.equal(tsTz.baseType, 'timestamp');
    assert.equal(tsTz.withTimezone, true);

    const tsTzPrec = parseDataType('timestamp(3) with time zone', false);
    assert.equal(tsTzPrec.baseType, 'timestamp');
    assert.equal(tsTzPrec.withTimezone, true);
    assert.equal(tsTzPrec.precision, 3);

    // Timestamp without time zone
    const tsNoTz = parseDataType('timestamp without time zone', false);
    assert.equal(tsNoTz.baseType, 'datetime');
    assert.equal(tsNoTz.withTimezone, false);

    // Varchar with length
    const vc = parseDataType('character varying(150)', false);
    assert.equal(vc.baseType, 'varchar');
    assert.equal(vc.length, 150);

    // Numeric with precision and scale
    const num = parseDataType('numeric(10, 4)', false);
    assert.equal(num.baseType, 'decimal');
    assert.equal(num.precision, 10);
    assert.equal(num.scale, 4);

    // Custom PostGIS type
    const custom = parseDataType('geometry(Point, 4326)', false);
    assert.equal(custom.baseType, 'custom');
    assert.equal(custom.customType, 'geometry(Point, 4326)');
  });

  test('Parses existing MySQL data types correctly', () => {
    // Datetime with precision
    const dt = parseDataType('datetime(6)', true);
    assert.equal(dt.baseType, 'datetime');
    assert.equal(dt.precision, 6);

    // Unsigned integer
    const intUnsigned = parseDataType('int unsigned', true);
    assert.equal(intUnsigned.baseType, 'integer');
    assert.equal(intUnsigned.isUnsigned, true);

    // Decimal
    const dec = parseDataType('decimal(8,2)', true);
    assert.equal(dec.baseType, 'decimal');
    assert.equal(dec.precision, 8);
    assert.equal(dec.scale, 2);

    // MySQL timestamp with ON UPDATE from information_schema extra
    const tsOnUpdate = parseDataType('timestamp', true, 'DEFAULT_GENERATED on update CURRENT_TIMESTAMP');
    assert.equal(tsOnUpdate.baseType, 'timestamp');
    assert.equal(tsOnUpdate.onUpdateCurrentTimestamp, true);

    const tsOnUpdate57 = parseDataType('timestamp', true, 'on update CURRENT_TIMESTAMP');
    assert.equal(tsOnUpdate57.baseType, 'timestamp');
    assert.equal(tsOnUpdate57.onUpdateCurrentTimestamp, true);

    const tsWithoutOnUpdate = parseDataType('timestamp', true, 'DEFAULT_GENERATED');
    assert.equal(tsWithoutOnUpdate.baseType, 'timestamp');
    assert.equal(tsWithoutOnUpdate.onUpdateCurrentTimestamp, false);

    // MySQL datetime with precision and ON UPDATE
    const dtOnUpdate = parseDataType('datetime(6)', true, 'on update CURRENT_TIMESTAMP(6)');
    assert.equal(dtOnUpdate.baseType, 'datetime');
    assert.equal(dtOnUpdate.precision, 6);
    assert.equal(dtOnUpdate.onUpdateCurrentTimestamp, true);

    // MySQL inline data type containing on update
    const inlineOnUpdate = parseDataType('timestamp on update CURRENT_TIMESTAMP', true);
    assert.equal(inlineOnUpdate.baseType, 'timestamp');
    assert.equal(inlineOnUpdate.onUpdateCurrentTimestamp, true);
  });

  test('Builds formatted data type from TypeConfig', () => {
    // PostgreSQL timestamp with time zone and precision
    const pgTs = buildFormattedDataType(
      { baseType: 'timestamp', withTimezone: true, precision: 3 },
      false
    );
    assert.equal(pgTs.dataType, 'timestamp(3) with time zone');

    // PostgreSQL timestamp without time zone
    const pgNoTz = buildFormattedDataType(
      { baseType: 'datetime', precision: 0 },
      false
    );
    assert.equal(pgNoTz.dataType, 'timestamp(0) without time zone');

    // MySQL timestamp with ON UPDATE
    const myTs = buildFormattedDataType(
      { baseType: 'timestamp', precision: 6, onUpdateCurrentTimestamp: true },
      true
    );
    assert.equal(myTs.dataType, 'timestamp(6)');
    assert.equal(myTs.onUpdateClause, 'ON UPDATE CURRENT_TIMESTAMP');

    // Varchar with custom length
    const vc = buildFormattedDataType({ baseType: 'varchar', length: 120 }, false);
    assert.equal(vc.dataType, 'varchar(120)');

    // PostgreSQL varchar with no length (unlimited)
    const vcUnlimited = buildFormattedDataType({ baseType: 'varchar' }, false);
    assert.equal(vcUnlimited.dataType, 'varchar');

    // Decimal with precision & scale
    const dec = buildFormattedDataType({ baseType: 'decimal', precision: 16, scale: 4 }, false);
    assert.equal(dec.dataType, 'numeric(16, 4)');

    // MySQL unsigned int
    const uint = buildFormattedDataType({ baseType: 'integer', isUnsigned: true }, true);
    assert.equal(uint.dataType, 'int unsigned');
  });

  test('Normalizes and semantically compares data types with isSameDataType', () => {
    // PostgreSQL character varying vs varchar
    assert.equal(isSameDataType('character varying', 'varchar', false), true);
    assert.equal(isSameDataType('character varying(255)', 'varchar(255)', false), true);
    assert.equal(isSameDataType('character varying(50)', 'varchar(50)', false), true);
    assert.equal(isSameDataType('character varying(50)', 'varchar(100)', false), false);
    assert.equal(isSameDataType('character varying', 'varchar(255)', false), false);

    // PostgreSQL int aliases
    assert.equal(isSameDataType('int', 'integer', false), true);
    assert.equal(isSameDataType('int4', 'integer', false), true);
    assert.equal(isSameDataType('int8', 'bigint', false), true);
    assert.equal(isSameDataType('int2', 'smallint', false), true);

    // PostgreSQL boolean
    assert.equal(isSameDataType('bool', 'boolean', false), true);

    // PostgreSQL timestamp and timestamptz
    assert.equal(isSameDataType('timestamptz', 'timestamp with time zone', false), true);
    assert.equal(isSameDataType('timestamp', 'timestamp without time zone', false), true);

    // PostgreSQL numeric vs decimal
    assert.equal(isSameDataType('decimal(10,2)', 'numeric(10,2)', false), true);

    // MySQL aliases
    assert.equal(isSameDataType('varchar', 'varchar(255)', true), true);
    assert.equal(isSameDataType('varchar(100)', 'varchar(100)', true), true);
    assert.equal(isSameDataType('int(11)', 'int', true), true);
    assert.equal(isSameDataType('boolean', 'tinyint(1)', true), true);
  });
});
