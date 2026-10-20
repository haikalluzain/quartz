import {
  type Extension,
  type Range,
  RangeSet,
} from '@codemirror/state';
import {
  EditorView,
  ViewPlugin,
  ViewUpdate,
  Decoration,
  type DecorationSet,
  GutterMarker,
  gutterLineClass,
} from '@codemirror/view';

export interface ActiveLineHighlightCondition {
  isFocused: boolean;
  readOnly: boolean;
  isMultiLineSelection: boolean;
}

export function shouldRenderActiveLineHighlight(cond: ActiveLineHighlightCondition): boolean {
  return cond.isFocused && !cond.readOnly && !cond.isMultiLineSelection;
}

export function isMultiLineSelection(
  doc: { lineAt: (pos: number) => { number: number } },
  selection: { from: number; to: number; empty?: boolean }
): boolean {
  if (selection.empty || selection.from === selection.to) {
    return false;
  }
  const fromLine = doc.lineAt(selection.from).number;
  const toLine = doc.lineAt(selection.to).number;
  return fromLine !== toLine;
}

export const ACTIVE_LINE_THEME_TOKENS = {
  activeLineBackground: 'rgba(255, 255, 255, 0.035)',
  activeGutterColor: '#FAF9F5',
  inactiveGutterColor: '#78756D',
};

export function getActiveLineThemeTokens() {
  return ACTIVE_LINE_THEME_TOKENS;
}

const activeLineDeco = Decoration.line({ class: 'cm-activeLine' });

class ActiveLineGutterMarker extends GutterMarker {
  elementClass = 'cm-activeLineGutter';
}

const activeLineGutterMarkerInstance = new ActiveLineGutterMarker();

/**
 * Custom CodeMirror 6 Active Line Highlighter.
 * - Suppressed when multi-line selection is active.
 * - Decorated with .cm-activeLine so theme can control focus visibility.
 */
export const activeLineHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = this.getDeco(view);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet) {
        this.decorations = this.getDeco(update.view);
      }
    }

    getDeco(view: EditorView): DecorationSet {
      if (view.state.selection.ranges.some((r) => isMultiLineSelection(view.state.doc, r))) {
        return Decoration.none;
      }

      let lastLineStart = -1;
      const deco: Range<Decoration>[] = [];
      for (const r of view.state.selection.ranges) {
        const line = view.lineBlockAt(r.head);
        if (line.from > lastLineStart) {
          deco.push(activeLineDeco.range(line.from));
          lastLineStart = line.from;
        }
      }
      return Decoration.set(deco);
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

/**
 * Custom CodeMirror 6 Active Line Gutter Highlighter.
 * - Suppressed when multi-line selection is active.
 * - Adds .cm-activeLineGutter class to active line number.
 */
export const activeLineGutterHighlighter = gutterLineClass.compute(
  ['selection'],
  (state) => {
    if (state.selection.ranges.some((r) => isMultiLineSelection(state.doc, r))) {
      return RangeSet.empty;
    }

    const marks: Range<GutterMarker>[] = [];
    let last = -1;
    for (const range of state.selection.ranges) {
      const linePos = state.doc.lineAt(range.head).from;
      if (linePos > last) {
        last = linePos;
        marks.push(activeLineGutterMarkerInstance.range(linePos));
      }
    }
    return RangeSet.of(marks);
  }
);

/**
 * Combined active line extensions for editable CodeMirror instances.
 */
export function activeLineExtensions(): Extension[] {
  return [activeLineHighlighter, activeLineGutterHighlighter];
}
