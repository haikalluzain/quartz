import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExpireCommand,
  buildRenameCommand,
  buildDeleteKeyCommand,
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
});
