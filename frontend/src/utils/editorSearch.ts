import { EditorState } from "@codemirror/state"
import {
  EditorView,
  keymap,
  type Panel,
  type ViewUpdate,
} from "@codemirror/view"
import {
  search,
  searchKeymap,
  openSearchPanel,
  closeSearchPanel,
  findNext,
  findPrevious,
  replaceNext,
  replaceAll,
  SearchQuery,
  getSearchQuery,
  setSearchQuery,
} from "@codemirror/search"

/**
 * Calculates current match index, total match count, and range list for live counter display.
 * Capped at maxMatches to prevent performance degradation on large documents.
 */
export function calculateMatchStatistics(
  state: EditorState,
  query: SearchQuery,
  maxMatches = 5000,
): { current: number; total: number; matches: { from: number; to: number }[] } {
  if (!query.valid || !query.search) {
    return { current: 0, total: 0, matches: [] }
  }

  try {
    const cursor = query.getCursor(state)
    const selection = state.selection.main
    let total = 0
    let current = 0
    const matches: { from: number; to: number }[] = []

    let item
    while (!(item = cursor.next()).done) {
      total++
      matches.push({ from: item.value.from, to: item.value.to })
      if (
        selection.from === item.value.from &&
        selection.to === item.value.to
      ) {
        current = total
      }
      if (total >= maxMatches) break
    }

    if (current === 0 && total > 0) {
      for (let i = 0; i < matches.length; i++) {
        if (selection.from <= matches[i].from) {
          current = i + 1
          break
        }
      }
      if (current === 0) {
        current = total
      }
    }

    return { current, total, matches }
  } catch {
    return { current: 0, total: 0, matches: [] }
  }
}

/**
 * Preserves the casing pattern (UPPERCASE, Titlecase, lowercase) of the matched text.
 */
export function preserveMatchCase(target: string, replacement: string): string {
  if (!target || !replacement) return replacement
  // All uppercase: FOO -> BAR
  if (target === target.toUpperCase() && target !== target.toLowerCase()) {
    return replacement.toUpperCase()
  }
  // Titlecase / Capitalized: Foo -> Bar
  if (
    target[0] === target[0].toUpperCase() &&
    target[0] !== target[0].toLowerCase() &&
    target.slice(1) === target.slice(1).toLowerCase()
  ) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1).toLowerCase()
  }
  // All lowercase: foo -> bar
  if (target === target.toLowerCase() && target !== target.toUpperCase()) {
    return replacement.toLowerCase()
  }
  return replacement
}

/**
 * Validates regular expression syntax safely without throwing unhandled exceptions.
 */
export function isValidRegex(pattern: string): boolean {
  if (!pattern) return true
  try {
    new RegExp(pattern)
    return true
  } catch {
    return false
  }
}

/**
 * Custom Search Panel for CodeMirror 6 aligned with Quartz's dark theme and design tokens.
 */
export class QuartzSearchPanel implements Panel {
  dom: HTMLElement
  private view: EditorView
  private searchInput: HTMLInputElement
  private replaceInput: HTMLInputElement
  private matchCountLabel: HTMLElement
  private replaceRow: HTMLElement
  private toggleReplaceBtn: HTMLButtonElement
  private matchCaseBtn: HTMLButtonElement
  private wholeWordBtn: HTMLButtonElement
  private regexBtn: HTMLButtonElement

  private inputContainer: HTMLElement
  private replaceContainer: HTMLElement
  private preserveCaseBtn: HTMLButtonElement
  private isReplaceOpen = false
  private caseSensitive = false
  private wholeWord = false
  private regexp = false
  private preserveCase = false
  private resizeObserver?: ResizeObserver

  constructor(view: EditorView) {
    this.view = view
    const initialQuery = getSearchQuery(view.state)

    this.caseSensitive = initialQuery.caseSensitive
    this.wholeWord = initialQuery.wholeWord
    this.regexp = initialQuery.regexp

    // Pre-populate with selection if <= 100 characters on a single line
    let initialSearch = initialQuery.search || ""
    const sel = view.state.selection.main
    if (!sel.empty && sel.to - sel.from <= 100) {
      const selectedText = view.state.sliceDoc(sel.from, sel.to)
      if (!selectedText.includes("\n")) {
        initialSearch = selectedText
      }
    }

    // 1. Root Panel Container
    this.dom = document.createElement("div")
    this.dom.className =
      "cm-quartz-search-panel flex flex-col gap-1.5 p-2 bg-[#1c1b18] border border-border-base border-t-0 rounded-b-md shadow-2xl text-xs font-sans text-primary select-none z-50 backdrop-blur-sm animate-in fade-in zoom-in-95 duration-100"
    this.dom.style.width = "fit-content"
    this.dom.style.minWidth = "428px"
    this.dom.style.boxSizing = "border-box"

    // 2. Primary Find Row
    const findRow = document.createElement("div")
    findRow.className = "flex items-center gap-1.5 w-full h-7 box-border"

    // Replace toggle chevron (hidden in read-only mode)
    this.toggleReplaceBtn = document.createElement("button")
    this.toggleReplaceBtn.type = "button"
    this.toggleReplaceBtn.className =
      "w-5 h-5 text-muted hover:text-primary rounded hover:bg-elevated transition cursor-pointer flex items-center justify-center shrink-0"
    this.toggleReplaceBtn.title = "Toggle Replace (⌥⌘F)"
    this.toggleReplaceBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="transition-transform duration-150"><path d="m9 18 6-6-6-6"/></svg>'
    this.toggleReplaceBtn.onclick = () => this.toggleReplace()

    if (view.state.readOnly) {
      this.toggleReplaceBtn.style.display = "none"
    }

    // Search Input Container with embedded icon toggles
    const inputContainer = document.createElement("div")
    inputContainer.className =
      "flex-1 flex items-center bg-base border border-border-base focus-within:border-accent rounded px-2 py-1 gap-1.5 min-w-0 h-7 box-border"
    inputContainer.style.minWidth = "224px"

    this.searchInput = document.createElement("input")
    this.searchInput.type = "text"
    this.searchInput.name = "search"
    this.searchInput.value = initialSearch
    this.searchInput.placeholder = "Find in editor..."
    this.searchInput.className =
      "flex-1 bg-transparent text-primary text-xs outline-none min-w-0 placeholder-muted font-mono"
    this.searchInput.setAttribute("main-field", "true")
    this.searchInput.oninput = () => this.commitSearch()
    this.searchInput.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault()
        if (e.shiftKey) {
          findPrevious(this.view)
        } else {
          findNext(this.view)
        }
      } else if (e.key === "Escape") {
        e.preventDefault()
        closeSearchPanel(this.view)
      }
    }

    // Match Case Toggle Button
    this.matchCaseBtn = document.createElement("button")
    this.matchCaseBtn.type = "button"
    this.matchCaseBtn.className = this.getToggleBtnClass(this.caseSensitive)
    this.matchCaseBtn.title = "Match Case (⌥⌘C)"
    this.matchCaseBtn.textContent = "Aa"
    this.matchCaseBtn.onclick = () => {
      this.caseSensitive = !this.caseSensitive
      this.matchCaseBtn.className = this.getToggleBtnClass(this.caseSensitive)
      this.commitSearch()
    }

    // Whole Word Toggle Button
    this.wholeWordBtn = document.createElement("button")
    this.wholeWordBtn.type = "button"
    this.wholeWordBtn.className = this.getToggleBtnClass(this.wholeWord)
    this.wholeWordBtn.title = "Match Whole Word (⌥⌘W)"
    this.wholeWordBtn.textContent = "\\b"
    this.wholeWordBtn.onclick = () => {
      this.wholeWord = !this.wholeWord
      this.wholeWordBtn.className = this.getToggleBtnClass(this.wholeWord)
      this.commitSearch()
    }

    // Regex Toggle Button
    this.regexBtn = document.createElement("button")
    this.regexBtn.type = "button"
    this.regexBtn.className = this.getToggleBtnClass(this.regexp)
    this.regexBtn.title = "Use Regular Expression (⌥⌘R)"
    this.regexBtn.textContent = ".*"
    this.regexBtn.onclick = () => {
      this.regexp = !this.regexp
      this.regexBtn.className = this.getToggleBtnClass(this.regexp)
      this.commitSearch()
    }

    const togglesContainer = document.createElement("div")
    togglesContainer.className = "flex items-center gap-0 shrink-0"
    togglesContainer.appendChild(this.matchCaseBtn)
    togglesContainer.appendChild(this.wholeWordBtn)
    togglesContainer.appendChild(this.regexBtn)

    inputContainer.appendChild(this.searchInput)
    inputContainer.appendChild(togglesContainer)
    this.inputContainer = inputContainer

    // Live Match Count Label with balanced spacing and untruncated display
    this.matchCountLabel = document.createElement("span")
    this.matchCountLabel.className =
      "text-[11px] font-mono tabular-nums text-muted shrink-0 text-left select-none whitespace-nowrap ml-1.5"
    this.matchCountLabel.style.minWidth = "68px"
    this.matchCountLabel.style.boxSizing = "border-box"
    this.matchCountLabel.textContent = "No results"

    // Previous Match Button
    const prevBtn = document.createElement("button")
    prevBtn.type = "button"
    prevBtn.className =
      "w-5 h-5 text-muted hover:text-primary rounded hover:bg-elevated transition cursor-pointer flex items-center justify-center shrink-0"
    prevBtn.title = "Previous Match (Shift+Enter)"
    prevBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>'
    prevBtn.onclick = () => findPrevious(this.view)

    // Next Match Button
    const nextBtn = document.createElement("button")
    nextBtn.type = "button"
    nextBtn.className =
      "w-5 h-5 text-muted hover:text-primary rounded hover:bg-elevated transition cursor-pointer flex items-center justify-center shrink-0"
    nextBtn.title = "Next Match (Enter)"
    nextBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>'
    nextBtn.onclick = () => findNext(this.view)

    // Close Panel Button
    const closeBtn = document.createElement("button")
    closeBtn.type = "button"
    closeBtn.className =
      "w-5 h-5 text-muted hover:text-primary rounded hover:bg-elevated transition cursor-pointer flex items-center justify-center shrink-0 ml-0.5"
    closeBtn.title = "Close Search (Esc)"
    closeBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'
    closeBtn.onclick = () => closeSearchPanel(this.view)

    findRow.appendChild(this.toggleReplaceBtn)
    findRow.appendChild(inputContainer)
    findRow.appendChild(this.matchCountLabel)
    findRow.appendChild(prevBtn)
    findRow.appendChild(nextBtn)
    findRow.appendChild(closeBtn)

    // 3. Secondary Replace Row (Collapsible)
    this.replaceRow = document.createElement("div")
    this.replaceRow.className =
      "flex items-center gap-1.5 w-full h-7 box-border"
    this.replaceRow.style.display = "none"

    // Spacer matching toggle button width
    const spacer = document.createElement("div")
    spacer.className = "w-5 h-5 shrink-0"

    const replaceContainer = document.createElement("div")
    replaceContainer.className =
      "flex items-center bg-base border border-border-base focus-within:border-accent rounded px-2 py-1 gap-1.5 min-w-0 h-7 box-border shrink-0"
    replaceContainer.style.minWidth = "224px"
    replaceContainer.style.width = "224px"
    this.replaceContainer = replaceContainer

    this.replaceInput = document.createElement("input")
    this.replaceInput.type = "text"
    this.replaceInput.name = "replace"
    this.replaceInput.value = initialQuery.replace || ""
    this.replaceInput.placeholder = "Replace"
    this.replaceInput.className =
      "flex-1 bg-transparent text-primary text-xs outline-none min-w-0 placeholder-muted font-mono"
    this.replaceInput.oninput = () => this.commitSearch()
    this.replaceInput.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault()
        if (e.altKey) {
          this.handleReplaceAll()
        } else {
          this.handleReplaceNext()
        }
      } else if (e.key === "Escape") {
        e.preventDefault()
        closeSearchPanel(this.view)
      }
    }

    // Preserve Case Toggle Button ("AB", matching VS Code)
    this.preserveCaseBtn = document.createElement("button")
    this.preserveCaseBtn.type = "button"
    this.preserveCaseBtn.className = this.getToggleBtnClass(this.preserveCase)
    this.preserveCaseBtn.title = "Preserve Case (⌥⌘P)"
    this.preserveCaseBtn.textContent = "AB"
    this.preserveCaseBtn.onclick = () => {
      this.preserveCase = !this.preserveCase
      this.preserveCaseBtn.className = this.getToggleBtnClass(this.preserveCase)
    }

    replaceContainer.appendChild(this.replaceInput)
    replaceContainer.appendChild(this.preserveCaseBtn)

    // Replace Single Match Button
    const replaceOneBtn = document.createElement("button")
    replaceOneBtn.type = "button"
    replaceOneBtn.className =
      "w-5 h-5 text-muted hover:text-primary rounded hover:bg-elevated transition cursor-pointer flex items-center justify-center shrink-0"
    replaceOneBtn.title = "Replace (Enter)"
    replaceOneBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14 4 4 4-4 4"/><path d="M4 8h14"/><path d="m10 20-4-4 4-4"/><path d="M20 16H6"/></svg>'
    replaceOneBtn.onclick = () => this.handleReplaceNext()

    // Replace All Matches Button
    const replaceAllBtn = document.createElement("button")
    replaceAllBtn.type = "button"
    replaceAllBtn.className =
      "w-5 h-5 text-muted hover:text-primary rounded hover:bg-elevated transition cursor-pointer flex items-center justify-center shrink-0"
    replaceAllBtn.title = "Replace All (⌥Enter)"
    replaceAllBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14 4 4 4-4 4"/><path d="M4 8h14"/><path d="m10 20-4-4 4-4"/><path d="M20 16H6"/><path d="M14 12h2"/></svg>'
    replaceAllBtn.onclick = () => this.handleReplaceAll()

    this.replaceRow.appendChild(spacer)
    this.replaceRow.appendChild(replaceContainer)
    this.replaceRow.appendChild(replaceOneBtn)
    this.replaceRow.appendChild(replaceAllBtn)

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.syncInputWidths())
      this.resizeObserver.observe(this.inputContainer)
    }

    this.dom.appendChild(findRow)
    this.dom.appendChild(this.replaceRow)

    // Prevent editor blur when clicking inside the search panel
    this.dom.onmousedown = (e) => {
      if (e.target !== this.searchInput && e.target !== this.replaceInput) {
        e.preventDefault()
      }
    }

    // Initial query commit and match count
    if (initialSearch) {
      this.commitSearch()
    }
  }

  private getToggleBtnClass(active: boolean): string {
    return active
      ? "px-1 py-0.5 rounded text-[10px] font-mono font-semibold bg-accent/20 text-accent border border-accent/40 transition cursor-pointer select-none shrink-0"
      : "px-1 py-0.5 rounded text-[10px] font-mono font-medium text-muted hover:text-primary hover:bg-elevated border border-transparent transition cursor-pointer select-none shrink-0"
  }

  private syncInputWidths = (): void => {
    if (this.inputContainer && this.replaceContainer) {
      const w = this.inputContainer.offsetWidth
      if (w > 0) {
        this.replaceContainer.style.width = `${w}px`
        this.replaceContainer.style.minWidth = `${w}px`
        this.replaceContainer.style.maxWidth = `${w}px`
      }
    }
  }

  private handleReplaceNext(): void {
    if (this.view.state.readOnly) return
    const sel = this.view.state.selection.main
    if (this.preserveCase && !sel.empty) {
      const matched = this.view.state.sliceDoc(sel.from, sel.to)
      const adjusted = preserveMatchCase(matched, this.replaceInput.value)
      if (adjusted !== this.replaceInput.value) {
        const query = new SearchQuery({
          search: this.searchInput.value,
          replace: adjusted,
          caseSensitive: this.caseSensitive,
          wholeWord: this.wholeWord,
          regexp: this.regexp,
        })
        this.view.dispatch({ effects: setSearchQuery.of(query) })
        replaceNext(this.view)
        this.commitSearch()
        return
      }
    }
    replaceNext(this.view)
  }

  private handleReplaceAll(): void {
    if (this.view.state.readOnly) return
    if (!this.preserveCase) {
      replaceAll(this.view)
      return
    }
    const query = getSearchQuery(this.view.state)
    if (!query.valid || !query.search) return

    const cursor = query.getCursor(this.view.state)
    const changes: { from: number; to: number; insert: string }[] = []
    let item
    while (!(item = cursor.next()).done) {
      const matched = this.view.state.sliceDoc(item.value.from, item.value.to)
      changes.push({
        from: item.value.from,
        to: item.value.to,
        insert: preserveMatchCase(matched, this.replaceInput.value),
      })
    }
    if (changes.length > 0) {
      this.view.dispatch({
        changes,
        userEvent: "input.replace.all",
      })
    }
  }

  public toggleReplace(forceOpen?: boolean): void {
    if (this.view.state.readOnly) return
    this.isReplaceOpen =
      forceOpen !== undefined ? forceOpen : !this.isReplaceOpen
    this.replaceRow.style.display = this.isReplaceOpen ? "flex" : "none"
    const svg = this.toggleReplaceBtn.querySelector("svg")
    if (svg) {
      svg.style.transform = this.isReplaceOpen ? "rotate(90deg)" : ""
    }
    if (this.isReplaceOpen) {
      this.syncInputWidths()
      setTimeout(() => this.replaceInput.focus(), 30)
    }
  }

  private commitSearch(): void {
    const rawSearch = this.searchInput.value
    const isRegexValid = !this.regexp || isValidRegex(rawSearch)

    if (this.regexp && !isRegexValid) {
      this.matchCountLabel.textContent = "Invalid regex"
      this.matchCountLabel.className =
        "text-[11px] font-mono tabular-nums text-status-danger shrink-0 text-left select-none whitespace-nowrap ml-1.5"
      return
    }

    const query = new SearchQuery({
      search: rawSearch,
      replace: this.replaceInput ? this.replaceInput.value : "",
      caseSensitive: this.caseSensitive,
      wholeWord: this.wholeWord,
      regexp: this.regexp,
    })

    const currentQuery = getSearchQuery(this.view.state)
    if (!query.eq(currentQuery)) {
      this.view.dispatch({ effects: setSearchQuery.of(query) })
    }

    this.updateMatchStatistics(query)
  }

  private updateMatchStatistics(query?: SearchQuery): void {
    const activeQuery = query || getSearchQuery(this.view.state)
    const hasSearchText = Boolean(activeQuery.search && activeQuery.search.length > 0)

    if (!activeQuery.search || !activeQuery.valid) {
      this.matchCountLabel.textContent = "No results"
      this.matchCountLabel.className =
        "text-[11px] font-mono tabular-nums text-muted shrink-0 text-left select-none whitespace-nowrap ml-1.5"
      return
    }

    const stats = calculateMatchStatistics(this.view.state, activeQuery)
    if (stats.total === 0) {
      this.matchCountLabel.textContent = "No results"
      this.matchCountLabel.className = hasSearchText
        ? "text-[11px] font-mono tabular-nums text-status-danger shrink-0 text-left select-none whitespace-nowrap ml-1.5"
        : "text-[11px] font-mono tabular-nums text-muted shrink-0 text-left select-none whitespace-nowrap ml-1.5"
    } else {
      this.matchCountLabel.textContent = `${stats.current} of ${stats.total}`
      this.matchCountLabel.className =
        "text-[11px] font-mono tabular-nums text-primary shrink-0 text-left select-none whitespace-nowrap ml-1.5"
    }
  }

  mount(): void {
    this.searchInput.focus()
    this.searchInput.select()
    this.updateMatchStatistics()
    this.syncInputWidths()
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.selectionSet) {
      this.updateMatchStatistics()
    }
    if (update.state.readOnly !== update.startState.readOnly) {
      if (update.state.readOnly) {
        this.toggleReplaceBtn.style.display = "none"
        this.replaceRow.style.display = "none"
        this.isReplaceOpen = false
      } else {
        this.toggleReplaceBtn.style.display = ""
      }
    }
  }

  destroy(): void {
    this.resizeObserver?.disconnect()
    this.view.focus()
  }

  get pos(): number {
    return 100
  }

  get top(): boolean {
    return true
  }
}

/**
 * Creates custom Quartz search panel.
 */
export function createQuartzSearchPanel(view: EditorView): Panel {
  return new QuartzSearchPanel(view)
}

/**
 * Quartz Theme Specification for Search Match Highlighting and Floating Panel Layout.
 */
export const quartzSearchTheme = (offsetForRedisActions = false) =>
  EditorView.theme({
    // Floating search panel positioning in the top-right directly below the top bar
    ".cm-panels-top, .cm-panels.cm-panels-top": {
      position: "absolute !important" as any,
      top: "0 !important" as any,
      left: "auto !important" as any,
      right: "16px !important" as any,
      width: "fit-content !important" as any,
      minWidth: "428px !important" as any,
      boxSizing: "border-box !important" as any,
      zIndex: "45 !important" as any,
      border: "none !important",
      backgroundColor: "transparent !important",
      pointerEvents: "none",
      display: "flex !important",
      justifyContent: "flex-end !important",
    },
    ".cm-panels-top .cm-panel": {
      pointerEvents: "auto",
      width: "fit-content !important",
      minWidth: "428px !important",
      boxSizing: "border-box !important",
    },
    ".cm-quartz-search-panel": {
      backgroundColor: "#1c1b18 !important",
      borderColor: "#282723 !important",
      width: "fit-content !important",
      minWidth: "428px !important",
      boxSizing: "border-box !important",
    },
    // Document match highlighting
    ".cm-searchMatch": {
      backgroundColor: "rgba(79, 163, 156, 0.22) !important",
      outline: "1px solid rgba(79, 163, 156, 0.45) !important",
      outlineOffset: "-1px",
      borderRadius: "2px",
    },
    ".cm-searchMatch-selected": {
      backgroundColor: "rgba(230, 180, 80, 0.35) !important",
      outline: "1.5px solid #E6B450 !important",
      outlineOffset: "-1px",
      borderRadius: "2px",
      color: "#FAF9F5 !important",
    },
    ".cm-selectionMatch": {
      backgroundColor: "rgba(79, 163, 156, 0.15) !important",
      borderRadius: "2px",
    },
  })

export interface EditorSearchOptions {
  isReadOnly?: boolean
  offsetForRedisActions?: boolean
}

/**
 * Generates CodeMirror 6 extension suite for search and replace with Quartz styling.
 */
export function editorSearchExtensions(options: EditorSearchOptions = {}) {
  const { offsetForRedisActions = false } = options

  return [
    search({
      top: true,
      createPanel: createQuartzSearchPanel,
    }),
    keymap.of([
      ...searchKeymap,
      {
        key: "Mod-Alt-f",
        run: (view) => {
          openSearchPanel(view)
          return true
        },
        scope: "editor search-panel",
      },
    ]),
    quartzSearchTheme(offsetForRedisActions),
  ]
}

/**
 * Public command to open search panel programmatically.
 */
export function openEditorSearch(
  view: EditorView,
  withReplace = false,
): boolean {
  const success = openSearchPanel(view)
  return success
}

/**
 * Public command to close search panel programmatically.
 */
export function closeEditorSearch(view: EditorView): boolean {
  return closeSearchPanel(view)
}
