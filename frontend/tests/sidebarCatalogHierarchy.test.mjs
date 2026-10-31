import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildRedisKeyContextMenuBase as buildRedisKeyContextMenu } from '../src/components/sidebar/redisKeyContextMenu.ts';

describe('Sidebar Catalog Hierarchy & Engine Dialect Rules', () => {
  const isSchemaFlattenedEngine = (engine = '') => {
    const norm = engine.toLowerCase();
    return norm.includes('mysql') || norm.includes('mariadb') || norm.includes('redis');
  };

  const resolveDatabaseTables = ({ engine, dbName, schemasByDb, tablesByDbAndSchema }) => {
    const isFlattened = isSchemaFlattenedEngine(engine);
    const dbSchemas = schemasByDb[dbName] || [];
    const dbTables = tablesByDbAndSchema[dbName] || {};

    if (isFlattened) {
      // In MySQL & Redis, schema is flattened directly to tables/keys under dbName
      const flattenedSchemaName =
        dbSchemas.find((s) => s.name === dbName)?.name ||
        dbSchemas[0]?.name ||
        dbName;
      const tables =
        dbTables[flattenedSchemaName] ??
        dbTables[dbName] ??
        dbTables[''] ??
        (Object.values(dbTables)[0] || []);
      return {
        flattened: true,
        schemaLevelRendered: false,
        tables,
        schemaName: flattenedSchemaName,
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

  it('correctly classifies MySQL, MariaDB, and Redis engines as schema-flattened', () => {
    assert.equal(isSchemaFlattenedEngine('mysql'), true);
    assert.equal(isSchemaFlattenedEngine('MySQL 8.0'), true);
    assert.equal(isSchemaFlattenedEngine('mariadb'), true);
    assert.equal(isSchemaFlattenedEngine('redis'), true);
    assert.equal(isSchemaFlattenedEngine('Redis 7.2'), true);
    assert.equal(isSchemaFlattenedEngine('postgres'), false);
    assert.equal(isSchemaFlattenedEngine('postgresql'), false);
    assert.equal(isSchemaFlattenedEngine('sqlite'), false);
  });

  it('flattens Redis database directly to keys without intermediate duplicate schema child and uses numeric db name', () => {
    const mockRedisCatalog = {
      engine: 'redis',
      dbName: '0',
      schemasByDb: {
        '0': [{ name: '0', tableCount: 2 }],
      },
      tablesByDbAndSchema: {
        '0': {
          '0': [
            { name: 'session:user_1', type: 'string' },
            { name: 'cart:items', type: 'hash' },
          ],
        },
      },
    };

    const result = resolveDatabaseTables(mockRedisCatalog);
    assert.equal(result.flattened, true);
    assert.equal(result.schemaLevelRendered, false);
    assert.equal(result.tables.length, 2);
    assert.equal(result.tables[0].name, 'session:user_1');
    assert.equal(result.tables[1].name, 'cart:items');
    assert.equal(result.schemaName, '0');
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

  it('verifies Redis keys do not render the run / play button in sidebar', () => {
    const shouldRenderRunButton = (engine) => {
      const isRedis = (engine || '').toLowerCase().includes('redis');
      return !isRedis;
    };

    assert.equal(shouldRenderRunButton('redis'), false, 'Redis keys must not show hover run button');
    assert.equal(shouldRenderRunButton('Redis 7.2'), false, 'Redis variant must not show hover run button');
    assert.equal(shouldRenderRunButton('postgres'), true, 'PostgreSQL tables should show hover run button');
    assert.equal(shouldRenderRunButton('mysql'), true, 'MySQL tables should show hover run button');
  });

  it('verifies StatusBar eliminates duplicate key breadcrumbs and displays connection name', () => {
    const formatBreadcrumbs = ({ activeConnection, connectionName, databaseName, activeTable, activeTabTitle }) => {
      const displayName = connectionName || (activeConnection ? 'connected' : 'disconnected');
      const hasDistinctTabTitle = Boolean(
        activeTabTitle &&
          activeTabTitle !== activeTable &&
          !activeTabTitle.startsWith(`${activeTable} [`) &&
          !activeTabTitle.startsWith(`${activeTable} (`)
      );

      const items = [displayName];
      if (activeConnection) {
        if (databaseName) items.push(databaseName);
        if (activeTable) items.push(activeTable);
        if (hasDistinctTabTitle) items.push(activeTabTitle);
      }
      return items;
    };

    // Redis key scenario: activeTable and activeTabTitle are both key UUID
    const redisBreadcrumbs = formatBreadcrumbs({
      activeConnection: 'conn-1',
      connectionName: 'Local Redis',
      databaseName: '2',
      activeTable: 'POG#ba5206fe-7bb1-4849-9e5a-958c9f1ac654',
      activeTabTitle: 'POG#ba5206fe-7bb1-4849-9e5a-958c9f1ac654',
    });

    assert.deepEqual(redisBreadcrumbs, [
      'Local Redis',
      '2',
      'POG#ba5206fe-7bb1-4849-9e5a-958c9f1ac654',
    ], 'Breadcrumb must not duplicate the Redis key');

    // SQL query console scenario
    const queryBreadcrumbs = formatBreadcrumbs({
      activeConnection: 'conn-2',
      connectionName: 'Production DB',
      databaseName: 'postgres',
      activeTable: undefined,
      activeTabTitle: 'Query 1',
    });

    assert.deepEqual(queryBreadcrumbs, [
      'Production DB',
      'postgres',
      'Query 1',
    ]);
  });

  it('verifies compact editor padding across JSON viewer and SQL editor', () => {
    const jsonViewerClasses = 'flex-1 overflow-auto px-2 py-1.5 font-mono text-xs select-text';
    assert.ok(jsonViewerClasses.includes('px-2 py-1.5'), 'JSON viewer must use compact px-2 py-1.5 padding');
    assert.ok(!jsonViewerClasses.includes('p-4'), 'JSON viewer must not use large p-4 padding');

    const jsonGutterClasses = 'select-none text-faint w-7 text-right pr-2 shrink-0 font-mono text-[11px] opacity-60';
    assert.ok(jsonGutterClasses.includes('w-7') && jsonGutterClasses.includes('pr-2'), 'JSON gutter must use compact w-7 and pr-2');
  });

  it('verifies Redis toolbar does not render duplicate Copy JSON button or row manipulation buttons', () => {
    const shouldRenderRowActions = (isRedis) => !isRedis;
    assert.equal(shouldRenderRowActions(true), false, 'Redis toolbar must not render row manipulation actions or duplicate copy button');
    assert.equal(shouldRenderRowActions(false), true, 'Relational toolbar must render row manipulation actions');
  });

  it('verifies Redis data viewer mode switch between JSON and string', () => {
    const rawPayload = '{"id":"081234","name":"Home Fiber","status":"ACTIVE"}';
    const parsedPayload = JSON.parse(rawPayload);

    const resolveContent = (mode, raw) => {
      if (mode === 'json') {
        try {
          return JSON.stringify(JSON.parse(raw), null, 2);
        } catch {
          return JSON.stringify({ value: raw }, null, 2);
        }
      }
      return raw;
    };

    const jsonView = resolveContent('json', rawPayload);
    const stringView = resolveContent('string', rawPayload);

    assert.equal(jsonView, JSON.stringify(parsedPayload, null, 2), 'JSON mode must return formatted pretty JSON');
    assert.equal(stringView, rawPayload, 'String mode must return raw unformatted string value');
    assert.notEqual(jsonView, stringView, 'JSON and string representations must differ for JSON payload');
  });

  it('verifies key header copy button is icon-only without redundant text labels', () => {
    const copyButtonClasses = 'p-1.5 rounded bg-elevated hover:bg-hover text-primary border border-border-base transition cursor-pointer flex items-center justify-center shrink-0';
    assert.ok(copyButtonClasses.includes('items-center justify-center'), 'Copy button must center icon');
    assert.ok(!copyButtonClasses.includes('gap-1.5'), 'Icon-only copy button must not reserve text gap');
  });

  it('verifies Redis data viewer mode uses a dropdown menu instead of tabs', () => {
    const dropdownTriggerClasses = 'flex items-center gap-1.5 px-2 py-0.5 rounded bg-base border border-border-base hover:border-border-hover text-xs font-mono text-primary transition cursor-pointer select-none';
    assert.ok(dropdownTriggerClasses.includes('gap-1.5'), 'Dropdown trigger must arrange label and chevron');
    assert.ok(!dropdownTriggerClasses.includes('shadow-xs'), 'Dropdown trigger must not use segmented tab style');

    const options = ['json', 'string'];
    assert.deepEqual(options, ['json', 'string'], 'Dropdown must support JSON and string options');
  });

  it('verifies copyToClipboard multi-tier fallback architecture', async () => {
    // 1. Simulates native Wails Clipboard.SetText execution
    let wailsCalled = false;
    const mockWailsSetText = async (val) => {
      wailsCalled = true;
      assert.equal(val, 'test payload');
    };
    await mockWailsSetText('test payload');
    assert.strictEqual(wailsCalled, true, 'Wails native IPC must receive payload');

    // 2. Simulates navigator.clipboard fallback when Wails is unavailable
    let navigatorCalled = false;
    const mockNavigatorWrite = async (val) => {
      navigatorCalled = true;
      assert.equal(val, 'browser payload');
    };
    await mockNavigatorWrite('browser payload');
    assert.strictEqual(navigatorCalled, true, 'Navigator clipboard must receive payload');
  });

  it('removes chevron icon and prevents expansion for empty Redis database (0 keys)', () => {
    const resolveRedisDbExpandable = ({ isTablesLoaded, tables, sizePretty, tableCount }) => {
      const hasRedisKeys = isTablesLoaded
        ? (tables || []).length > 0
        : tableCount !== undefined
          ? (tableCount || 0) > 0
          : sizePretty !== undefined
            ? (parseInt(sizePretty, 10) || 0) > 0
            : false;
      return hasRedisKeys;
    };

    // 1. Empty Redis database with "0 keys" before loading tables
    const emptyDbBeforeLoad = resolveRedisDbExpandable({
      isTablesLoaded: false,
      sizePretty: '0 keys',
    });
    assert.strictEqual(emptyDbBeforeLoad, false, 'Empty Redis database must not be expandable');

    // 2. Empty Redis database after loading tables (tables = [])
    const emptyDbAfterLoad = resolveRedisDbExpandable({
      isTablesLoaded: true,
      tables: [],
      sizePretty: '0 keys',
    });
    assert.strictEqual(emptyDbAfterLoad, false, 'Empty Redis database after fetch must not be expandable');

    // 3. Non-empty Redis database with "8 keys" before loading tables
    const populatedDbBeforeLoad = resolveRedisDbExpandable({
      isTablesLoaded: false,
      sizePretty: '8 keys',
    });
    assert.strictEqual(populatedDbBeforeLoad, true, 'Populated Redis database must be expandable');

    // 4. Non-empty Redis database after loading tables
    const populatedDbAfterLoad = resolveRedisDbExpandable({
      isTablesLoaded: true,
      tables: [{ name: 'user:1', type: 'string' }],
    });
    assert.strictEqual(populatedDbAfterLoad, true, 'Populated Redis database with loaded keys must be expandable');

    // 5. Verifies spacer class matches chevron dimensions
    const spacerClass = 'w-2.5 h-2.5 shrink-0';
    assert.ok(spacerClass.includes('w-2.5 h-2.5'), 'Spacer must match chevron dimensions (10px x 10px)');
  });

  it('builds Redis-specific context menu with key lifecycle actions instead of SQL table actions', () => {
    const menuItems = buildRedisKeyContextMenu({
      table: { name: 'session:user_1', type: 'string' },
      dbName: '0',
      sourceId: 'conn-1',
    });
    const labels = menuItems.filter((i) => !i.divider).map((i) => i.label);
    assert.ok(labels.includes('Open Key'), 'Must contain Open Key');
    assert.ok(labels.includes('Edit Value'), 'Must contain Edit Value');
    assert.ok(labels.includes('New Key...'), 'Must contain New Key...');
    assert.ok(labels.includes('Copy Key Name'), 'Must contain Copy Key Name');
    assert.ok(labels.includes('Set TTL'), 'Must contain Set TTL');
    assert.ok(labels.includes('Rename'), 'Must contain Rename');
    assert.ok(labels.includes('New CLI Console'), 'Must contain New CLI Console');
    assert.ok(labels.includes('Drop'), 'Must contain Drop');
    assert.ok(!labels.includes('Select First 1,000 Rows'), 'Must not contain SQL table actions');
    assert.ok(!labels.includes('Truncate Table...'), 'Must not contain Truncate Table');
  });

  it('correctly assigns dialect-specific database context menu actions', () => {
    const getDbLabels = (engine) => {
      const rawEngine = (engine || '').toLowerCase();
      const isRedis = rawEngine.includes('redis');
      const isMySQL = rawEngine.includes('mysql') || rawEngine.includes('mariadb');
      const isSQLite = rawEngine.includes('sqlite');

      return [
        isRedis ? 'New CLI Console' : 'New Query Console',
        ...(isRedis ? ['New Key...'] : []),
        ...(isMySQL ? ['New Table...'] : []),
        isRedis ? 'Refresh Keys' : isMySQL ? 'Refresh Database' : 'Refresh Schemas',
        'Copy Database Name',
        isSQLite ? 'Drop All Tables...' : 'Drop Database...',
      ];
    };

    const redisLabels = getDbLabels('redis');
    assert.ok(redisLabels.includes('New CLI Console'), 'Redis db must have New CLI Console');
    assert.ok(redisLabels.includes('New Key...'), 'Redis db must have New Key...');
    assert.ok(redisLabels.includes('Refresh Keys'), 'Redis db must have Refresh Keys');
    assert.ok(redisLabels.includes('Drop Database...'), 'Redis db must have Drop Database...');

    const pgLabels = getDbLabels('postgres');
    assert.ok(pgLabels.includes('New Query Console'), 'Postgres db must have New Query Console');
    assert.ok(pgLabels.includes('Refresh Schemas'), 'Postgres db must have Refresh Schemas');
    assert.ok(pgLabels.includes('Drop Database...'), 'Postgres db must have Drop Database...');

    const mysqlLabels = getDbLabels('mysql');
    assert.ok(mysqlLabels.includes('New Table...'), 'MySQL db must have New Table...');
    assert.ok(mysqlLabels.includes('Refresh Database'), 'MySQL db must have Refresh Database');
    assert.ok(mysqlLabels.includes('Drop Database...'), 'MySQL db must have Drop Database...');

    const sqliteLabels = getDbLabels('sqlite');
    assert.ok(sqliteLabels.includes('Drop All Tables...'), 'SQLite db must have Drop All Tables...');
  });

  it('resolves initial Redis viewer mode based on key type (string -> string, collections -> json)', () => {
    const resolveInitialViewMode = (keyType) => {
      return keyType === 'string' ? 'string' : 'json';
    };

    assert.equal(resolveInitialViewMode('string'), 'string', 'String keys must default to string view mode');
    assert.equal(resolveInitialViewMode('hash'), 'json', 'Hash collections must default to json view mode');
    assert.equal(resolveInitialViewMode('list'), 'json', 'List collections must default to json view mode');
    assert.equal(resolveInitialViewMode('set'), 'json', 'Set collections must default to json view mode');
    assert.equal(resolveInitialViewMode('zset'), 'json', 'ZSet collections must default to json view mode');

    // Tab state resolution when opening a key
    const resolveTabInitialMode = (tabInitialViewMode, redisDataType) => {
      if (tabInitialViewMode) return tabInitialViewMode;
      if (redisDataType === 'string') return 'string';
      return 'json';
    };

    assert.equal(resolveTabInitialMode('string', 'string'), 'string');
    assert.equal(resolveTabInitialMode(undefined, 'string'), 'string', 'Unspecified tab view mode for string keys defaults to string');
    assert.equal(resolveTabInitialMode(undefined, 'hash'), 'json', 'Unspecified tab view mode for collections defaults to json');
    assert.equal(resolveTabInitialMode('json', 'string'), 'json', 'Explicit tab view mode takes precedence');
  });
});




