import { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildDropCommand } from '../src/utils/dropCommands.ts';

describe('Dialect-Aware Drop Command Generator', () => {
  describe('PostgreSQL', () => {
    it('generates DROP TABLE with auto qualification and no cascade', () => {
      const sql = buildDropCommand({
        engine: 'postgres',
        level: 'table',
        name: 'users',
        schemaName: 'public',
        cascade: false,
      });
      assert.strictEqual(sql, 'DROP TABLE "public"."users";');
    });

    it('generates DROP TABLE with CASCADE when requested', () => {
      const sql = buildDropCommand({
        engine: 'postgres',
        level: 'table',
        name: 'users',
        schemaName: 'auth',
        cascade: true,
      });
      assert.strictEqual(sql, 'DROP TABLE "auth"."users" CASCADE;');
    });

    it('generates DROP TABLE with never qualification', () => {
      const sql = buildDropCommand({
        engine: 'postgres',
        level: 'table',
        name: 'users',
        schemaName: 'public',
        qualify: 'never',
      });
      assert.strictEqual(sql, 'DROP TABLE "users";');
    });

    it('generates DROP SCHEMA with CASCADE', () => {
      const sql = buildDropCommand({
        engine: 'postgres',
        level: 'schema',
        name: 'analytics',
        cascade: true,
      });
      assert.strictEqual(sql, 'DROP SCHEMA "analytics" CASCADE;');
    });

    it('generates DROP DATABASE with WITH (FORCE) when cascade is true', () => {
      const sql = buildDropCommand({
        engine: 'postgres',
        level: 'database',
        name: 'staging_db',
        cascade: true,
      });
      assert.strictEqual(sql, 'DROP DATABASE "staging_db" WITH (FORCE);');
    });

    it('generates standard DROP DATABASE when cascade is false', () => {
      const sql = buildDropCommand({
        engine: 'postgres',
        level: 'database',
        name: 'staging_db',
        cascade: false,
      });
      assert.strictEqual(sql, 'DROP DATABASE "staging_db";');
    });
  });

  describe('MySQL / MariaDB', () => {
    it('generates backtick quoted DROP TABLE with database qualification', () => {
      const sql = buildDropCommand({
        engine: 'mysql',
        level: 'table',
        name: 'orders',
        dbName: 'ecommerce',
      });
      assert.strictEqual(sql, 'DROP TABLE `ecommerce`.`orders`;');
    });

    it('generates backtick quoted DROP TABLE without database qualification if never', () => {
      const sql = buildDropCommand({
        engine: 'mysql',
        level: 'table',
        name: 'orders',
        dbName: 'ecommerce',
        qualify: 'never',
      });
      assert.strictEqual(sql, 'DROP TABLE `orders`;');
    });

    it('generates DROP DATABASE with backtick quoting', () => {
      const sql = buildDropCommand({
        engine: 'mysql',
        level: 'database',
        name: 'ecommerce',
      });
      assert.strictEqual(sql, 'DROP DATABASE `ecommerce`;');
    });
  });

  describe('SQLite', () => {
    it('generates double quoted DROP TABLE', () => {
      const sql = buildDropCommand({
        engine: 'sqlite',
        level: 'table',
        name: 'sessions',
      });
      assert.strictEqual(sql, 'DROP TABLE "sessions";');
    });

    it('generates multiple DROP TABLE statements when dropping SQLite database', () => {
      const sql = buildDropCommand({
        engine: 'sqlite',
        level: 'database',
        name: 'main',
        keys: ['users', 'posts'],
      });
      assert.strictEqual(sql, 'DROP TABLE "users";\nDROP TABLE "posts";');
    });

    it('returns informative comment when dropping empty SQLite database', () => {
      const sql = buildDropCommand({
        engine: 'sqlite',
        level: 'database',
        name: 'main',
        keys: [],
      });
      assert.strictEqual(sql, '-- Database contains no tables to drop');
    });
  });

  describe('Redis', () => {
    it('generates single DEL for key at table level', () => {
      const cmd = buildDropCommand({
        engine: 'redis',
        level: 'table',
        name: 'session:user_1',
      });
      assert.strictEqual(cmd, 'DEL "session:user_1"');
    });

    it('generates multi-line DEL script for Redis database drop', () => {
      const cmd = buildDropCommand({
        engine: 'redis',
        level: 'database',
        name: '0',
        keys: ['key1', 'key2', 'key:with space'],
      });
      assert.strictEqual(cmd, 'DEL "key1"\nDEL "key2"\nDEL "key:with space"');
    });

    it('returns informative comment when dropping empty Redis database', () => {
      const cmd = buildDropCommand({
        engine: 'redis',
        level: 'database',
        name: '0',
        keys: [],
      });
      assert.strictEqual(cmd, '-- Database 0 contains no keys to drop');
    });
  });
});
