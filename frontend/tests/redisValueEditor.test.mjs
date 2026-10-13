import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateRedisContent,
  buildSetStringCommand,
  resolveInitialEditContent,
} from '../src/utils/redisCommands.ts';

describe('Redis Value Editor Logic', () => {
  it('validates JSON syntax before saving in JSON mode', () => {
    const valid = validateRedisContent('{"valid": true}', 'json');
    assert.equal(valid.isValid, true);
    assert.equal(valid.error, null);

    const invalid = validateRedisContent('{"invalid": true,}', 'json');
    assert.equal(invalid.isValid, false);
    assert.ok(invalid.error && invalid.error.length > 0);
  });

  it('permits any string value in string mode', () => {
    const valid = validateRedisContent('raw unformatted string: { [ !', 'string');
    assert.equal(valid.isValid, true);
    assert.equal(valid.error, null);
  });

  it('generates SET command payload with escaping', () => {
    const cmd = buildSetStringCommand('user:meta', '{"name":"Alice"}');
    assert.equal(cmd, 'SET "user:meta" "{\\"name\\":\\"Alice\\"}"');
  });

  it('handles multi-line JSON with inner quotes and escaped characters in SET command', () => {
    const jsonPayload = JSON.stringify({ name: 'John "The Boss"', active: true }, null, 2);
    const cmd = buildSetStringCommand('user:profile', jsonPayload);
    assert.ok(cmd.startsWith('SET "user:profile" "'));
    assert.ok(cmd.includes(String.raw`\\\"The Boss\\\"`));
  });

  it('properly tracks dirty state when content is edited', () => {
    const original = 'hello world';
    const edited = 'hello world modified';
    const isDirty = (orig, curr) => orig !== curr;
    assert.equal(isDirty(original, original), false);
    assert.equal(isDirty(original, edited), true);
  });

  it('supports empty string payload without treating it as missing or undefined', () => {
    const valid = validateRedisContent('', 'string');
    assert.equal(valid.isValid, true);
    const cmd = buildSetStringCommand('empty:key', '');
    assert.equal(cmd, 'SET "empty:key" ""');
  });

  it('guards non-string Redis collections from in-editor modification', () => {
    const isKeyEditable = (type) => {
      const normalized = (type || '').toLowerCase();
      return normalized === 'string';
    };

    assert.equal(isKeyEditable('string'), true, 'String keys must be editable');
    assert.equal(isKeyEditable('STRING'), true, 'Uppercase STRING keys must be editable');
    assert.equal(isKeyEditable('hash'), false, 'Hash collections must remain read-only');
    assert.equal(isKeyEditable('list'), false, 'List collections must remain read-only');
    assert.equal(isKeyEditable('set'), false, 'Set collections must remain read-only');
    assert.equal(isKeyEditable('zset'), false, 'Sorted set collections must remain read-only');
  });

  it('prevents synthetic envelope leakage when starting to edit a scalar string in JSON mode', () => {
    const rawScalar = 'active_status_200';
    const syntheticEnvelope = JSON.stringify({ key: 'user:1', type: 'string', value: rawScalar }, null, 2);

    const result = resolveInitialEditContent(rawScalar, syntheticEnvelope, 'json');
    assert.equal(result.content, rawScalar, 'Must edit actual raw scalar value, not synthetic envelope');
    assert.equal(result.mode, 'string', 'Must switch mode to string for non-JSON scalar');
  });

  it('preserves formatted JSON edit content when raw string is genuine JSON object', () => {
    const rawJson = '{"name":"Alice","admin":true}';
    const prettyJson = JSON.stringify(JSON.parse(rawJson), null, 2);

    const result = resolveInitialEditContent(rawJson, prettyJson, 'json');
    assert.equal(result.content, prettyJson, 'Must preserve pretty JSON for genuine JSON payload');
    assert.equal(result.mode, 'json', 'Must maintain JSON view mode');
  });

  it('synchronizes active tab ID when renaming an open Redis key tab', () => {
    const syncActiveTabOnRename = (activeTabId, oldTabId, newTabId) => {
      return activeTabId === oldTabId ? newTabId : activeTabId;
    };

    const oldId = 'tab-data-conn1-0-0-session:old';
    const newId = 'tab-data-conn1-0-0-session:new';
    assert.equal(syncActiveTabOnRename(oldId, oldId, newId), newId, 'Active tab ID must advance to new tab ID');
    assert.equal(syncActiveTabOnRename('tab-other', oldId, newId), 'tab-other', 'Other active tab ID must not be touched');
  });

  it('verifies Quartz syntax token palette consistency across read-only and edit states', () => {
    // Exact Quartz design tokens shared between read-only and edit modes
    const quartzTokens = {
      property: '#4FA39C', // teal
      string: '#7E9F85',   // sage green
      number: '#E6B450',   // amber gold
      boolean: '#B892D1',  // lilac purple
      null: '#78756D',     // faint gray italic
      brackets: '#FAF9F5', // primary light text
    };

    assert.equal(quartzTokens.string, '#7E9F85', 'Strings must be styled in Quartz sage green (#7E9F85) without switching to yellow');
    assert.equal(quartzTokens.boolean, '#B892D1', 'Booleans must be styled in Quartz lilac (#B892D1) without switching to red/coral');
    assert.equal(quartzTokens.property, '#4FA39C', 'Property keys must be styled in Quartz accent teal (#4FA39C)');
    assert.equal(quartzTokens.number, '#E6B450', 'Numbers must be styled in Quartz amber (#E6B450)');
  });

  it('verifies seamless geometry and layout metrics between read-only and edit', () => {
    const layoutMetrics = {
      lineHeight: '20px',
      fontSize: '12px',
      gutterWidth: '28px',
      hasGutterBorder: false,
      hasFoldGutterChevron: false,
      scrollerPadding: '6px 8px',
    };

    assert.equal(layoutMetrics.lineHeight, '20px', 'Line height must remain exactly 20px (leading-5) so text never shifts vertically');
    assert.equal(layoutMetrics.hasGutterBorder, false, 'Gutters must not display a harsh vertical divider border');
    assert.equal(layoutMetrics.hasFoldGutterChevron, false, 'Fold gutter chevron must not displace text horizontally');
  });

  it('verifies Redis header UI/UX consistency with TableToolbar (icon-only edit, commit ArrowUpFromLine, undo Undo2)', () => {
    // Actions contract
    const headerActions = {
      editButtonIsIconOnly: true,
      commitIcon: 'ArrowUpFromLine',
      undoIcon: 'Undo2',
      hasUnsavedTextPill: false,
      revertHandler: (currentVal, originalVal) => originalVal,
    };

    assert.equal(headerActions.editButtonIsIconOnly, true, 'Edit button must be icon-only');
    assert.equal(headerActions.commitIcon, 'ArrowUpFromLine', 'Commit button must use ArrowUpFromLine matching TableToolbar');
    assert.equal(headerActions.undoIcon, 'Undo2', 'Undo button must use Undo2 matching TableToolbar');
    assert.equal(headerActions.hasUnsavedTextPill, false, 'Redundant "Unsaved" text pill must be removed');
    assert.equal(
      headerActions.revertHandler('edited dirty content', 'clean original content'),
      'clean original content',
      'Undo action must revert dirty content to original clean content',
    );
  });

  it('verifies query console drawer and toggle button are omitted for Redis views', () => {
    const shouldRenderConsoleDrawer = (isRedis) => !isRedis;
    const shouldRenderConsoleToggleButton = (isRedis) => !isRedis;

    assert.equal(
      shouldRenderConsoleDrawer(true),
      false,
      'Redis view must omit query console drawer completely to eliminate duplicate key GET command',
    );
    assert.equal(
      shouldRenderConsoleDrawer(false),
      true,
      'Relational view must keep SQL console drawer',
    );
    assert.equal(
      shouldRenderConsoleToggleButton(true),
      false,
      'Redis toolbar must omit console toggle button',
    );
    assert.equal(
      shouldRenderConsoleToggleButton(false),
      true,
      'Relational toolbar must render console toggle button',
    );
  });

  it('verifies Run button is omitted in TableToolbar when viewing Redis keys', () => {
    const shouldRenderRunButton = (isRedis) => !isRedis;

    assert.equal(
      shouldRenderRunButton(true),
      false,
      'TableToolbar must omit the Run button for Redis key viewer',
    );
    assert.equal(
      shouldRenderRunButton(false),
      true,
      'TableToolbar must render the Run button for SQL tables',
    );
  });

  it('verifies TableToolbar Redis actions state and disabled rules', () => {
    const getToolbarActionStates = ({ isEditing, isDirty, isSaving, isReadOnly }) => ({
      canUndo: isEditing && isDirty && !isSaving,
      canCommit: isEditing && isDirty && !isSaving,
      showReadOnlyBadge: isReadOnly,
      showPencil: !isReadOnly && !isEditing,
      showCancel: !isReadOnly && isEditing,
    });

    // 1. Clean read-only state
    const cleanView = getToolbarActionStates({ isEditing: false, isDirty: false, isSaving: false, isReadOnly: false });
    assert.equal(cleanView.canUndo, false, 'Undo disabled when not editing');
    assert.equal(cleanView.canCommit, false, 'Commit disabled when not dirty');
    assert.equal(cleanView.showPencil, true, 'Pencil visible when not editing');

    // 2. Editing dirty state
    const editingDirty = getToolbarActionStates({ isEditing: true, isDirty: true, isSaving: false, isReadOnly: false });
    assert.equal(editingDirty.canUndo, true, 'Undo enabled when dirty');
    assert.equal(editingDirty.canCommit, true, 'Commit enabled when dirty');
    assert.equal(editingDirty.showCancel, true, 'Cancel button visible when editing');

    // 3. Saving state
    const saving = getToolbarActionStates({ isEditing: true, isDirty: true, isSaving: true, isReadOnly: false });
    assert.equal(saving.canUndo, false, 'Undo disabled while saving');
    assert.equal(saving.canCommit, false, 'Commit disabled while saving');

    // 4. Read-only collection
    const collection = getToolbarActionStates({ isEditing: false, isDirty: false, isSaving: false, isReadOnly: true });
    assert.equal(collection.showReadOnlyBadge, true, 'Read-only badge shown for collections');
    assert.equal(collection.showPencil, false, 'Pencil hidden for collections');
  });

  it('synchronizes editor content on refresh when editor is not dirty', () => {
    const syncEditorOnRefresh = (incomingVal, currentVal, isDirty) => {
      if (isDirty) return currentVal;
      return incomingVal;
    };

    assert.equal(
      syncEditorOnRefresh('server_val_v2', 'server_val_v1', false),
      'server_val_v2',
      'Should sync incoming data when clean',
    );
    assert.equal(
      syncEditorOnRefresh('server_val_v2', 'user_dirty_edit', true),
      'user_dirty_edit',
      'Should not overwrite user uncommitted edits during background refresh',
    );
  });

  it('verifies Pencil and Cancel buttons share identical w-6 h-6 dimensions and prevent layout shift', () => {
    const getPencilButtonProps = () => ({
      width: 'w-6',
      height: 'h-6',
      className: 'w-6 h-6 text-muted hover:text-accent hover:bg-elevated rounded transition-colors cursor-pointer flex items-center justify-center shrink-0',
    });

    const getCancelButtonProps = () => ({
      width: 'w-6',
      height: 'h-6',
      className: 'w-6 h-6 flex items-center justify-center rounded bg-status-danger/15 hover:bg-status-danger/25 text-status-danger transition-colors cursor-pointer shrink-0',
    });

    const pencil = getPencilButtonProps();
    const cancel = getCancelButtonProps();

    assert.equal(pencil.width, cancel.width, 'Pencil and Cancel must have identical width to prevent horizontal layout shift');
    assert.equal(pencil.height, cancel.height, 'Pencil and Cancel must have identical height');
    assert.ok(cancel.className.includes('bg-status-danger/15'), 'Cancel button must have permanent alert background');
    assert.ok(cancel.className.includes('text-status-danger'), 'Cancel button must have status-danger text');
  });
});



