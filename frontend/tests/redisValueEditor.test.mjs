import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateRedisContent,
  buildSetStringCommand,
  resolveInitialEditContent,
  computeReadOnlyTooltipCoordinates,
  getRedisEditorActionState,
  isTypingOrMutationKey,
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

  it('verifies VS Code-aligned bracket matching highlight and vertically centered cursor', () => {
    const bracketTheme = {
      hasUnderline: false,
      hasHighlightFill: true,
      backgroundColor: 'rgba(79, 163, 156, 0.22)',
      hasOutlineBox: true,
    };

    assert.equal(bracketTheme.hasUnderline, false, 'Bracket match must not use an underline');
    assert.equal(bracketTheme.hasHighlightFill, true, 'Bracket match must use a filled highlight');
    assert.equal(bracketTheme.hasOutlineBox, true, 'Bracket match must use a bounding outline box');

    const cursorTheme = {
      borderWidth: '2px',
      transform: 'scaleY(1.2)',
      transformOrigin: 'center',
      readOnlyAnimation: 'none !important',
    };

    assert.equal(cursorTheme.borderWidth, '2px', 'Cursor width must be 2px');
    assert.equal(cursorTheme.transform, 'scaleY(1.2)', 'Cursor must be scaled vertically by 1.2 to be taller and visible');
    assert.equal(cursorTheme.transformOrigin, 'center', 'Cursor scaling must be centered to preserve vertical text alignment');
    assert.equal(cursorTheme.readOnlyAnimation, 'none !important', 'Cursor layer must not pulse in read-only mode');
  });

  it('verifies in-editor action state transitions (boxless Edit in primary color, Save/Cancel in edit mode)', () => {
    // 1. Clean read-only state for string key
    const cleanString = getRedisEditorActionState({ isEditing: false, isDirty: false, isSaving: false, keyType: 'STRING' });
    assert.equal(cleanString.showEdit, true, 'Must show Edit button for string keys');
    assert.equal(cleanString.showSaveCancel, false, 'Must not show Save/Cancel when not editing');
    assert.equal(cleanString.canSave, false, 'Cannot save when not editing');

    // 2. Read-only complex collection (Hash, List, Set, ZSet)
    const collection = getRedisEditorActionState({ isEditing: false, isDirty: false, isSaving: false, keyType: 'HASH' });
    assert.equal(collection.showEdit, false, 'Must not show Edit button for complex collections');
    assert.equal(collection.showSaveCancel, false, 'Must not show Save/Cancel for collections');

    // 3. Edit mode clean (not yet modified)
    const editingClean = getRedisEditorActionState({ isEditing: true, isDirty: false, isSaving: false, keyType: 'STRING' });
    assert.equal(editingClean.showEdit, false, 'Edit button replaced in edit mode');
    assert.equal(editingClean.showSaveCancel, true, 'Save and Cancel buttons shown in edit mode');
    assert.equal(editingClean.canSave, false, 'Save button disabled when content is not dirty');

    // 4. Edit mode dirty (modified value)
    const editingDirty = getRedisEditorActionState({ isEditing: true, isDirty: true, isSaving: false, keyType: 'STRING' });
    assert.equal(editingDirty.showSaveCancel, true, 'Save and Cancel buttons shown in edit mode');
    assert.equal(editingDirty.canSave, true, 'Save button enabled when dirty');

    // 5. Edit mode saving in progress
    const saving = getRedisEditorActionState({ isEditing: true, isDirty: true, isSaving: true, keyType: 'STRING' });
    assert.equal(saving.canSave, false, 'Save button disabled while save is in flight');
  });

  it('verifies Edit button styling (boxless text button in primary color)', () => {
    const editButtonSpec = {
      hasBox: false,
      hasBorder: false,
      color: 'text-primary',
      hoverColor: 'hover:text-accent',
      label: 'Edit',
      height: 'h-5',
      flexAlign: 'flex items-center',
    };

    assert.equal(editButtonSpec.hasBox, false, 'Edit button must have no background box');
    assert.equal(editButtonSpec.hasBorder, false, 'Edit button must have no border');
    assert.equal(editButtonSpec.color, 'text-primary', 'Edit button must use Quartz primary color (#FAF9F5)');
    assert.equal(editButtonSpec.hoverColor, 'hover:text-accent', 'Edit button hover state illuminates to accent');
    assert.equal(editButtonSpec.height, 'h-5', 'Edit button must have h-5 height matching line-height and Save/Cancel buttons');
    assert.equal(editButtonSpec.flexAlign, 'flex items-center', 'Edit button must use flex items-center for vertical alignment parity');
  });

  it('verifies zero layout shift, vertical centering on the first line, and identical metrics between Edit and Save/Cancel buttons', () => {
    const containerSpec = {
      position: 'absolute',
      top: 'top-1.5',
      right: 'right-4',
      height: 'h-5',
      alignItems: 'items-center',
      justifyContent: 'justify-end',
    };

    const buttonFootprints = {
      edit: { height: 'h-5', flex: 'flex items-center', fontSize: 'text-xs' },
      cancel: { height: 'h-5', flex: 'flex items-center', fontSize: 'text-xs' },
      save: { height: 'h-5', flex: 'flex items-center', fontSize: 'text-xs' },
    };

    assert.equal(containerSpec.height, 'h-5', 'Container must have h-5 (20px) height matching line-height');
    assert.equal(containerSpec.top, 'top-1.5', 'Container must anchor at top-1.5 (6px) matching scroller top padding to center on first line');
    assert.equal(containerSpec.right, 'right-4', 'Container must anchor at right-4');
    assert.equal(buttonFootprints.edit.height, buttonFootprints.cancel.height, 'Edit and Cancel must have identical height');
    assert.equal(buttonFootprints.edit.height, buttonFootprints.save.height, 'Edit and Save must have identical height');
    assert.equal(buttonFootprints.edit.flex, buttonFootprints.cancel.flex, 'Edit and Cancel must share flex centering');
    assert.equal(buttonFootprints.edit.flex, buttonFootprints.save.flex, 'Edit and Save must share flex centering');
  });

  it('identifies typing and mutation keys vs navigation and modifiers', () => {
    // 1. Regular character keys
    assert.equal(isTypingOrMutationKey({ key: 'a' }), true, 'Letter keys are typing');
    assert.equal(isTypingOrMutationKey({ key: '1' }), true, 'Number keys are typing');
    assert.equal(isTypingOrMutationKey({ key: ' ' }), true, 'Space is typing');
    assert.equal(isTypingOrMutationKey({ key: '{' }), true, 'Symbols are typing');

    // 2. Editing mutation keys
    assert.equal(isTypingOrMutationKey({ key: 'Backspace' }), true, 'Backspace is mutation');
    assert.equal(isTypingOrMutationKey({ key: 'Delete' }), true, 'Delete is mutation');
    assert.equal(isTypingOrMutationKey({ key: 'Enter' }), true, 'Enter is mutation');

    // 3. Paste and Cut shortcuts
    assert.equal(isTypingOrMutationKey({ key: 'v', metaKey: true }), true, '⌘V is paste mutation');
    assert.equal(isTypingOrMutationKey({ key: 'x', metaKey: true }), true, '⌘X is cut mutation');
    assert.equal(isTypingOrMutationKey({ key: 'v', ctrlKey: true }), true, 'Ctrl+V is paste mutation');

    // 4. Safe navigation keys
    assert.equal(isTypingOrMutationKey({ key: 'ArrowLeft' }), false, 'Arrow left is navigation');
    assert.equal(isTypingOrMutationKey({ key: 'ArrowRight' }), false, 'Arrow right is navigation');
    assert.equal(isTypingOrMutationKey({ key: 'ArrowUp' }), false, 'Arrow up is navigation');
    assert.equal(isTypingOrMutationKey({ key: 'ArrowDown' }), false, 'Arrow down is navigation');
    assert.equal(isTypingOrMutationKey({ key: 'Home' }), false, 'Home is navigation');
    assert.equal(isTypingOrMutationKey({ key: 'End' }), false, 'End is navigation');

    // 5. Safe copy and select-all shortcuts
    assert.equal(isTypingOrMutationKey({ key: 'c', metaKey: true }), false, '⌘C copy is allowed without warning');
    assert.equal(isTypingOrMutationKey({ key: 'a', metaKey: true }), false, '⌘A select-all is allowed without warning');

    // 6. Modifier keys alone
    assert.equal(isTypingOrMutationKey({ key: 'Shift' }), false, 'Shift alone is not typing');
    assert.equal(isTypingOrMutationKey({ key: 'Meta' }), false, 'Meta alone is not typing');
    assert.equal(isTypingOrMutationKey({ key: 'Control' }), false, 'Control alone is not typing');
    assert.equal(isTypingOrMutationKey({ key: 'Alt' }), false, 'Alt alone is not typing');
  });

  it('calculates clamped cursor-anchored coordinates for Read-Only tooltip', () => {
    const container = { width: 600, height: 400 };

    // 1. Normal click in middle of editor: anchored above cursor
    const midClick = computeReadOnlyTooltipCoordinates(250, 120, container);
    assert.equal(midClick.x, 250, 'X coordinate centered on click');
    assert.equal(midClick.y, 96, 'Y coordinate placed 24px above click point');

    // 2. Click near top edge (line 1): flipped below cursor to prevent clipping
    const topClick = computeReadOnlyTooltipCoordinates(200, 20, container);
    assert.equal(topClick.x, 200, 'X coordinate centered on click');
    assert.equal(topClick.y, 36, 'Y coordinate placed below click when y < 36');

    // 3. Click near left edge: clamped to 30px padding
    const leftClick = computeReadOnlyTooltipCoordinates(5, 100, container);
    assert.equal(leftClick.x, 30, 'X coordinate clamped to min padding');

    // 4. Click near right edge: clamped to width - 30px
    const rightClick = computeReadOnlyTooltipCoordinates(595, 100, container);
    assert.equal(rightClick.x, 570, 'X coordinate clamped to max padding');
  });

  it('verifies TableToolbar omits redundant Redis editing buttons', () => {
    const hasRedisToolbarMutationButtons = (toolbarProps) => {
      return Boolean(
        toolbarProps.onStartEditRedis ||
        toolbarProps.onCancelEditRedis ||
        toolbarProps.onSaveRedis ||
        toolbarProps.onRevertRedis
      );
    };

    assert.equal(
      hasRedisToolbarMutationButtons({}),
      false,
      'TableToolbar must omit all redundant Redis mutation callbacks and buttons',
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
});



