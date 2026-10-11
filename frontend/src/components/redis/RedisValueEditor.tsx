import {
  useEffect,
  useRef,
  useImperativeHandle,
  forwardRef,
} from "react"
import { EditorState, Compartment } from "@codemirror/state"
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightSpecialChars,
  drawSelection,
  dropCursor,
  placeholder as cmPlaceholder,
} from "@codemirror/view"
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands"
import {
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
} from "@codemirror/language"
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete"
import { json } from "@codemirror/lang-json"
import { tags } from "@lezer/highlight"

export interface RedisValueEditorHandle {
  getValue: () => string
  setValue: (val: string) => void
  focus: () => void
}

export interface RedisValueEditorProps {
  value: string
  mode: "json" | "string"
  onSave?: (val: string) => void
  onCancel?: () => void
  onDirtyChange?: (isDirty: boolean) => void
  placeholder?: string
  readOnly?: boolean
  className?: string
}

// Quartz Redis Editor Theme Specification - Aligned seamlessly between Read-only and Edit
const quartzRedisTheme = EditorView.theme(
  {
    "&": {
      height: "100%",
      width: "100%",
      fontSize: "12px",
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
      backgroundColor: "#141413",
      color: "#FAF9F5",
      margin: 0,
      padding: 0,
    },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily: "inherit",
      lineHeight: "20px",
      height: "100%",
      minHeight: "100%",
      margin: 0,
      padding: "6px 8px",
    },
    ".cm-content": {
      caretColor: "#4FA39C",
      padding: 0,
      minWidth: "100%",
      boxSizing: "border-box",
    },
    ".cm-line": {
      padding: "0 0 0 4px",
      lineHeight: "20px",
    },
    "&.cm-focused .cm-cursor": {
      borderLeftColor: "#4FA39C",
      borderLeftWidth: "2px",
    },
    ".cm-cursor": {
      borderLeftColor: "#4FA39C",
      borderLeftWidth: "2px",
    },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "rgba(79, 163, 156, 0.25) !important",
    },
    "&.cm-focused .cm-matchingBracket, .cm-matchingBracket": {
      backgroundColor: "transparent",
      color: "inherit",
      borderBottom: "1px solid rgba(79, 163, 156, 0.6)",
    },
    ".cm-gutters": {
      backgroundColor: "transparent",
      color: "#78756D",
      borderRight: "none",
      minWidth: "28px",
      padding: 0,
      userSelect: "none",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "transparent",
      color: "#78756D",
      fontWeight: "normal",
    },
    ".cm-lineNumbers .cm-gutterElement": {
      padding: "0 8px 0 0",
      textAlign: "right",
      fontSize: "11px",
      lineHeight: "20px",
      opacity: "0.6",
      display: "flex",
      alignItems: "center",
      justifyContent: "flex-end",
    },
    ".cm-placeholder": {
      color: "rgba(120, 117, 109, 0.5)",
      fontStyle: "normal",
    },
  },
  { dark: true },
)

// Quartz Syntax Highlighting for JSON and Redis Strings - exact tokens matching Quartz design language
const quartzJsonHighlightStyle = HighlightStyle.define([
  // JSON Property Keys ("key": ...)
  { tag: tags.propertyName, color: "#4FA39C", fontWeight: "600" },
  { tag: tags.definition(tags.propertyName), color: "#4FA39C", fontWeight: "600" },

  // Strings / Literals ("value", "Popular") -> Quartz sage green
  { tag: tags.string, color: "#7E9F85" },
  { tag: tags.special(tags.string), color: "#7E9F85" },

  // Numbers & Ints (100, 42) -> Quartz amber gold
  { tag: tags.number, color: "#E6B450" },
  { tag: tags.integer, color: "#E6B450" },
  { tag: tags.float, color: "#E6B450" },

  // Booleans (true, false) -> Quartz lilac purple
  { tag: tags.bool, color: "#B892D1", fontWeight: "600" },

  // Null (null) -> muted italic
  { tag: tags.null, color: "#78756D", fontStyle: "italic" },

  // Punctuation & Brackets ({}, [], :, ,) -> clean text color
  { tag: tags.punctuation, color: "#FAF9F5" },
  { tag: tags.bracket, color: "#FAF9F5" },
  { tag: tags.separator, color: "#FAF9F5" },

  // Keywords & Comments
  { tag: tags.keyword, color: "#4FA39C", fontWeight: "600" },
  { tag: tags.comment, color: "#78756D", fontStyle: "italic" },
])

export const RedisValueEditor = forwardRef<
  RedisValueEditorHandle,
  RedisValueEditorProps
>(({
  value,
  mode,
  onSave,
  onCancel,
  onDirtyChange,
  placeholder = "Enter value...",
  readOnly = false,
  className = "",
}, ref) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const editorViewRef = useRef<EditorView | null>(null)
  const currentValRef = useRef<string>(value)
  const initialCleanValRef = useRef<string>(value)
  const isDirtyRef = useRef<boolean>(false)

  // Keep callback references stable to prevent recreation
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel
  const onDirtyChangeRef = useRef(onDirtyChange)
  onDirtyChangeRef.current = onDirtyChange

  const langCompartment = useRef(new Compartment())
  const readOnlyCompartment = useRef(new Compartment())

  // Expose imperative handle to parent
  useImperativeHandle(ref, () => ({
    getValue: () => currentValRef.current,
    setValue: (newVal: string) => {
      currentValRef.current = newVal
      initialCleanValRef.current = newVal
      const view = editorViewRef.current
      if (view) {
        const curDoc = view.state.doc.toString()
        if (curDoc !== newVal) {
          view.dispatch({
            changes: { from: 0, to: curDoc.length, insert: newVal },
          })
        }
      }
    },
    focus: () => {
      editorViewRef.current?.focus()
    },
  }))

  useEffect(() => {
    if (!containerRef.current) return

    currentValRef.current = value
    initialCleanValRef.current = value
    isDirtyRef.current = false

    const saveKeymap = keymap.of([
      indentWithTab,
      {
        key: "Mod-s",
        run: () => {
          if (!readOnly && onSaveRef.current) {
            onSaveRef.current(currentValRef.current)
            return true
          }
          return false
        },
      },
      {
        key: "Escape",
        run: () => {
          if (!readOnly && onCancelRef.current) {
            onCancelRef.current()
            return true
          }
          return false
        },
      },
    ])

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        const docStr = update.state.doc.toString()
        currentValRef.current = docStr
        const nowDirty = docStr !== initialCleanValRef.current
        if (isDirtyRef.current !== nowDirty) {
          isDirtyRef.current = nowDirty
          if (onDirtyChangeRef.current) {
            onDirtyChangeRef.current(nowDirty)
          }
        }
      }
    })

    const startState = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        EditorView.lineWrapping,
        quartzRedisTheme,
        syntaxHighlighting(quartzJsonHighlightStyle),
        langCompartment.current.of(mode === "json" ? json() : []),
        readOnlyCompartment.current.of(
          readOnly
            ? [EditorState.readOnly.of(true), EditorView.editable.of(false)]
            : [EditorState.readOnly.of(false), EditorView.editable.of(true)],
        ),
        saveKeymap,
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap]),
        updateListener,
        cmPlaceholder(placeholder),
      ],
    })

    const view = new EditorView({
      state: startState,
      parent: containerRef.current,
    })

    editorViewRef.current = view

    if (!readOnly) {
      setTimeout(() => {
        view.focus()
      }, 30)
    }

    return () => {
      view.destroy()
      editorViewRef.current = null
    }
  }, []) // Initial mount

  // Sync document when value prop changes while readOnly (e.g. key switch, mode switch, filter change)
  useEffect(() => {
    const view = editorViewRef.current
    if (!view) return

    if (readOnly) {
      const curDoc = view.state.doc.toString()
      if (curDoc !== value) {
        currentValRef.current = value
        initialCleanValRef.current = value
        isDirtyRef.current = false
        view.dispatch({
          changes: { from: 0, to: curDoc.length, insert: value },
        })
      }
    }
  }, [value, readOnly])

  // Reconfigure syntax mode dynamically when JSON / String mode toggles
  useEffect(() => {
    const view = editorViewRef.current
    if (!view) return

    view.dispatch({
      effects: langCompartment.current.reconfigure(
        mode === "json" ? json() : [],
      ),
    })
  }, [mode])

  // Reconfigure readOnly state seamlessly without remounting or shifting layout
  useEffect(() => {
    const view = editorViewRef.current
    if (!view) return

    view.dispatch({
      effects: readOnlyCompartment.current.reconfigure(
        readOnly
          ? [EditorState.readOnly.of(true), EditorView.editable.of(false)]
          : [EditorState.readOnly.of(false), EditorView.editable.of(true)],
      ),
    })

    if (!readOnly) {
      initialCleanValRef.current = view.state.doc.toString()
      isDirtyRef.current = false
      setTimeout(() => {
        view.focus()
      }, 30)
    }
  }, [readOnly])

  return (
    <div
      ref={containerRef}
      className={`w-full h-full flex-1 overflow-hidden select-text ${className}`}
    />
  )
})

RedisValueEditor.displayName = "RedisValueEditor"
