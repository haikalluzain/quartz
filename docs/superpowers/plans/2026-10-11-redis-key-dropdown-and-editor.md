# Redis Key Context Menu & In-Editor Value Modification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a Redis-native right-click context menu for keys in the sidebar (Open, Edit, Copy, Set TTL, Rename, Delete) and an interactive in-editor value modification workflow in `TableView` for string/JSON keys (read-only by default with an edit toggle, pre-save JSON validation, and ⌘S save).

**Architecture:** 
1. Harden Redis CLI argument parser in Go to support escaped quotes (`\"`) and backslashes for large JSON strings.
2. Branch the sidebar context menu to supply `buildRedisKeyContextMenu` for Redis keys instead of SQL relational table actions.
3. Add lifecycle modals for Redis keys: Set TTL (with presets/persist), Rename Key, and Delete Key.
4. Upgrade `TableView` Redis viewer to support toggleable Edit Mode for `STRING` keys with pre-save JSON validation, dirty tracking, and `⌘S` save dispatching `SET <key> <val>`.

**Tech Stack:** Go (go-redis), React 18, TypeScript, Tailwind CSS, `@codemirror` / Lucide icons, Wails v3 IPC.

**Spec:** Designed based on user requirements: read-only by default with explicit edit toggle, limited to String/JSON keys for in-editor edits, and dedicated right-click actions.

## Global Constraints

- Always use `pnpm` exclusively (never `npm`).
- Read-only by default for Redis key viewers; in-editor editing is activated via an explicit "Edit" button or context menu action.
- Only `STRING` / JSON keys support in-editor modification; non-string collections (`HASH`, `LIST`, `SET`, `ZSET`) remain read-only in the editor.
- Preserve zero-flicker design system aesthetics, compact theme tokens, and native macOS pasteboard IPC via `copyToClipboard`.

## Review Focus

1. **Escaped quotes in JSON values**: Ensure `parseRedisCommandLine` does not break on `{\"key\": \"hello \\\"world\\\"\"}`.
2. **Malformed JSON on save**: In JSON view mode, hitting save must reject malformed JSON and flag the syntax error before sending invalid data to Redis.
3. **Concurrent key deletion or rename**: Renaming or deleting a key from the sidebar must synchronize open tabs and active selections.
4. **Empty strings and zero values**: Ensure editing a key to `""` (empty string) saves cleanly without being rejected as undefined/null.
5. **Non-string type guard**: When a user selects a Hash or Set key, the "Edit" button must be disabled or hidden with a clear "Read-only collection" badge.

---

### Task 1: Backend CLI Parser Hardening for Escaped Quotes & Commands

**Files:**
- Modify: `internal/driver/redis/engine.go:287-320`
- Test: `internal/driver/redis/engine_test.go`

**Interfaces:**
- Consumes: Raw Redis command strings from `ExecuteQuery`
- Produces: Correctly parsed token arrays `[]string` preserving quotes and escaped sequences

- [ ] **Step 1: Write failing test in `engine_test.go` for escaped quotes in `parseRedisCommandLine`**

```go
func TestParseRedisCommandLineWithEscapedQuotes(t *testing.T) {
	input := `SET "user:profile" "{\"name\":\"John \\\"The Boss\\\"\",\"active\":true}"`
	args := parseRedisCommandLine(input)
	if len(args) != 3 {
		t.Fatalf("expected 3 arguments, got %d: %v", len(args), args)
	}
	if args[0] != "SET" {
		t.Errorf("expected command 'SET', got %q", args[0])
	}
	if args[1] != "user:profile" {
		t.Errorf("expected key 'user:profile', got %q", args[1])
	}
	expectedJSON := `{"name":"John \"The Boss\"","active":true}`
	if args[2] != expectedJSON {
		t.Errorf("expected JSON payload %q, got %q", expectedJSON, args[2])
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test -v ./internal/driver/redis -run TestParseRedisCommandLineWithEscapedQuotes`
Expected: FAIL due to quote termination on inner quote.

- [ ] **Step 3: Implement escape handling in `parseRedisCommandLine` in `engine.go`**

Update `parseRedisCommandLine` to track `escaped := false`, preserving characters following `\` and resetting `escaped = false`.

- [ ] **Step 4: Run test to verify it passes**

Run: `go test -v ./internal/driver/redis -run TestParseRedisCommandLineWithEscapedQuotes`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add internal/driver/redis/engine.go internal/driver/redis/engine_test.go
git commit -m "fix(driver/redis): handle escaped quotes and slashes in command line parser"
```

---

### Task 2: Redis-Native Context Menu in Sidebar

**Files:**
- Modify: `frontend/src/components/sidebar/contextMenus.tsx`
- Modify: `frontend/src/components/Sidebar.tsx`
- Test: `frontend/tests/sidebarCatalogHierarchy.test.mjs`

**Interfaces:**
- Consumes: `TableMenuOptions` with `source.config.engine === "redis"`
- Produces: `buildRedisKeyContextMenu` returning Redis-specific actions (Open, Edit, Copy Name, Copy Value, Set TTL, Rename, CLI Console, Delete)

- [ ] **Step 1: Write failing test in `sidebarCatalogHierarchy.test.mjs` for Redis key context menu actions**

```javascript
it('builds Redis-specific context menu with key lifecycle actions instead of SQL table actions', () => {
  const menuItems = buildRedisKeyContextMenu({
    keyName: 'session:user_1',
    dbName: '0',
    keyType: 'string',
  });
  const labels = menuItems.filter(i => !i.divider).map(i => i.label);
  assert.ok(labels.includes('Open Key'), 'Must contain Open Key');
  assert.ok(labels.includes('Edit Value'), 'Must contain Edit Value');
  assert.ok(labels.includes('Copy Key Name'), 'Must contain Copy Key Name');
  assert.ok(labels.includes('Set TTL...'), 'Must contain Set TTL');
  assert.ok(labels.includes('Rename Key...'), 'Must contain Rename Key');
  assert.ok(labels.includes('New CLI Console'), 'Must contain New CLI Console');
  assert.ok(labels.includes('Delete Key...'), 'Must contain Delete Key');
  assert.ok(!labels.includes('Select First 1,000 Rows'), 'Must not contain SQL table actions');
  assert.ok(!labels.includes('Truncate Table...'), 'Must not contain Truncate Table');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test frontend/tests/sidebarCatalogHierarchy.test.mjs`
Expected: FAIL with `buildRedisKeyContextMenu` is not defined.

- [ ] **Step 3: Implement `buildRedisKeyContextMenu` in `contextMenus.tsx` and wire in `Sidebar.tsx`**

- In `contextMenus.tsx`, export `buildRedisKeyContextMenu`:
  - `Open Key` -> triggers `onQueryTable`
  - `Edit Value` -> triggers `onSelectTable` with `{ initialEdit: true }`
  - `Copy Key Name` -> calls `copyToClipboard(keyName)`
  - `Set TTL...` -> triggers `onRequestSetTtl(sourceId, dbName, keyName)`
  - `Rename Key...` -> triggers `onRequestRenameKey(sourceId, dbName, keyName)`
  - `New CLI Console` -> triggers `onNewConsoleTab`
  - `Delete Key...` -> triggers `onRequestDeleteKey(sourceId, dbName, keyName)`
- In `Sidebar.tsx` `handleTableContextMenu`:
  If `source?.config?.engine?.toLowerCase().includes("redis")`, call `buildRedisKeyContextMenu`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test frontend/tests/sidebarCatalogHierarchy.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/sidebar/contextMenus.tsx frontend/src/components/Sidebar.tsx frontend/tests/sidebarCatalogHierarchy.test.mjs
git commit -m "feat(sidebar): add Redis-native key context menu with lifecycle actions"
```

---

### Task 3: Key Lifecycle Modals (Set TTL, Rename Key, Delete Confirmation)

**Files:**
- Create: `frontend/src/components/redis/RedisTtlModal.tsx`
- Create: `frontend/src/components/redis/RedisRenameModal.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/components/Sidebar.tsx`
- Test: `frontend/tests/redisModals.test.mjs`

**Interfaces:**
- Consumes: Active connection ID, database name, target key name, current TTL
- Produces: Executed `EXPIRE`/`PERSIST`, `RENAME`, and `DEL` commands via `ExecuteQueryForDatabase`

- [ ] **Step 1: Write failing test in `redisModals.test.mjs` for TTL and Rename command generation**

```javascript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test frontend/tests/redisModals.test.mjs`
Expected: FAIL with module/command generator not found.

- [ ] **Step 3: Implement `RedisTtlModal.tsx`, `RedisRenameModal.tsx`, command helpers, and wire into `App.tsx`**

- Create `frontend/src/utils/redisCommands.ts` with `buildExpireCommand`, `buildRenameCommand`, `buildDeleteKeyCommand`.
- Implement `RedisTtlModal` with preset buttons (60s, 5m, 1h, 1d, Persist) and custom second input.
- Implement `RedisRenameModal` with autofocus input, enter-to-submit, validation preventing identical names.
- Wire deletion confirmation to existing `ConfirmModal` with `DEL "<key>"` preview.
- Refresh sidebar key catalog on completion of any mutation.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test frontend/tests/redisModals.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/utils/redisCommands.ts frontend/src/components/redis/ frontend/src/App.tsx frontend/src/components/Sidebar.tsx frontend/tests/redisModals.test.mjs
git commit -m "feat(redis): add TTL modal, rename key modal, and delete confirmation dialog"
```

---

### Task 4: Interactive In-Editor Value Modification in TableView

**Files:**
- Modify: `frontend/src/components/TableView.tsx`
- Test: `frontend/tests/redisValueEditor.test.mjs`

**Interfaces:**
- Consumes: `redisData` (`jsonString`, `rawString`, `type`), `table` (key name), `database`
- Produces: Interactive editor mode, pre-save JSON validator, dirty state indicator, save execution via `ExecuteQueryForDatabase`

- [ ] **Step 1: Write failing test in `redisValueEditor.test.mjs` for JSON validator and dirty state logic**

```javascript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('Redis Value Editor Logic', () => {
  it('validates JSON syntax before saving in JSON mode', () => {
    const valid = validateRedisContent('{"valid": true}', 'json');
    assert.equal(valid.isValid, true);
    assert.equal(valid.error, null);

    const invalid = validateRedisContent('{"invalid": true,}', 'json');
    assert.equal(invalid.isValid, false);
    assert.ok(invalid.error.length > 0);
  });

  it('permits any string value in string mode', () => {
    const valid = validateRedisContent('raw unformatted string: { [ !', 'string');
    assert.equal(valid.isValid, true);
  });

  it('generates SET command payload with escaping', () => {
    const cmd = buildSetStringCommand('user:meta', '{"name":"Alice"}');
    assert.equal(cmd, 'SET "user:meta" "{\\"name\\":\\"Alice\\"}"');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test frontend/tests/redisValueEditor.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement Editor in `TableView.tsx`**

- Add state: `isEditing` (boolean, defaults to `false`), `editedContent` (string), `isDirty` (boolean), `validationError` (string | null).
- In key metadata header:
  - If `keyTypeDisplay === "STRING"`:
    - When not editing: render an `"Edit"` button (`<Pencil className="w-3.5 h-3.5" /> Edit`) next to the view mode dropdown.
    - When editing: render `"Save Changes"` (`<Save className="w-3.5 h-3.5" /> Save (⌘S)`) with amber dirty indicator, and `"Cancel"` (`<X className="w-3.5 h-3.5" />`).
    - If `keyTypeDisplay !== "STRING"`: render `"READ ONLY COLLECTION"` badge (editing disabled for non-string keys).
- Replace static viewer `div` with an editable textarea / CodeMirror instance when `isEditing === true`.
- Implement `handleSaveContent`:
  - If `redisViewMode === "json"`, validate `JSON.parse(editedContent)`. If invalid, show banner error and abort.
  - Dispatch `SET "<table/key>" "<escapedContent>"` via `onExecuteQuery`.
  - Update local state, show `<Check>` confirmation, flip `isDirty = false` and `isEditing = false`.
- Bind `⌘S` / `Ctrl+S` inside editor container to trigger `handleSaveContent`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test frontend/tests/redisValueEditor.test.mjs`
Expected: PASS

- [ ] **Step 5: Run full frontend and backend regression test suites**

Run: `pnpm test && pnpm run build && go test -v ./internal/driver/redis/...`
Expected: All tests pass, 0 type errors.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/TableView.tsx frontend/src/utils/redisCommands.ts frontend/tests/redisValueEditor.test.mjs
git commit -m "feat(viewer): implement interactive in-editor modification for Redis string and JSON keys"
```
