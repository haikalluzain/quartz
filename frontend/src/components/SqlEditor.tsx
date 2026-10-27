import React, { useEffect, useRef } from 'react';
import { EditorState, Compartment, StateField, RangeSet, RangeSetBuilder } from '@codemirror/state';
import {
  EditorView,
  keymap,
  placeholder as cmPlaceholder,
  gutter,
  GutterMarker,
  highlightActiveLine,
  highlightActiveLineGutter,
} from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { sql, PostgreSQL, MySQL, SQLite, StandardSQL } from '@codemirror/lang-sql';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { indentWithTab } from '@codemirror/commands';
import { startCompletion } from '@codemirror/autocomplete';
import {
  getTargetSql,
  parseSqlStatements,
  TargetSqlResult,
} from '../utils/sqlStatementParser';
import { createContextAwareCompletionSource } from '../utils/sqlContextScanner';
import { activeLineExtensions } from '../utils/editorActiveLine';
import {
  editorSearchExtensions,
  openEditorSearch,
  closeEditorSearch,
} from '../utils/editorSearch';

// Extract default active line extensions from basicSetup so our focus-gated,
// multi-line-suppressed active line extensions take precedence without duplication.
const defaultActiveLine = highlightActiveLine();
const defaultActiveLineGutter = highlightActiveLineGutter();
const basicSetupWithoutActiveLine = (basicSetup as any[]).filter(
  (ext) => ext !== defaultActiveLine && ext !== defaultActiveLineGutter
);

// Quartz Theme Specification
const quartzTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      width: '100%',
      fontSize: '13px',
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
      backgroundColor: '#141413',
      color: '#FAF9F5',
      margin: 0,
      padding: 0,
    },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: 'inherit',
      lineHeight: '1.6',
      height: '100%',
      minHeight: '100%',
      margin: 0,
      padding: 0,
    },
    '.cm-content': {
      caretColor: '#4FA39C',
      padding: '2px 0',
      minWidth: '100%',
      boxSizing: 'border-box',
    },
    '.cm-line': {
      padding: '0 4px',
    },
    '&.cm-focused .cm-cursor, .cm-cursor': {
      borderLeftColor: '#4FA39C',
      borderLeftWidth: '2px',
      marginLeft: '-1px',
      transform: 'scaleY(1.2)',
      transformOrigin: 'center',
    },
    '&.cm-readonly-mode .cm-cursorLayer': {
      animation: 'none !important',
    },
    '&.cm-focused .cm-matchingBracket, .cm-matchingBracket': {
      backgroundColor: 'rgba(79, 163, 156, 0.22)',
      color: '#FAF9F5 !important',
      outline: '1px solid rgba(79, 163, 156, 0.45)',
      outlineOffset: '-1px',
      borderRadius: '2px',
      borderBottom: 'none',
    },
    '&.cm-focused .cm-nonmatchingBracket, .cm-nonmatchingBracket': {
      backgroundColor: 'rgba(201, 122, 114, 0.22)',
      color: '#C97A72 !important',
      outline: '1px solid rgba(201, 122, 114, 0.5)',
      outlineOffset: '-1px',
      borderRadius: '2px',
      borderBottom: 'none',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(79, 163, 156, 0.25) !important',
    },
    '&.cm-focused .cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.035)',
      width: '100%',
    },
    '.cm-activeLine': {
      backgroundColor: 'transparent',
      width: '100%',
    },
    '.cm-run-gutter': {
      width: '18px',
      minWidth: '18px',
      backgroundColor: '#161615',
      borderRight: 'none',
      userSelect: 'none',
    },
    '.cm-run-gutter .cm-gutterElement': {
      display: 'flex !important',
      alignItems: 'center !important',
      justifyContent: 'center !important',
      padding: '0 !important',
      lineHeight: '1 !important',
    },
    '.cm-gutter-run-btn': {
      display: 'flex !important',
      alignItems: 'center !important',
      justifyContent: 'center !important',
      width: '14px',
      height: '14px',
      borderRadius: '3px',
      backgroundColor: 'transparent',
      border: 'none',
      color: '#35D07F',
      cursor: 'pointer',
      padding: 0,
      margin: 0,
      transition: 'transform 0.12s ease',
      lineHeight: 1,
    },
    '.cm-gutter-run-btn:hover': {
      backgroundColor: 'rgba(53, 208, 127, 0.2)',
      color: '#35D07F',
      transform: 'scale(1.15)',
    },
    '.cm-gutter-run-btn svg': {
      display: 'block !important',
      width: '9px',
      height: '9px',
      margin: 'auto',
    },
    '.cm-gutters': {
      backgroundColor: '#161615',
      color: '#54524B',
      borderRight: '1px solid #282723',
      minWidth: '36px',
      padding: 0,
      userSelect: 'none',
    },
    '&.cm-focused .cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: '#FAF9F5',
      fontWeight: '500',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: '#78756D',
      fontWeight: 'normal',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 4px 0 2px',
      textAlign: 'right',
      fontSize: '11px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
    },
    '.cm-placeholder': {
      color: 'rgba(120, 117, 109, 0.5)',
      fontStyle: 'normal',
    },
    '.cm-foldPlaceholder': {
      backgroundColor: '#282723',
      border: 'none',
      color: '#78756D',
    },
    '.cm-tooltip': {
      backgroundColor: '#181816',
      border: '1px solid #282723',
      color: '#FAF9F5',
      borderRadius: '6px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete': {
      backgroundColor: '#181816',
      border: '1px solid #282723',
      borderRadius: '6px',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
      fontFamily: 'inherit',
      fontSize: '12px',
      overflow: 'hidden',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': {
      maxHeight: '260px',
      padding: '4px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
      padding: '4px 8px',
      borderRadius: '3px',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: '#282723',
      color: '#FAF9F5',
    },
    '.cm-completionLabel': {
      fontWeight: '500',
    },
    '.cm-completionMatchedText': {
      color: '#4FA39C !important',
      textDecoration: 'underline',
      fontWeight: '600',
    },
    '.cm-completionDetail': {
      color: '#78756D !important',
      fontStyle: 'italic',
      fontSize: '11px',
      marginLeft: 'auto',
    },
    '.cm-completionIcon': {
      width: '14px',
      height: '14px',
      marginRight: '6px',
      opacity: '0.85',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: '11px',
      flexShrink: 0,
    },
    '.cm-completionIcon-property::after': {
      content: '"▯"',
      color: '#4FA39C',
      fontWeight: 'bold',
    },
    '.cm-completionIcon-class::after': {
      content: '"▤"',
      color: '#E6B450',
    },
    '.cm-completionIcon-type::after': {
      content: '"☊"',
      color: '#7E9F85',
    },
    '.cm-completionIcon-keyword::after': {
      content: '"K"',
      color: '#C97A72',
      fontFamily: 'monospace',
      fontWeight: '600',
    },
    '.cm-completionIcon-text::after': {
      content: '"▦"',
      color: '#7E9F85',
    },
  },
  { dark: true }
);

// Quartz Syntax Highlighting Style
const quartzHighlightStyle = HighlightStyle.define([
  // SQL Keywords (SELECT, FROM, WHERE, JOIN, GROUP BY, ORDER BY, LIMIT, etc.)
  { tag: tags.keyword, color: '#4FA39C', fontWeight: '600' },
  { tag: tags.definitionKeyword, color: '#4FA39C', fontWeight: '600' },
  { tag: tags.modifier, color: '#4FA39C', fontWeight: '600' },
  { tag: tags.standard(tags.tagName), color: '#4FA39C' },
  { tag: tags.special(tags.keyword), color: '#4FA39C' },

  // Built-in SQL functions & aggregates (COUNT, SUM, AVG, NOW, COALESCE, etc.)
  { tag: tags.function(tags.variableName), color: '#7E9F85' },
  { tag: tags.standard(tags.variableName), color: '#7E9F85' },

  // Strings / Literals ('hello', '2026-01-01')
  { tag: tags.string, color: '#E6B450' },
  { tag: tags.special(tags.string), color: '#E6B450' },

  // Numbers & Booleans (1000, 42, TRUE, FALSE, NULL)
  { tag: tags.number, color: '#D4956A' },
  { tag: tags.integer, color: '#D4956A' },
  { tag: tags.float, color: '#D4956A' },
  { tag: tags.bool, color: '#C97A72', fontWeight: '600' },
  { tag: tags.null, color: '#C97A72', fontWeight: '600' },

  // Comments (-- comment, /* block comment */)
  { tag: tags.comment, color: '#78756D', fontStyle: 'italic' },
  { tag: tags.lineComment, color: '#78756D', fontStyle: 'italic' },
  { tag: tags.blockComment, color: '#78756D', fontStyle: 'italic' },

  // Operators & Punctuation (=, <>, >, <, ,, ;, .)
  { tag: tags.operator, color: '#9B9A93' },
  { tag: tags.punctuation, color: '#9B9A93' },
  { tag: tags.bracket, color: '#9B9A93' },

  // Identifiers (table names, column names, aliases)
  { tag: tags.variableName, color: '#FAF9F5' },
  { tag: tags.propertyName, color: '#FAF9F5' },
  { tag: tags.definition(tags.variableName), color: '#FAF9F5' },
]);

export interface SqlEditorHandle {
  getValue: () => string;
  setValue: (val: string) => void;
  focus: () => void;
  openSearch: (withReplace?: boolean) => void;
  closeSearch: () => void;
}

export interface SqlEditorProps {
  value: string;
  onChange?: (val: string) => void;
  onExecute?: (queryToRun?: string) => void;
  onTargetChange?: (target: TargetSqlResult) => void;
  engine?: string;
  schema?: Record<string, any>;
  activeSchema?: string;
  activeDatabase?: string;
  placeholder?: string;
  readOnly?: boolean;
  className?: string;
  showRunGutter?: boolean;
}

export const SqlEditor = React.forwardRef<SqlEditorHandle, SqlEditorProps>(({
  value,
  onChange,
  onExecute,
  onTargetChange,
  engine,
  schema,
  activeSchema,
  activeDatabase,
  placeholder = 'Write SQL query here... e.g. SELECT * FROM users LIMIT 10;',
  readOnly = false,
  className = '',
  showRunGutter = false,
}, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorViewRef = useRef<EditorView | null>(null);

  // Compartments for dynamic reconfiguration without full editor remount
  const langCompartment = useRef(new Compartment());
  const readOnlyCompartment = useRef(new Compartment());
  const runGutterCompartment = useRef(new Compartment());
  const searchCompartment = useRef(new Compartment());
  const runGutterExtensionsRef = useRef<any[]>([]);

  React.useImperativeHandle(
    ref,
    () => ({
      getValue: () =>
        editorViewRef.current ? editorViewRef.current.state.doc.toString() : value,
      setValue: (val: string) => {
        if (editorViewRef.current) {
          const curDoc = editorViewRef.current.state.doc.toString();
          editorViewRef.current.dispatch({
            changes: { from: 0, to: curDoc.length, insert: val },
          });
        }
      },
      focus: () => editorViewRef.current?.focus(),
      openSearch: (withReplace = false) => {
        if (editorViewRef.current) {
          openEditorSearch(editorViewRef.current, withReplace);
        }
      },
      closeSearch: () => {
        if (editorViewRef.current) {
          closeEditorSearch(editorViewRef.current);
        }
      },
    }),
    [value]
  );

  const showRunGutterRef = useRef(showRunGutter);
  showRunGutterRef.current = showRunGutter;

  // Helper to resolve dialect from engine string
  const getDialect = (eng?: string) => {
    const raw = (eng || '').toLowerCase();
    if (raw.includes('mysql') || raw.includes('maria')) return MySQL;
    if (raw.includes('postgres')) return PostgreSQL;
    if (raw.includes('sqlite')) return SQLite;
    return StandardSQL;
  };

  // Helper to create SQL language extension with current dialect, uppercase keywords, and context-aware autocomplete
  const createSqlConfig = () => {
    const dialect = getDialect(engine);

    const sqlExt = sql({
      dialect,
      upperCaseKeywords: true,
      keywordCompletion: (name, type) => {
        const clauseKeywords = ['FROM', 'JOIN', 'INTO', 'UPDATE', 'TABLE'];
        if (clauseKeywords.includes(name.toUpperCase())) {
          const keywordText = name;
          return {
            label: keywordText,
            type: 'keyword',
            boost: 2,
            apply: (view: EditorView, _completion: any, from: number, to: number) => {
              view.dispatch({
                changes: { from, to, insert: `${keywordText} ` },
                selection: { anchor: from + keywordText.length + 1 },
              });
              setTimeout(() => startCompletion(view), 20);
            },
          };
        }
        return { label: name, type };
      },
    });

    const smartSourceExt = dialect.language.data.of({
      autocomplete: createContextAwareCompletionSource(schema, activeSchema, activeDatabase),
    });

    return [sqlExt, smartSourceExt];
  };

  // Keep latest callbacks in refs to avoid stale closures in CodeMirror keymaps
  const onExecuteRef = useRef(onExecute);
  onExecuteRef.current = onExecute;
  const onTargetChangeRef = useRef(onTargetChange);
  onTargetChangeRef.current = onTargetChange;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Initialize CodeMirror instance
  useEffect(() => {
    if (!containerRef.current) return;

    // Gutter Run Marker & Extension (DataGrip style play button on runnable lines)
    class RunGutterMarker extends GutterMarker {
      constructor(
        private readonly query: string,
        private readonly onRun: (q: string) => void
      ) {
        super();
      }

      eq(other: RunGutterMarker) {
        return this.query === other.query;
      }

      toDOM() {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cm-gutter-run-btn';
        btn.title = 'Run query (⌘↵)';
        btn.innerHTML = `<svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor" stroke="none"><polygon points="6 4 20 12 6 20"/></svg>`;
        btn.onmousedown = (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.onRun(this.query);
        };
        return btn;
      }
    }

    const computeRunGutterMarkers = (
      state: EditorState,
      runRef: React.MutableRefObject<((q?: string) => void) | undefined>
    ): RangeSet<GutterMarker> => {
      // If user is actively highlighting a selection, completely remove the gutter icon
      if (!state.selection.main.empty) {
        return RangeSet.empty;
      }

      const docText = state.doc.toString();
      if (!docText.trim()) return RangeSet.empty;

      // Identify the line the cursor is currently on
      const cursorHead = state.selection.main.head;
      const currentLine = state.doc.lineAt(cursorHead);
      const currentLineText = currentLine.text.trim();

      // If cursor is on a blank line or comment line, remove the run icon completely
      if (
        currentLineText.length === 0 ||
        currentLineText.startsWith('--') ||
        currentLineText.startsWith('#')
      ) {
        return RangeSet.empty;
      }

      // Check which SQL statement contains this cursor line
      const stmts = parseSqlStatements(docText);
      if (stmts.length === 0) return RangeSet.empty;

      const activeStmt = stmts.find(
        (s) => currentLine.number >= s.startLine && currentLine.number <= s.endLine
      );

      if (!activeStmt || !activeStmt.trimmedText) {
        return RangeSet.empty;
      }

      // Render the run play icon exclusively on the cursor line
      const builder = new RangeSetBuilder<GutterMarker>();
      builder.add(
        currentLine.from,
        currentLine.from,
        new RunGutterMarker(
          activeStmt.trimmedText,
          (q) => runRef.current?.(q)
        )
      );

      return builder.finish();
    };

    const runGutterMarkerField = StateField.define<RangeSet<GutterMarker>>({
      create(state) {
        return computeRunGutterMarkers(state, onExecuteRef);
      },
      update(markers, tr) {
        if (tr.docChanged || tr.selection) {
          return computeRunGutterMarkers(tr.state, onExecuteRef);
        }
        return markers;
      },
    });

    const runGutterExtension = gutter({
      class: 'cm-run-gutter',
      markers: (view) => view.state.field(runGutterMarkerField),
      initialSpacer: () => new RunGutterMarker('', () => {}),
    });

    runGutterExtensionsRef.current = [runGutterMarkerField, runGutterExtension];

    const executeKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: (view) => {
          if (onExecuteRef.current) {
            if (showRunGutterRef.current) {
              const target = getTargetSql(view.state.doc.toString(), view.state.selection.main);
              onExecuteRef.current(target.query);
            } else {
              // When per-line run is disabled (e.g. Table View console), run selection or full document
              const sel = view.state.selection.main;
              const queryToRun = !sel.empty
                ? view.state.sliceDoc(sel.from, sel.to).trim()
                : view.state.doc.toString().trim();
              onExecuteRef.current(queryToRun);
            }
            return true;
          }
          return false;
        },
      },
      {
        key: 'Shift-Mod-Enter',
        run: (view) => {
          if (onExecuteRef.current) {
            onExecuteRef.current(view.state.doc.toString().trim());
            return true;
          }
          return false;
        },
      },
      indentWithTab,
    ]);

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged && onChangeRef.current) {
        onChangeRef.current(update.state.doc.toString());
      }
      if (update.docChanged || update.selectionSet) {
        if (onTargetChangeRef.current) {
          const target = getTargetSql(update.state.doc.toString(), update.state.selection.main);
          onTargetChangeRef.current(target);
        }
      }
      if (update.docChanged) {
        const head = update.state.selection.main.head;
        const lastChar = update.state.sliceDoc(head - 1, head);
        if (lastChar === '.') {
          setTimeout(() => startCompletion(update.view), 20);
        } else if (lastChar === ' ') {
          const lineBefore = update.state.sliceDoc(Math.max(0, head - 40), head);
          if (/\b(FROM|JOIN|INTO|UPDATE|TABLE)\s+$/i.test(lineBefore)) {
            setTimeout(() => startCompletion(update.view), 20);
          } else if (/\bSELECT\s+$/i.test(lineBefore) || /,\s+$/.test(lineBefore)) {
            const doc = update.state.doc.toString();
            if (/\b(FROM|JOIN)\s+/i.test(doc)) {
              setTimeout(() => startCompletion(update.view), 20);
            }
          } else if (
            /\b(WHERE|ON|HAVING|SET)\s+$/i.test(lineBefore) ||
            /\b(ORDER|GROUP)\s+BY\s+$/i.test(lineBefore)
          ) {
            const doc = update.state.doc.toString();
            if (/\b(FROM|JOIN|UPDATE)\s+/i.test(doc)) {
              setTimeout(() => startCompletion(update.view), 20);
            }
          }
        }
      }
    });

    const startState = EditorState.create({
      doc: value,
      extensions: [
        basicSetupWithoutActiveLine,
        runGutterCompartment.current.of(
          showRunGutter && !readOnly ? [runGutterMarkerField, runGutterExtension] : []
        ),
        quartzTheme,
        syntaxHighlighting(quartzHighlightStyle),
        langCompartment.current.of(createSqlConfig()),
        readOnlyCompartment.current.of(
          readOnly
            ? [
                EditorState.readOnly.of(true),
                EditorView.editable.of(false),
                EditorView.editorAttributes.of({ class: 'cm-readonly-mode' }),
              ]
            : [EditorState.readOnly.of(false), EditorView.editable.of(true), ...activeLineExtensions()]
        ),
        executeKeymap,
        searchCompartment.current.of(editorSearchExtensions({ isReadOnly: readOnly })),
        updateListener,
        cmPlaceholder(placeholder),
      ],
    });

    const view = new EditorView({
      state: startState,
      parent: containerRef.current,
    });

    editorViewRef.current = view;

    return () => {
      view.destroy();
      editorViewRef.current = null;
    };
  }, []);

  // Synchronize external value changes (e.g. Presets, Tab switches, external updates)
  useEffect(() => {
    const view = editorViewRef.current;
    if (!view) return;

    const currentDoc = view.state.doc.toString();
    if (value !== currentDoc) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    }
  }, [value]);

  // Dynamically reconfigure dialect & schema autocomplete when engine, schema, activeSchema, or activeDatabase change
  useEffect(() => {
    const view = editorViewRef.current;
    if (!view) return;

    view.dispatch({
      effects: langCompartment.current.reconfigure(createSqlConfig()),
    });
  }, [engine, schema, activeSchema, activeDatabase]);

  // Dynamically reconfigure readOnly state
  useEffect(() => {
    const view = editorViewRef.current;
    if (!view) return;

    view.dispatch({
      effects: [
        readOnlyCompartment.current.reconfigure(
          readOnly
            ? [
                EditorState.readOnly.of(true),
                EditorView.editable.of(false),
                EditorView.editorAttributes.of({ class: 'cm-readonly-mode' }),
              ]
            : [EditorState.readOnly.of(false), EditorView.editable.of(true), ...activeLineExtensions()]
        ),
        searchCompartment.current.reconfigure(
          editorSearchExtensions({ isReadOnly: readOnly })
        ),
      ],
    });
  }, [readOnly]);

  // Dynamically reconfigure run gutter extension when showRunGutter or readOnly change
  useEffect(() => {
    const view = editorViewRef.current;
    if (!view) return;

    view.dispatch({
      effects: runGutterCompartment.current.reconfigure(
        showRunGutter && !readOnly ? runGutterExtensionsRef.current : []
      ),
    });
  }, [showRunGutter, readOnly]);

  return <div ref={containerRef} className={`w-full h-full overflow-hidden ${className}`} />;
});

SqlEditor.displayName = 'SqlEditor';
