import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  saveCachedSourceTree,
  getCachedSourceTree,
  saveSidebarState,
  getSidebarState,
  saveWorkspaceTabs,
  getWorkspaceTabs,
  saveTabQueries,
  getTabQueries,
  saveTableViewQuery,
  getTableViewQuery,
  saveLastAccessed,
  getLastAccessed,
} from '../src/utils/workspacePersistence.ts';

describe('DataGrip-Style Workspace & State Persistence', () => {
  // In-memory mock localStorage
  const mockStorage = new Map();
  const mockLocalStorage = {
    getItem: (key) => (mockStorage.has(key) ? mockStorage.get(key) : null),
    setItem: (key, val) => mockStorage.set(key, String(val)),
    removeItem: (key) => mockStorage.delete(key),
    clear: () => mockStorage.clear(),
  };

  beforeEach(() => {
    mockStorage.clear();
    globalThis.localStorage = mockLocalStorage;
  });

  describe('Cached Source Tree Persistence (Offline / Inactive Tree)', () => {
    it('saves and restores full introspection tree for offline browsing', () => {
      const connId = 'conn-postgres-1';
      saveCachedSourceTree(connId, {
        databases: [{ name: 'postgres' }, { name: 'app_production' }],
        schemasByDb: {
          app_production: [{ name: 'public' }, { name: 'auth' }],
        },
        tablesByDbAndSchema: {
          app_production: {
            public: [{ name: 'users', type: 'BASE TABLE' }, { name: 'orders', type: 'BASE TABLE' }],
          },
        },
        serverVersion: 'PostgreSQL 16.2',
      });

      const restored = getCachedSourceTree(connId);
      assert.ok(restored, 'Tree should be restored');
      assert.strictEqual(restored.databases.length, 2);
      assert.strictEqual(restored.databases[0].name, 'postgres');
      assert.strictEqual(restored.databases[1].name, 'app_production');
      assert.strictEqual(restored.schemasByDb.app_production.length, 2);
      assert.strictEqual(restored.tablesByDbAndSchema.app_production.public.length, 2);
      assert.strictEqual(restored.tablesByDbAndSchema.app_production.public[0].name, 'users');
      assert.strictEqual(restored.serverVersion, 'PostgreSQL 16.2');
      assert.ok(restored.lastUpdated);
    });

    it('merges incremental updates without losing prior database or schema tree', () => {
      const connId = 'conn-postgres-merge';
      // Step 1: Initial connection saves database list
      saveCachedSourceTree(connId, {
        databases: [{ name: 'db1' }, { name: 'db2' }],
      });

      // Step 2: User expands db1, saving its schemas
      saveCachedSourceTree(connId, {
        schemasByDb: { db1: [{ name: 'public' }] },
      });

      // Step 3: User expands public schema, saving its tables
      saveCachedSourceTree(connId, {
        tablesByDbAndSchema: {
          db1: { public: [{ name: 'logs', type: 'BASE TABLE' }] },
        },
      });

      const merged = getCachedSourceTree(connId);
      assert.ok(merged);
      assert.strictEqual(merged.databases.length, 2, 'Databases should be preserved');
      assert.strictEqual(merged.schemasByDb.db1[0].name, 'public', 'Schemas should be preserved');
      assert.strictEqual(merged.tablesByDbAndSchema.db1.public[0].name, 'logs', 'Tables should be preserved');
    });

    it('deep merges tables across multiple schemas within the same database without overwriting', () => {
      const connId = 'conn-postgres-multi-schema';
      // Step 1: Cache schema 'configuration' with 2 tables
      saveCachedSourceTree(connId, {
        databases: [{ name: 'grosir_product_dev' }],
        schemasByDb: { grosir_product_dev: [{ name: 'configuration' }, { name: 'product' }] },
        tablesByDbAndSchema: {
          grosir_product_dev: {
            configuration: [
              { name: 'business_attr', type: 'BASE TABLE' },
              { name: 'city_reff', type: 'BASE TABLE' },
            ],
          },
        },
      });

      // Step 2: Cache schema 'product' with tables in a subsequent update
      saveCachedSourceTree(connId, {
        tablesByDbAndSchema: {
          grosir_product_dev: {
            product: [
              { name: 'product_item', type: 'BASE TABLE' },
              { name: 'product_category', type: 'BASE TABLE' },
            ],
          },
        },
      });

      const restored = getCachedSourceTree(connId);
      assert.ok(restored);
      assert.ok(restored.tablesByDbAndSchema.grosir_product_dev.configuration, 'configuration schema must be preserved');
      assert.strictEqual(restored.tablesByDbAndSchema.grosir_product_dev.configuration.length, 2);
      assert.ok(restored.tablesByDbAndSchema.grosir_product_dev.product, 'product schema must be present');
      assert.strictEqual(restored.tablesByDbAndSchema.grosir_product_dev.product.length, 2);
      assert.strictEqual(restored.tablesByDbAndSchema.grosir_product_dev.product[0].name, 'product_item');
    });

    it('handles empty or missing connection IDs gracefully', () => {
      assert.strictEqual(getCachedSourceTree(''), null);
      assert.strictEqual(getCachedSourceTree('non-existent'), null);
    });
  });

  describe('Sidebar Navigation State Persistence', () => {
    it('persists and restores last active connection, database, schema, and table', () => {
      const wsId = 'workspace-analytics';
      saveSidebarState(wsId, {
        activeConnectionId: 'conn-prod-db',
        selectedDatabase: 'analytics_db',
        selectedSchema: 'reporting',
        selectedTable: 'monthly_metrics',
        selectedDatabases: { 'conn-prod-db': 'analytics_db' },
        selectedSchemas: { 'conn-prod-db': 'reporting' },
      });

      const restored = getSidebarState(wsId);
      assert.ok(restored);
      assert.strictEqual(restored.activeConnectionId, 'conn-prod-db');
      assert.strictEqual(restored.selectedDatabase, 'analytics_db');
      assert.strictEqual(restored.selectedSchema, 'reporting');
      assert.strictEqual(restored.selectedTable, 'monthly_metrics');
      assert.strictEqual(restored.selectedDatabases['conn-prod-db'], 'analytics_db');
      assert.strictEqual(restored.selectedSchemas['conn-prod-db'], 'reporting');
    });

    it('performs partial updates cleanly across sidebar selections', () => {
      const wsId = 'workspace-dev';
      saveSidebarState(wsId, {
        activeConnectionId: 'conn-1',
        selectedDatabase: 'dev_db',
      });

      saveSidebarState(wsId, {
        selectedTable: 'accounts',
      });

      const restored = getSidebarState(wsId);
      assert.strictEqual(restored.activeConnectionId, 'conn-1');
      assert.strictEqual(restored.selectedDatabase, 'dev_db');
      assert.strictEqual(restored.selectedTable, 'accounts');
    });
  });

  describe('Workspace Tabs Persistence', () => {
    it('saves and restores open tabs including SQL consoles and Table View tabs', () => {
      const wsId = 'ws-tabs-test';
      const sampleTabs = [
        {
          id: 'tab-sql-1',
          title: 'console.sql',
          type: 'sql',
          sourceId: 'conn-1',
          database: 'postgres',
          schemaName: 'public',
        },
        {
          id: 'tab-data-users',
          title: 'users',
          type: 'data',
          sourceId: 'conn-1',
          database: 'postgres',
          schemaName: 'public',
          tableName: 'users',
        },
      ];

      saveWorkspaceTabs(wsId, sampleTabs, 'tab-data-users');

      const restored = getWorkspaceTabs(wsId);
      assert.ok(restored);
      assert.strictEqual(restored.tabs.length, 2);
      assert.strictEqual(restored.activeTabId, 'tab-data-users');
      assert.strictEqual(restored.tabs[0].title, 'console.sql');
      assert.strictEqual(restored.tabs[1].title, 'users');
      assert.strictEqual(restored.tabs[1].type, 'data');
    });
  });

  describe('Console Query & Table View Query Auto-Save', () => {
    it('persists and restores SQL console file queries per workspace', () => {
      const wsId = 'ws-queries-test';
      const queries = {
        'tab-sql-1': 'SELECT id, email FROM users WHERE active = true;',
        'tab-sql-2': 'EXPLAIN ANALYZE SELECT * FROM orders;',
      };

      saveTabQueries(wsId, queries);

      const restored = getTabQueries(wsId);
      assert.deepStrictEqual(restored, queries);
    });

    it('persists and restores Table View inline console queries', () => {
      const tableKey = 'conn-1_postgres_public_users';
      const customQuery = 'SELECT id, name, created_at FROM "users" WHERE status = 1 ORDER BY id DESC LIMIT 50;';

      saveTableViewQuery(tableKey, customQuery);

      const restored = getTableViewQuery(tableKey);
      assert.strictEqual(restored, customQuery);
    });
  });

  describe('Last Accessed Connection Metadata', () => {
    it('persists last accessed database and schema per connection key', () => {
      const connKey = 'conn-redis-or-pg';
      saveLastAccessed(connKey, {
        database: 'shop_db',
        schema: 'inventory',
        tableName: 'items',
      });

      const restored = getLastAccessed(connKey);
      assert.ok(restored);
      assert.strictEqual(restored.database, 'shop_db');
      assert.strictEqual(restored.schema, 'inventory');
      assert.strictEqual(restored.tableName, 'items');
    });
  });
});
