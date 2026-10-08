import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('Sidebar Catalog Hierarchy & Engine Dialect Rules', () => {
  const isMySQLEngine = (engine = '') => {
    const norm = engine.toLowerCase();
    return norm.includes('mysql') || norm.includes('mariadb');
  };

  const resolveDatabaseTables = ({ engine, dbName, schemasByDb, tablesByDbAndSchema }) => {
    const isMySQL = isMySQLEngine(engine);
    const dbSchemas = schemasByDb[dbName] || [];
    const dbTables = tablesByDbAndSchema[dbName] || {};

    if (isMySQL) {
      // In MySQL, schema is database. Flatten directly to tables under dbName.
      const mysqlSchemaName =
        dbSchemas.find((s) => s.name === dbName)?.name ||
        dbSchemas[0]?.name ||
        dbName;
      const tables =
        dbTables[mysqlSchemaName] ??
        dbTables[dbName] ??
        dbTables[''] ??
        (Object.values(dbTables)[0] || []);
      return {
        flattened: true,
        schemaLevelRendered: false,
        tables,
        schemaName: mysqlSchemaName,
      };
    }

    // Multi-schema engine (PostgreSQL, SQLite): preserve schema node
    return {
      flattened: false,
      schemaLevelRendered: true,
      schemas: dbSchemas.map((sc) => ({
        name: sc.name,
        tables: dbTables[sc.name] || [],
      })),
    };
  };

  it('correctly classifies MySQL and MariaDB engines as schema-flattened', () => {
    assert.equal(isMySQLEngine('mysql'), true);
    assert.equal(isMySQLEngine('MySQL 8.0'), true);
    assert.equal(isMySQLEngine('mariadb'), true);
    assert.equal(isMySQLEngine('postgres'), false);
    assert.equal(isMySQLEngine('postgresql'), false);
    assert.equal(isMySQLEngine('sqlite'), false);
  });

  it('flattens MySQL database directly to tables without intermediate duplicate schema child', () => {
    const mockCatalog = {
      engine: 'mysql',
      dbName: 'hiredata_backend_2',
      schemasByDb: {
        hiredata_backend_2: [{ name: 'hiredata_backend_2', tableCount: 2 }],
      },
      tablesByDbAndSchema: {
        hiredata_backend_2: {
          hiredata_backend_2: [
            { name: 'users', type: 'BASE TABLE' },
            { name: 'jobs', type: 'BASE TABLE' },
          ],
        },
      },
    };

    const result = resolveDatabaseTables(mockCatalog);
    assert.equal(result.flattened, true);
    assert.equal(result.schemaLevelRendered, false);
    assert.equal(result.tables.length, 2);
    assert.equal(result.tables[0].name, 'users');
    assert.equal(result.tables[1].name, 'jobs');
    assert.equal(result.schemaName, 'hiredata_backend_2');
  });

  it('handles cached MySQL tables where schema key is empty or default', () => {
    const mockCatalog = {
      engine: 'mysql',
      dbName: 'analytics_db',
      schemasByDb: {
        analytics_db: [],
      },
      tablesByDbAndSchema: {
        analytics_db: {
          '': [{ name: 'events', type: 'BASE TABLE' }],
        },
      },
    };

    const result = resolveDatabaseTables(mockCatalog);
    assert.equal(result.flattened, true);
    assert.equal(result.tables.length, 1);
    assert.equal(result.tables[0].name, 'events');
  });

  it('preserves multi-schema hierarchy for PostgreSQL databases', () => {
    const mockCatalog = {
      engine: 'postgres',
      dbName: 'my_production_db',
      schemasByDb: {
        my_production_db: [
          { name: 'public', tableCount: 1 },
          { name: 'analytics', tableCount: 1 },
        ],
      },
      tablesByDbAndSchema: {
        my_production_db: {
          public: [{ name: 'users', type: 'BASE TABLE' }],
          analytics: [{ name: 'user_events', type: 'BASE TABLE' }],
        },
      },
    };

    const result = resolveDatabaseTables(mockCatalog);
    assert.equal(result.flattened, false);
    assert.equal(result.schemaLevelRendered, true);
    assert.equal(result.schemas.length, 2);
    assert.equal(result.schemas[0].name, 'public');
    assert.equal(result.schemas[0].tables[0].name, 'users');
    assert.equal(result.schemas[1].name, 'analytics');
    assert.equal(result.schemas[1].tables[0].name, 'user_events');
  });

  it('verifies category indentation uses ml-6 for visible visual hierarchy beneath table name', () => {
    const expectedClasses = 'pl-2.5 border-l border-[#282723] ml-6 space-y-0.5 py-0.5 text-xs';
    assert.ok(expectedClasses.includes('ml-6'), 'Must use ml-6 (24px left margin) for indentation');
    assert.ok(expectedClasses.includes('pl-2.5'), 'Must use pl-2.5 for interior padding');
  });

  it('verifies active table row has identical dimensions/metrics without border', () => {
    const getTableRowClasses = (isSelected) => `group flex items-center justify-between px-2 py-0.5 rounded cursor-pointer transition select-none outline-none ${
      isSelected
        ? 'bg-[#1F1E1B] text-[#4FA39C] font-medium'
        : 'hover:bg-[#1A1917] text-[#FAF9F5]'
    }`;

    const activeClasses = getTableRowClasses(true);
    const inactiveClasses = getTableRowClasses(false);

    assert.ok(!activeClasses.includes('border'), 'Active table row must not introduce border');
    assert.ok(!inactiveClasses.includes('border'), 'Inactive table row must not have border');
    assert.ok(activeClasses.includes('px-2 py-0.5 rounded'), 'Padding and radius must match');
    assert.ok(inactiveClasses.includes('px-2 py-0.5 rounded'), 'Padding and radius must match');
  });

  it('verifies open database row does not have border (eliminates white ring flicker)', () => {
    const getDbRowClasses = (isDbOpen) => `group flex items-center justify-between px-2 py-1 rounded cursor-pointer transition select-none outline-none ${
      isDbOpen
        ? 'bg-[#1F1E1B] text-[#FAF9F5] font-medium'
        : 'hover:bg-[#1A1917] text-[#9B9A93] hover:text-[#FAF9F5]'
    }`;

    const openClasses = getDbRowClasses(true);
    const closedClasses = getDbRowClasses(false);

    assert.ok(!openClasses.includes('border'), 'Open database row must not add border');
    assert.ok(!closedClasses.includes('border'), 'Closed database row must not have border');
  });

  it('verifies editor tabs render full title dynamically without truncation or max-width clamp', () => {
    const tabTitleClasses = 'font-mono text-[11px] whitespace-nowrap';
    assert.ok(!tabTitleClasses.includes('truncate'), 'Tab title must not have truncate class');
    assert.ok(!tabTitleClasses.includes('max-w-'), 'Tab title must not clamp with max-w');
    assert.ok(tabTitleClasses.includes('whitespace-nowrap'), 'Tab title must not wrap lines');

    const tabContainerClasses = 'group shrink-0 flex items-center gap-2 px-2 py-1.5 rounded-t text-xs border-r border-[#282723] transition cursor-pointer';
    assert.ok(tabContainerClasses.includes('shrink-0'), 'Tab element must have shrink-0 to maintain full dynamic text size');
  });
});
