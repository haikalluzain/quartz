import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldRenderActiveLineHighlight,
  isMultiLineSelection,
  getActiveLineThemeTokens,
} from '../src/utils/editorActiveLine.ts';

describe('Editor Active Line Highlighting (VS Code Style)', () => {
  it('enables line highlight only when focused, editable, and single-line/collapsed selection', () => {
    // 1. Focused and editable, no selection (collapsed cursor)
    assert.equal(
      shouldRenderActiveLineHighlight({
        isFocused: true,
        readOnly: false,
        isMultiLineSelection: false,
      }),
      true,
      'Active line highlight must be enabled when focused and editable with single line cursor'
    );

    // 2. Focused and editable, single-line selection (e.g. selecting a word)
    assert.equal(
      shouldRenderActiveLineHighlight({
        isFocused: true,
        readOnly: false,
        isMultiLineSelection: false,
      }),
      true,
      'Active line highlight remains on when selecting within a single line'
    );
  });

  it('suppresses line highlight when editor loses focus', () => {
    assert.equal(
      shouldRenderActiveLineHighlight({
        isFocused: false,
        readOnly: false,
        isMultiLineSelection: false,
      }),
      false,
      'Active line highlight must disappear when editor loses focus'
    );
  });

  it('suppresses line highlight when editor is in read-only mode', () => {
    assert.equal(
      shouldRenderActiveLineHighlight({
        isFocused: true,
        readOnly: true,
        isMultiLineSelection: false,
      }),
      false,
      'Active line highlight must remain off in read-only mode'
    );
  });

  it('suppresses line highlight when multi-line text is selected', () => {
    assert.equal(
      shouldRenderActiveLineHighlight({
        isFocused: true,
        readOnly: false,
        isMultiLineSelection: true,
      }),
      false,
      'Active line highlight must be suppressed during multi-line selection'
    );
  });

  it('accurately identifies multi-line selection ranges', () => {
    // Mock doc with lineAt
    const mockDoc = {
      lineAt: (pos) => {
        if (pos < 10) return { number: 1 };
        if (pos < 20) return { number: 2 };
        return { number: 3 };
      },
    };

    // Collapsed cursor on line 1
    assert.equal(
      isMultiLineSelection(mockDoc, { from: 5, to: 5, empty: true }),
      false,
      'Collapsed cursor is not multi-line'
    );

    // Selection entirely within line 1
    assert.equal(
      isMultiLineSelection(mockDoc, { from: 2, to: 8, empty: false }),
      false,
      'Selection within line 1 is not multi-line'
    );

    // Selection spanning line 1 to line 2
    assert.equal(
      isMultiLineSelection(mockDoc, { from: 5, to: 15, empty: false }),
      true,
      'Selection from line 1 to line 2 is multi-line'
    );
  });

  it('provides exact VS Code theme tokens for active line and gutter highlight', () => {
    const tokens = getActiveLineThemeTokens();

    assert.equal(
      tokens.activeLineBackground,
      'rgba(255, 255, 255, 0.035)',
      'Active line background must use subtle 3.5% white translucent tint'
    );
    assert.equal(
      tokens.activeGutterColor,
      '#FAF9F5',
      'Active gutter line number must illuminate to Quartz primary text color (#FAF9F5)'
    );
    assert.equal(
      tokens.inactiveGutterColor,
      '#78756D',
      'Inactive gutter line numbers must remain muted (#78756D)'
    );
  });
});
