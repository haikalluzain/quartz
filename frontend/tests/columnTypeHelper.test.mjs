import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyColumnEditor,
  extractCheckConstraintValues,
  isAutoIncrementColumn,
} from '../src/utils/columnTypeHelper.ts'

describe('Column Type Helper & Classifier', () => {
  test('Classifies boolean columns correctly', () => {
    assert.equal(
      classifyColumnEditor({ name: 'is_active', dataType: 'bool' }).kind,
      'boolean',
    )
    assert.equal(
      classifyColumnEditor({ name: 'is_verified', dataType: 'boolean' }).kind,
      'boolean',
    )
    assert.equal(
      classifyColumnEditor({ name: 'flag', dataType: 'tinyint(1)' }).kind,
      'boolean',
    )
    assert.equal(
      classifyColumnEditor(
        { name: 'val', dataType: 'unknown' },
        null,
        true,
      ).kind,
      'boolean',
    )
    // Ensure boolean sample value does not falsely classify date, timestamp or text
    assert.equal(
      classifyColumnEditor(
        { name: 'created_at', dataType: 'timestamp' },
        null,
        false,
      ).kind,
      'datetime',
    )
    assert.equal(
      classifyColumnEditor(
        { name: 'created_at', dataType: 'timestamp' },
        null,
        true,
      ).kind,
      'datetime',
    )
    assert.equal(
      classifyColumnEditor(
        { name: 'due_date', dataType: 'date' },
        null,
        true,
      ).kind,
      'date',
    )
  })

  test('Classifies database enum columns correctly', () => {
    const enumCol = {
      name: 'status',
      dataType: 'USER-DEFINED',
      enumValues: ['pending', 'active', 'suspended'],
    }
    const res = classifyColumnEditor(enumCol)
    assert.equal(res.kind, 'enum')
    assert.deepEqual(res.options, ['pending', 'active', 'suspended'])
  })

  test('Classifies MySQL inline enum definitions', () => {
    const mysqlEnum = {
      name: 'tier',
      dataType: "enum('free', 'pro', 'enterprise')",
    }
    const res = classifyColumnEditor(mysqlEnum)
    assert.equal(res.kind, 'enum')
    assert.deepEqual(res.options, ['free', 'pro', 'enterprise'])
  })

  test('Extracts CHECK constraint allowed values for Postgres and MySQL', () => {
    const constraints = [
      {
        name: 'user_role_check',
        type: 'CHECK',
        columnName: 'role',
        checkClause: "((role)::text = ANY (ARRAY['admin'::text, 'member'::text, 'guest'::text]))",
      },
      {
        name: 'order_status_check',
        type: 'CHECK',
        columnName: 'status',
        checkClause: "status IN ('cart', 'placed', 'shipped', 'delivered')",
      },
    ]

    const roleValues = extractCheckConstraintValues('role', constraints)
    assert.deepEqual(roleValues, ['admin', 'member', 'guest'])

    const statusValues = extractCheckConstraintValues('status', constraints)
    assert.deepEqual(statusValues, ['cart', 'placed', 'shipped', 'delivered'])

    const res = classifyColumnEditor({ name: 'role', dataType: 'varchar' }, constraints)
    assert.equal(res.kind, 'enum')
    assert.deepEqual(res.options, ['admin', 'member', 'guest'])
  })

  test('Classifies Date and DateTime columns correctly', () => {
    assert.equal(
      classifyColumnEditor({ name: 'birth_date', dataType: 'date' }).kind,
      'date',
    )
    assert.equal(
      classifyColumnEditor({ name: 'created_at', dataType: 'timestamp' }).kind,
      'datetime',
    )
    assert.equal(
      classifyColumnEditor({ name: 'updated_at', dataType: 'timestamptz' }).kind,
      'datetime',
    )
    assert.equal(
      classifyColumnEditor({
        name: 'published_at',
        dataType: 'timestamp without time zone',
      }).kind,
      'datetime',
    )
    assert.equal(
      classifyColumnEditor({ name: 'login_time', dataType: 'time' }).kind,
      'time',
    )
  })

  test('Falls back to text editor for standard types', () => {
    assert.equal(
      classifyColumnEditor({ name: 'title', dataType: 'varchar(255)' }).kind,
      'text',
    )
    assert.equal(
      classifyColumnEditor({ name: 'age', dataType: 'integer' }).kind,
      'text',
    )
    assert.equal(
      classifyColumnEditor({ name: 'id', dataType: 'uuid' }).kind,
      'text',
    )
    assert.equal(
      classifyColumnEditor({ name: 'metadata', dataType: 'jsonb' }).kind,
      'text',
    )
  })

  test('Detects auto-increment and identity columns correctly', () => {
    // Explicit isAutoIncrement flag (MySQL extra: auto_increment or Postgres is_identity)
    assert.equal(
      isAutoIncrementColumn({
        name: 'id',
        dataType: 'int',
        isAutoIncrement: true,
      }),
      true,
    )

    // Postgres SERIAL sequence default (nextval)
    assert.equal(
      isAutoIncrementColumn({
        name: 'id',
        dataType: 'integer',
        defaultValue: "nextval('business_attr_id_seq'::regclass)",
      }),
      true,
    )

    // Postgres SERIAL / BIGSERIAL / SMALLSERIAL data types
    assert.equal(isAutoIncrementColumn({ name: 'id', dataType: 'serial' }), true)
    assert.equal(
      isAutoIncrementColumn({ name: 'id', dataType: 'bigserial' }),
      true,
    )
    assert.equal(
      isAutoIncrementColumn({ name: 'id', dataType: 'smallserial' }),
      true,
    )

    // Standard non-auto-increment columns
    assert.equal(
      isAutoIncrementColumn({ name: 'id', dataType: 'uuid' }),
      false,
    )
    assert.equal(
      isAutoIncrementColumn({
        name: 'group',
        dataType: 'varchar(255)',
        defaultValue: '',
      }),
      false,
    )
    assert.equal(
      isAutoIncrementColumn({
        name: 'count',
        dataType: 'int',
        defaultValue: '0',
      }),
      false,
    )
    assert.equal(isAutoIncrementColumn(null), false)
    assert.equal(isAutoIncrementColumn(undefined), false)
  })
})
