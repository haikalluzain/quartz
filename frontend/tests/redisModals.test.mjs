import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExpireCommand,
  buildRenameCommand,
  buildDeleteKeyCommand,
  buildNewKeyCommand,
  validateNewKeyParams,
} from '../src/utils/redisCommands.ts';

describe('Redis Lifecycle Command Generators', () => {
  it('generates EXPIRE command for positive TTL seconds', () => {
    const cmd = buildExpireCommand('session:1', 3600);
    assert.equal(cmd, 'EXPIRE "session:1" 3600');
  });

  it('generates PERSIST command for -1 TTL (remove expiration)', () => {
    const cmd = buildExpireCommand('session:1', -1);
    assert.equal(cmd, 'PERSIST "session:1"');
  });

  it('generates RENAME command with quoted identifiers', () => {
    const cmd = buildRenameCommand('old:key', 'new:key');
    assert.equal(cmd, 'RENAME "old:key" "new:key"');
  });

  it('generates DEL command for key deletion', () => {
    const cmd = buildDeleteKeyCommand('trash:key');
    assert.equal(cmd, 'DEL "trash:key"');
  });

  it('handles quotes and special characters in key names safely', () => {
    const cmd = buildRenameCommand('key "with" quotes', 'new "escaped" key');
    assert.equal(cmd, 'RENAME "key \\"with\\" quotes" "new \\"escaped\\" key"');
  });

  describe('buildNewKeyCommand', () => {
    it('generates SET command for string key without TTL', () => {
      const cmd = buildNewKeyCommand({
        key: 'user:100',
        type: 'string',
        value: '{"name": "Alice"}',
      });
      assert.equal(cmd, 'SET "user:100" "{\\"name\\": \\"Alice\\"}"');
    });

    it('generates SET command for string key with positive TTL pipeline', () => {
      const cmd = buildNewKeyCommand({
        key: 'cache:session',
        type: 'string',
        value: 'active',
        ttl: 3600,
      });
      assert.equal(cmd, 'SET "cache:session" "active"\nEXPIRE "cache:session" 3600');
    });

    it('generates HSET command for hash key with field and value', () => {
      const cmd = buildNewKeyCommand({
        key: 'profile:user',
        type: 'hash',
        field: 'email',
        value: 'alice@example.com',
      });
      assert.equal(cmd, 'HSET "profile:user" "email" "alice@example.com"');
    });

    it('generates RPUSH command for list key', () => {
      const cmd = buildNewKeyCommand({
        key: 'queue:tasks',
        type: 'list',
        value: 'task_1',
        ttl: 60,
      });
      assert.equal(cmd, 'RPUSH "queue:tasks" "task_1"\nEXPIRE "queue:tasks" 60');
    });

    it('generates SADD command for set key', () => {
      const cmd = buildNewKeyCommand({
        key: 'tags:post_1',
        type: 'set',
        value: 'tech',
      });
      assert.equal(cmd, 'SADD "tags:post_1" "tech"');
    });

    it('generates ZADD command for sorted set key with score', () => {
      const cmd = buildNewKeyCommand({
        key: 'leaderboard',
        type: 'zset',
        score: 1500.5,
        value: 'player_one',
      });
      assert.equal(cmd, 'ZADD "leaderboard" 1500.5 "player_one"');
    });

    it('properly escapes quotes, backslashes and special characters across arguments', () => {
      const cmd = buildNewKeyCommand({
        key: 'path\\to"key"',
        type: 'hash',
        field: 'my"field\\name',
        value: 'my"value\\with"quotes',
      });
      assert.equal(
        cmd,
        'HSET "path\\\\to\\"key\\"" "my\\"field\\\\name" "my\\"value\\\\with\\"quotes"',
      );
    });
  });

  describe('validateNewKeyParams', () => {
    it('rejects empty or whitespace-only key names', () => {
      const res1 = validateNewKeyParams({ key: '', type: 'string', value: '' });
      assert.equal(res1.isValid, false);
      assert.equal(res1.error, 'Key name cannot be empty');

      const res2 = validateNewKeyParams({ key: '   ', type: 'string', value: 'hello' });
      assert.equal(res2.isValid, false);
      assert.equal(res2.error, 'Key name cannot be empty');
    });

    it('rejects empty hash field names', () => {
      const res = validateNewKeyParams({ key: 'myhash', type: 'hash', field: '', value: 'val' });
      assert.equal(res.isValid, false);
      assert.equal(res.error, 'Hash field name cannot be empty');
    });

    it('rejects invalid or non-numeric zset scores', () => {
      const res = validateNewKeyParams({
        key: 'myzset',
        type: 'zset',
        score: NaN,
        value: 'val',
      });
      assert.equal(res.isValid, false);
      assert.equal(res.error, 'Sorted set member score must be a valid number');
    });

    it('accepts valid parameters for all types', () => {
      assert.equal(validateNewKeyParams({ key: 'k1', type: 'string', value: '' }).isValid, true);
      assert.equal(validateNewKeyParams({ key: 'k2', type: 'hash', field: 'f', value: 'v' }).isValid, true);
      assert.equal(validateNewKeyParams({ key: 'k3', type: 'list', value: 'v' }).isValid, true);
      assert.equal(validateNewKeyParams({ key: 'k4', type: 'set', value: 'v' }).isValid, true);
      assert.equal(validateNewKeyParams({ key: 'k5', type: 'zset', score: 0, value: 'v' }).isValid, true);
    });
  });
});
