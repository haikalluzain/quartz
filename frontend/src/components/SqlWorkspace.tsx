import React, { useState, useEffect, useRef, useMemo } from "react"
import {
  QueryResult,
  DatabaseInfo,
  SchemaInfo,
} from "../../bindings/quartz/internal/domain/models"
import {
  Play,
  Square,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  XCircle,
  FileCode,
  RefreshCw,
  Table,
  Check,
  Undo2,
  Code2,
  Layers,
  X,
  Database,
  Search,
} from "lucide-react"
import { SqlEditor, SqlEditorHandle } from "./SqlEditor"
import { renderHighlightedSql } from "../utils/sqlHighlighter"
import { getDatabaseBrandIcon } from "./icons/DatabaseIcons"
import { TargetSqlResult } from "../utils/sqlStatementParser"
import { exportToCsv } from "../utils/csvExport"

export const DatabaseSchemaIcon: React.FC<{ className?: string }> = ({
  className = "w-3.5 h-3.5",
}) => (
  <svg
    className={className}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.2"
  >
    <rect x="2" y="2.5" width="5.5" height="4" rx="0.75" />
    <path
      d="M4.75 6.5v4.5a1 1 0 001 1h2.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <rect x="8.5" y="9.5" width="5.5" height="4" rx="0.75" />
  </svg>
)

export function getEngineDisplayName(engine?: string): string {
  if (!engine) return "Data Source"
  const lower = engine.toLowerCase()
  if (lower.includes("postgres")) return "Postgres"
  if (lower.includes("mysql")) return "MySQL"
  if (lower.includes("redis")) return "Redis"
  if (lower.includes("sqlite")) return "SQLite"
  return engine
}

const POSTGRES_PRESETS = [
  { label: "Server Version", sql: "SELECT version();" },
  {
    label: "Current Session",
    sql: "SELECT current_database() AS db, current_user AS user, NOW() AS timestamp;",
  },
  {
    label: "Public Tables",
    sql: "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY table_name LIMIT 25;",
  },
  {
    label: "Active Connections",
    sql: "SELECT pid, usename, client_addr, application_name, state, query FROM pg_stat_activity WHERE state IS NOT NULL LIMIT 20;",
  },
  {
    label: "Database Sizes",
    sql: "SELECT datname, pg_size_pretty(pg_database_size(datname)) AS size FROM pg_database ORDER BY pg_database_size(datname) DESC;",
  },
]

const MYSQL_PRESETS = [
  { label: "Server Version", sql: "SELECT VERSION();" },
  {
    label: "Current Session",
    sql: "SELECT DATABASE() AS db, CURRENT_USER() AS user, NOW() AS timestamp;",
  },
  { label: "Show Tables", sql: "SHOW FULL TABLES;" },
  { label: "Process List", sql: "SHOW FULL PROCESSLIST;" },
  { label: "Status Uptime", sql: "SHOW STATUS LIKE 'Uptime%';" },
]

export type TxIsolationMode =
  | "auto"
  | "default"
  | "read_committed"
  | "repeatable_read"
  | "serializable"

interface SqlWorkspaceProps {
  query: string
  setQuery: (q: string) => void
  onExecute: (queryOverride?: string) => void
  onCancel?: () => void
  isExecuting: boolean
  queryResult: QueryResult | null
  queryError: string | null
  limit?: number
  setLimit?: (l: number) => void
  isTableDataMode?: boolean
  activeDatabase?: string
  activeSchema?: string
  engine?: string
  onTxModeChange?: (mode: TxIsolationMode) => void
  onCommit?: () => Promise<void> | void
  onRollback?: () => Promise<void> | void
  // 2 Target Context Dropdowns: Connection and Database (with nested Schema)
  dataSourceName?: string
  dataSources?: { id: string; name: string; engine: string }[]
  databases?: DatabaseInfo[]
  schemas?: SchemaInfo[]
  schemasByDb?: Record<string, SchemaInfo[]>
  onSelectDataSource?: (sourceId: string) => void
  onSelectDatabase?: (db: string, schema?: string) => void
  onSelectSchema?: (schema: string) => void
  onRequestLoadDatabases?: () => void
  onRequestLoadSchemas?: (dbName?: string) => void
  schemaCatalog?: Record<string, any>
}

export const SqlWorkspace: React.FC<SqlWorkspaceProps> = ({
  query,
  setQuery,
  onExecute,
  onCancel,
  isExecuting,
  queryResult,
  queryError,
  limit = 100,
  setLimit,
  isTableDataMode = false,
  activeDatabase,
  activeSchema,
  engine,
  onTxModeChange,
  onCommit,
  onRollback,
  dataSourceName,
  dataSources = [],
  databases = [],
  schemas = [],
  schemasByDb = {},
  onSelectDataSource,
  onSelectDatabase,
  onSelectSchema,
  onRequestLoadDatabases,
  onRequestLoadSchemas,
  schemaCatalog,
}) => {
  const [gridFilter, setGridFilter] = useState("")
  const [isGridMaximized, setIsGridMaximized] = useState(false)

  // Compact query console toggle for table data view
  const [isEditorExpanded, setIsEditorExpanded] = useState(!isTableDataMode)

  // When switching between table data mode and raw SQL tab, sync compact state
  useEffect(() => {
    setIsEditorExpanded(!isTableDataMode)
  }, [isTableDataMode])

  // Active target SQL statement or highlighted selection from SqlEditor
  const [activeTarget, setActiveTarget] = useState<TargetSqlResult | null>(null)

  // Seamless Refresh Rotation State (single 360° rotation at 1s speed)
  const [refreshRotation, setRefreshRotation] = useState(0)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current)
      }
    }
  }, [])

  const isQueryRunning = isExecuting && !isRefreshing

  const handleRefreshClick = async () => {
    if (isRefreshing || isQueryRunning) return
    setIsRefreshing(true)
    setRefreshRotation((prev) => prev + 360)
    const startTime = Date.now()

    try {
      if (activeTarget && activeTarget.query.trim()) {
        await Promise.resolve(onExecute(activeTarget.query))
      } else {
        await Promise.resolve(onExecute())
      }
    } finally {
      const elapsed = Date.now() - startTime
      const ROTATION_MS = 1000
      if (elapsed < ROTATION_MS) {
        refreshTimerRef.current = setTimeout(() => {
          setIsRefreshing(false)
        }, ROTATION_MS - elapsed)
      } else {
        setIsRefreshing(false)
      }
    }
  }

  const handleRunCurrentTarget = () => {
    if (activeTarget && activeTarget.query.trim()) {
      onExecute(activeTarget.query)
    } else {
      onExecute()
    }
  }

  // Draggable Editor Height with localStorage persistence
  const [editorHeight, setEditorHeight] = useState<number>(() => {
    const saved = localStorage.getItem("quartz_editor_height")
    return saved ? Math.max(80, Math.min(600, parseInt(saved, 10))) : 160
  })
  const isDraggingRef = useRef(false)
  const startYRef = useRef(0)
  const startHeightRef = useRef(160)

  // Transaction state
  const [txMode, setTxMode] = useState<TxIsolationMode>("auto")
  const [isTxMenuOpen, setIsTxMenuOpen] = useState(false)
  const [txStatusMsg, setTxStatusMsg] = useState<string | null>(null)

  // Handle Dragging Splitter
  const handleMouseDownSplitter = (e: React.MouseEvent) => {
    e.preventDefault()
    isDraggingRef.current = true
    startYRef.current = e.clientY
    startHeightRef.current = editorHeight

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingRef.current) return
      const delta = moveEvent.clientY - startYRef.current
      const newHeight = Math.max(
        60,
        Math.min(550, startHeightRef.current + delta),
      )
      setEditorHeight(newHeight)
      localStorage.setItem("quartz_editor_height", String(newHeight))
    }

    const handleMouseUp = () => {
      isDraggingRef.current = false
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
    }

    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)
  }

  // Export results as CSV
  const handleExportCsv = () => {
    if (!queryResult || !queryResult.columns || !queryResult.rows) return
    const headers = queryResult.columns.map((c) => c.name)
    const validRows = queryResult.rows.filter((row): row is any[] =>
      Array.isArray(row),
    )
    exportToCsv(
      `query_result_${new Date().toISOString().slice(0, 19)}.csv`,
      headers,
      validRows,
    )
  }

  // Filter rows based on quick search
  const filteredRows = React.useMemo(() => {
    if (!queryResult?.rows) return []
    const validRows = queryResult.rows.filter((row): row is any[] =>
      Array.isArray(row),
    )
    if (!gridFilter.trim()) return validRows
    const lower = gridFilter.toLowerCase()
    return validRows.filter((row) =>
      row.some(
        (cell) =>
          cell !== null &&
          cell !== undefined &&
          String(cell).toLowerCase().includes(lower),
      ),
    )
  }, [queryResult?.rows, gridFilter])

  const isMySQL = (engine || "").toLowerCase().includes("mysql")
  const isRedis = (engine || "").toLowerCase().includes("redis")
  const presets = isMySQL ? MYSQL_PRESETS : POSTGRES_PRESETS
  const displayEngineName = getEngineDisplayName(engine)

  const targetContextLabel = useMemo(() => {
    if (isMySQL || isRedis) {
      return activeDatabase || "Database"
    }
    if (activeDatabase && activeSchema && activeSchema !== "<schema>") {
      return `${activeDatabase}.${activeSchema}`
    }
    if (activeDatabase) {
      return `${activeDatabase}.<schema>`
    }
    return "Database.<schema>"
  }, [isMySQL, isRedis, activeDatabase, activeSchema])

  const selectTxMode = (nextMode: TxIsolationMode) => {
    setTxMode(nextMode)
    onTxModeChange?.(nextMode)
    setIsTxMenuOpen(false)
  }

  // Commit / Rollback handlers
  const handleTxCommit = async () => {
    if (onCommit) {
      await onCommit()
    }
    setTxStatusMsg("Committed")
    setTimeout(() => setTxStatusMsg(null), 2500)
  }

  const handleTxRollback = async () => {
    if (onRollback) {
      await onRollback()
    }
    setTxStatusMsg("Rolled back")
    setTimeout(() => setTxStatusMsg(null), 2500)
  }

  const txMenuRef = useRef<HTMLDivElement>(null)
  const presetsMenuRef = useRef<HTMLDivElement>(null)
  const [isPresetsMenuOpen, setIsPresetsMenuOpen] = useState(false)

  // 2 Context Dropdowns state: Database & Schema selector, and Data Source
  const [isSourceMenuOpen, setIsSourceMenuOpen] = useState(false)
  const [isDbMenuOpen, setIsDbMenuOpen] = useState(false)
  const [selectedHoverDb, setSelectedHoverDb] = useState<string>(
    activeDatabase || "",
  )
  const [dbFilter, setDbFilter] = useState("")

  const sourceMenuRef = useRef<HTMLDivElement>(null)
  const dbMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isDbMenuOpen) {
      const initialDb =
        activeDatabase ||
        (databases && databases.length > 0 ? databases[0].name : "")
      if (initialDb) {
        setSelectedHoverDb(initialDb)
        if (!schemasByDb[initialDb] || schemasByDb[initialDb].length === 0) {
          onRequestLoadSchemas?.(initialDb)
        }
      }
    }
  }, [
    isDbMenuOpen,
    activeDatabase,
    databases,
    schemasByDb,
    onRequestLoadSchemas,
  ])

  useEffect(() => {
    if (
      !isTxMenuOpen &&
      !isPresetsMenuOpen &&
      !isSourceMenuOpen &&
      !isDbMenuOpen
    )
      return

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node
      if (txMenuRef.current && !txMenuRef.current.contains(target)) {
        setIsTxMenuOpen(false)
      }
      if (presetsMenuRef.current && !presetsMenuRef.current.contains(target)) {
        setIsPresetsMenuOpen(false)
      }
      if (sourceMenuRef.current && !sourceMenuRef.current.contains(target)) {
        setIsSourceMenuOpen(false)
      }
      if (dbMenuRef.current && !dbMenuRef.current.contains(target)) {
        setIsDbMenuOpen(false)
        setDbFilter("")
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsTxMenuOpen(false)
        setIsPresetsMenuOpen(false)
        setIsSourceMenuOpen(false)
        setIsDbMenuOpen(false)
        setDbFilter("")
      }
    }

    document.addEventListener("mousedown", handleOutsideClick)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [isTxMenuOpen, isPresetsMenuOpen, isSourceMenuOpen, isDbMenuOpen])

  const filteredDatabases = (databases || []).filter((d) =>
    d.name.toLowerCase().includes(dbFilter.toLowerCase().trim()),
  )

  const getTxLabel = () => {
    return txMode === "auto" ? "Auto" : "Manual"
  }

  // In console mode, only show Data View if a SELECT query has already been executed and returned columns
  const hasSelectResults = Boolean(
    queryResult && queryResult.columns && queryResult.columns.length > 0,
  )
  const [isDataViewDismissed, setIsDataViewDismissed] = useState(false)

  // Reset dismissal when a new query result arrives
  useEffect(() => {
    if (hasSelectResults) {
      setIsDataViewDismissed(false)
    }
  }, [queryResult])

  const showDataView =
    isTableDataMode || (hasSelectResults && !isDataViewDismissed)

  const mainSqlEditorRef = useRef<SqlEditorHandle>(null)
  const splitSqlEditorRef = useRef<SqlEditorHandle>(null)

  const handleOpenSearch = () => {
    if (showDataView && !isEditorExpanded) {
      setIsEditorExpanded(true)
      setTimeout(() => {
        splitSqlEditorRef.current?.openSearch()
      }, 50)
    } else {
      const editor =
        showDataView && isEditorExpanded
          ? splitSqlEditorRef.current
          : mainSqlEditorRef.current
      editor?.openSearch()
    }
  }

  return (
    <div className="flex-1 flex flex-col bg-base overflow-hidden select-none">
      {/* Query Action Toolbar */}
      <div className="h-10 border-b border-border-base bg-surface flex items-center justify-between px-3.5 shrink-0 z-20">
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={handleRunCurrentTarget}
            disabled={isQueryRunning}
            title="Run Query (⌘↵)"
            className={`w-16 h-6 flex items-center justify-center gap-1.5 rounded bg-accent text-[#141413] font-medium text-xs transition-colors duration-150 cursor-pointer active:scale-95 shrink-0 ${
              isQueryRunning
                ? "bg-[#3d857f] shadow-inner ring-1 ring-[#4FA39C]/40 cursor-wait"
                : "hover:bg-[#45928C]"
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Run</span>
          </button>

          {/* Refresh / Re-execute Icon Button beside Run */}
          <button
            onClick={handleRefreshClick}
            className={`w-6 h-6 rounded transition-colors flex items-center justify-center shrink-0 ${
              isRefreshing
                ? "text-accent hover:bg-elevated cursor-default"
                : "text-muted hover:text-accent hover:bg-elevated cursor-pointer"
            }`}
            title="Refresh / Re-fetch (⌘R)"
          >
            <span
              style={{
                transform: `rotate(${refreshRotation}deg)`,
                transformOrigin: "center",
                transition:
                  refreshRotation > 0
                    ? "transform 1000ms cubic-bezier(0.4, 0, 0.2, 1)"
                    : "none",
              }}
              className="w-3.5 h-3.5 flex items-center justify-center shrink-0 pointer-events-none will-change-transform [transform-style:preserve-3d]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            onClick={() => {
              if (isExecuting && onCancel) {
                onCancel()
              }
            }}
            disabled={!isExecuting}
            className={`w-6 h-6 rounded transition-colors flex items-center justify-center shrink-0 ${
              isExecuting
                ? "text-status-danger hover:bg-elevated cursor-pointer"
                : "text-muted/40 cursor-not-allowed"
            }`}
            title="Cancel Execution"
          >
            <Square className="w-2.5 h-2.5 fill-current" />
          </button>

          {/* Search / Find in Query Console (⌘F) */}
          <button
            type="button"
            onClick={handleOpenSearch}
            className="w-6 h-6 rounded text-muted hover:text-primary hover:bg-elevated transition-colors flex items-center justify-center shrink-0 cursor-pointer"
            title="Find in query console (⌘F)"
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-[1px] bg-[#282723] mx-0.5"></div>

          {/* Interactive Transaction Mode Selector Dropdown */}
          <div className="relative" ref={txMenuRef}>
            <button
              onClick={() => setIsTxMenuOpen(!isTxMenuOpen)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-base border border-border-base text-xs text-primary cursor-pointer hover:border-border-hover transition"
            >
              <span className="text-muted font-mono text-[10px]">Tx:</span>
              <span className="text-primary font-normal">{getTxLabel()}</span>
              <ChevronDown className="w-3 h-3 text-muted" />
            </button>

            {isTxMenuOpen && (
              <div className="absolute top-full left-0 mt-1 w-56 bg-surface border border-border-base rounded-md shadow-xl py-1 z-50 text-xs">
                <div className="px-3 py-1 text-[10px] font-mono text-muted uppercase tracking-wider">
                  Transaction Mode
                </div>
                <button
                  onClick={() => selectTxMode("auto")}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-hover transition cursor-pointer ${
                    txMode === "auto"
                      ? "text-accent font-medium"
                      : "text-primary"
                  }`}
                >
                  <span>Auto</span>
                  {txMode === "auto" && (
                    <Check className="w-3.5 h-3.5 text-accent" />
                  )}
                </button>
                <button
                  onClick={() =>
                    selectTxMode(txMode === "auto" ? "default" : txMode)
                  }
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-hover transition cursor-pointer ${
                    txMode !== "auto"
                      ? "text-accent font-medium"
                      : "text-primary"
                  }`}
                >
                  <span>Manual</span>
                  {txMode !== "auto" && (
                    <Check className="w-3.5 h-3.5 text-accent" />
                  )}
                </button>

                <div className="my-1 border-t border-border-base"></div>

                <div className="px-3 py-1 text-[10px] font-mono text-muted uppercase tracking-wider">
                  Transaction Isolation
                </div>
                <button
                  onClick={() => selectTxMode("default")}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-hover transition cursor-pointer ${
                    txMode === "default"
                      ? "text-accent font-medium"
                      : "text-primary"
                  }`}
                >
                  <span>Database Default</span>
                  {txMode === "default" && (
                    <Check className="w-3.5 h-3.5 text-accent" />
                  )}
                </button>
                <button
                  onClick={() => selectTxMode("read_committed")}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-hover transition cursor-pointer ${
                    txMode === "read_committed"
                      ? "text-accent font-medium"
                      : "text-primary"
                  }`}
                >
                  <span>Read Committed</span>
                  {txMode === "read_committed" && (
                    <Check className="w-3.5 h-3.5 text-accent" />
                  )}
                </button>
                <button
                  onClick={() => selectTxMode("repeatable_read")}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-hover transition cursor-pointer ${
                    txMode === "repeatable_read"
                      ? "text-accent font-medium"
                      : "text-primary"
                  }`}
                >
                  <span>Repeatable Read</span>
                  {txMode === "repeatable_read" && (
                    <Check className="w-3.5 h-3.5 text-accent" />
                  )}
                </button>
                <button
                  onClick={() => selectTxMode("serializable")}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-hover transition cursor-pointer ${
                    txMode === "serializable"
                      ? "text-accent font-medium"
                      : "text-primary"
                  }`}
                >
                  <span>Serializable</span>
                  {txMode === "serializable" && (
                    <Check className="w-3.5 h-3.5 text-accent" />
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="h-4 w-[1px] bg-[#282723] mx-0.5"></div>

          {/* Quick Presets Dropdown */}
          <div className="relative" ref={presetsMenuRef}>
            <button
              onClick={() => setIsPresetsMenuOpen(!isPresetsMenuOpen)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-base border border-border-base text-xs text-primary cursor-pointer hover:border-border-hover transition"
              title="Query templates & presets"
            >
              <FileCode className="w-3 h-3 text-accent" />
              <span className="text-primary">Presets</span>
              <ChevronDown className="w-3 h-3 text-muted" />
            </button>

            {isPresetsMenuOpen && (
              <div className="absolute top-full left-0 mt-1 w-56 bg-surface border border-border-base rounded-md shadow-xl py-1 z-50 text-xs">
                <div className="px-3 py-1 text-[10px] font-mono text-muted uppercase tracking-wider">
                  Presets ({isMySQL ? "MySQL" : "PostgreSQL"})
                </div>
                {presets.map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setQuery(p.sql)
                      setIsPresetsMenuOpen(false)
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-hover text-primary hover:text-accent transition cursor-pointer text-xs flex items-center justify-between"
                  >
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Manual Tx Commit and Rollback Action Buttons */}
          {txMode !== "auto" && (
            <div className="flex items-center gap-1.5 animate-fadeIn">
              <button
                onClick={handleTxCommit}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-status-success/20 hover:bg-status-success/30 text-status-success border border-[#7E9F85]/40 text-xs transition cursor-pointer"
                title="Commit Active Transaction"
              >
                <Check className="w-3 h-3" />
                <span>Commit</span>
              </button>
              <button
                onClick={handleTxRollback}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-status-danger/20 hover:bg-status-danger/30 text-status-danger border border-[#C97A72]/40 text-xs transition cursor-pointer"
                title="Rollback Active Transaction"
              >
                <Undo2 className="w-3 h-3" />
                <span>Rollback</span>
              </button>
              {txStatusMsg && (
                <span className="text-[11px] font-mono text-muted animate-fadeIn">
                  {txStatusMsg}
                </span>
              )}
            </div>
          )}

          {/* Target Context Switcher: 1. Database & Schema  2. Data Source */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* 1. Database & Schema Dropdown */}
            <div className="relative" ref={dbMenuRef}>
              <button
                type="button"
                onClick={() => {
                  const nextState = !isDbMenuOpen
                  setIsDbMenuOpen(nextState)
                  const initialDb =
                    activeDatabase ||
                    (databases && databases.length > 0 ? databases[0].name : "")
                  if (initialDb) {
                    setSelectedHoverDb(initialDb)
                  }
                  setIsSourceMenuOpen(false)
                  setIsTxMenuOpen(false)
                  setIsPresetsMenuOpen(false)
                  if (nextState) {
                    onRequestLoadDatabases?.()
                    if (
                      initialDb &&
                      (!schemasByDb[initialDb] ||
                        schemasByDb[initialDb].length === 0)
                    ) {
                      onRequestLoadSchemas?.(initialDb)
                    }
                  }
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-base border border-border-base hover:border-border-hover text-xs text-primary transition cursor-pointer shrink-0"
                title={`Database & Schema: ${targetContextLabel}`}
              >
                <DatabaseSchemaIcon className="w-3.5 h-3.5 text-muted shrink-0" />
                <span className="font-mono text-xs font-medium whitespace-nowrap">
                  {targetContextLabel}
                </span>
                <ChevronDown className="w-3 h-3 text-muted shrink-0" />
              </button>

              {isDbMenuOpen &&
                (!isMySQL && !isRedis ? (
                  /* Two-Column Popover for Multi-Schema Engines (Postgres) */
                  <div className="absolute top-full mt-1.5 left-0 z-50 flex rounded-md bg-elevated border border-border-hover shadow-2xl divide-x divide-[#282723] animate-fadeIn">
                    {/* Left Column: Databases List */}
                    <div className="w-56 p-1.5 flex flex-col">
                      <div className="flex items-center gap-1.5 px-2 py-1 mb-1 rounded bg-base border border-border-base">
                        <Search className="w-3 h-3 text-muted shrink-0" />
                        <input
                          type="text"
                          value={dbFilter}
                          onChange={(e) => setDbFilter(e.target.value)}
                          placeholder="Search databases..."
                          className="w-full bg-transparent text-xs text-primary placeholder-[#78756D] outline-none font-mono"
                          autoFocus
                        />
                      </div>

                      <div className="max-h-72 overflow-y-auto space-y-0.5">
                        {filteredDatabases.length === 0 ? (
                          <div className="px-3 py-3 text-center text-xs text-muted">
                            No databases found
                          </div>
                        ) : (
                          filteredDatabases.map((db) => {
                            const isCurrentDb = db.name === activeDatabase
                            const isSelectedInList = db.name === selectedHoverDb

                            return (
                              <button
                                key={db.name}
                                type="button"
                                onMouseEnter={() => {
                                  setSelectedHoverDb(db.name)
                                  if (
                                    !schemasByDb[db.name] ||
                                    schemasByDb[db.name].length === 0
                                  ) {
                                    onRequestLoadSchemas?.(db.name)
                                  }
                                }}
                                onClick={() => {
                                  setSelectedHoverDb(db.name)
                                  if (
                                    !schemasByDb[db.name] ||
                                    schemasByDb[db.name].length === 0
                                  ) {
                                    onRequestLoadSchemas?.(db.name)
                                  }
                                }}
                                onDoubleClick={() => {
                                  onSelectDatabase?.(db.name, undefined)
                                  setIsDbMenuOpen(false)
                                  setDbFilter("")
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition cursor-pointer text-left ${
                                  isSelectedInList
                                    ? "bg-[#3574F0] text-white font-medium"
                                    : isCurrentDb
                                      ? "bg-[#282723] text-primary"
                                      : "hover:bg-hover/60 text-[#D4D1C8]"
                                }`}
                              >
                                <div className="flex items-center gap-2 truncate min-w-0 flex-1">
                                  <Database
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isSelectedInList
                                        ? "text-white"
                                        : "text-status-warning"
                                    }`}
                                  />
                                  <span className="font-mono text-xs truncate">
                                    {db.name}
                                  </span>
                                </div>

                                <ChevronRight
                                  className={`w-3.5 h-3.5 shrink-0 ml-1.5 ${
                                    isSelectedInList
                                      ? "text-white"
                                      : "text-muted"
                                  }`}
                                />
                              </button>
                            )
                          })
                        )}
                      </div>
                    </div>

                    {/* Right Column: Schemas for selectedHoverDb */}
                    <div className="w-60 p-1.5 flex flex-col">
                      <div className="px-2 py-1 mb-1 text-[10px] font-semibold tracking-wider text-muted uppercase flex items-center justify-between border-b border-border-base pb-1">
                        <span className="truncate">
                          Schemas in {selectedHoverDb}
                        </span>
                      </div>

                      <div className="max-h-72 overflow-y-auto space-y-0.5">
                        {(() => {
                          const hoverSchemas =
                            schemasByDb[selectedHoverDb] ||
                            (selectedHoverDb === activeDatabase ? schemas : [])

                          if (
                            !schemasByDb[selectedHoverDb] &&
                            selectedHoverDb !== activeDatabase
                          ) {
                            return (
                              <div className="px-3 py-8 text-center text-xs text-muted flex flex-col items-center justify-center gap-2">
                                <RefreshCw className="w-4 h-4 animate-spin text-accent" />
                                <span>Loading schemas...</span>
                              </div>
                            )
                          }

                          if (hoverSchemas.length === 0) {
                            return (
                              <div className="px-3 py-6 text-center text-xs text-muted">
                                No schemas found
                              </div>
                            )
                          }

                          const isSystemSchema = (name: string) =>
                            name === "information_schema" ||
                            name === "pg_catalog" ||
                            name.startsWith("pg_toast") ||
                            name.startsWith("pg_temp")

                          const userSchemas = hoverSchemas.filter(
                            (s) => !isSystemSchema(s.name),
                          )
                          const systemSchemas = hoverSchemas.filter((s) =>
                            isSystemSchema(s.name),
                          )

                          return (
                            <>
                              {/* Option to select only the Database (all schemas: database.<schema>) */}
                              {(() => {
                                const isAllSchemasSelected =
                                  selectedHoverDb === activeDatabase &&
                                  (!activeSchema || activeSchema === "<schema>")

                                return (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectDatabase?.(
                                        selectedHoverDb,
                                        undefined,
                                      )
                                      setIsDbMenuOpen(false)
                                      setDbFilter("")
                                    }}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition cursor-pointer text-left ${
                                      isAllSchemasSelected
                                        ? "bg-[#3574F0] text-white font-medium"
                                        : "hover:bg-hover text-primary"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 truncate flex-1">
                                      <Layers
                                        className={`w-3.5 h-3.5 shrink-0 ${
                                          isAllSchemasSelected
                                            ? "text-white"
                                            : "text-muted"
                                        }`}
                                      />
                                      <span className="font-mono text-xs truncate">
                                        &lt;schema&gt;
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                      <span
                                        className={`text-[10px] font-mono ${
                                          isAllSchemasSelected
                                            ? "text-white/80"
                                            : "text-muted"
                                        }`}
                                      >
                                        all schemas
                                      </span>
                                      {isAllSchemasSelected && (
                                        <Check className="w-3.5 h-3.5 text-white shrink-0" />
                                      )}
                                    </div>
                                  </button>
                                )
                              })()}

                              {userSchemas.map((sc) => {
                                const isSelected =
                                  selectedHoverDb === activeDatabase &&
                                  sc.name === activeSchema

                                return (
                                  <button
                                    key={sc.name}
                                    type="button"
                                    onClick={() => {
                                      onSelectDatabase?.(
                                        selectedHoverDb,
                                        sc.name,
                                      )
                                      setIsDbMenuOpen(false)
                                      setDbFilter("")
                                    }}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition cursor-pointer text-left ${
                                      isSelected
                                        ? "bg-[#3574F0] text-white font-medium"
                                        : "hover:bg-hover text-primary"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 truncate flex-1">
                                      <Layers
                                        className={`w-3.5 h-3.5 shrink-0 ${
                                          isSelected
                                            ? "text-white"
                                            : "text-accent"
                                        }`}
                                      />
                                      <span className="font-mono text-xs truncate">
                                        {sc.name}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                      {sc.tableCount !== undefined &&
                                        sc.tableCount > 0 &&
                                        !isSelected && (
                                          <span className="text-[10px] text-muted font-mono">
                                            {sc.tableCount} tbls
                                          </span>
                                        )}
                                      {isSelected && (
                                        <Check className="w-3.5 h-3.5 text-white shrink-0" />
                                      )}
                                    </div>
                                  </button>
                                )
                              })}

                              {systemSchemas.length > 0 && (
                                <>
                                  <div className="px-2 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-muted uppercase border-t border-border-base mt-1">
                                    System Schemas
                                  </div>
                                  {systemSchemas.map((sc) => {
                                    const isSelected =
                                      selectedHoverDb === activeDatabase &&
                                      sc.name === activeSchema

                                    return (
                                      <button
                                        key={sc.name}
                                        type="button"
                                        onClick={() => {
                                          onSelectDatabase?.(
                                            selectedHoverDb,
                                            sc.name,
                                          )
                                          setIsDbMenuOpen(false)
                                          setDbFilter("")
                                        }}
                                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition cursor-pointer text-left ${
                                          isSelected
                                            ? "bg-[#3574F0] text-white font-medium"
                                            : "hover:bg-hover text-muted"
                                        }`}
                                      >
                                        <div className="flex items-center gap-2 truncate flex-1">
                                          <Layers
                                            className={`w-3.5 h-3.5 shrink-0 ${
                                              isSelected
                                                ? "text-white"
                                                : "text-muted"
                                            }`}
                                          />
                                          <span className="font-mono text-xs truncate">
                                            {sc.name}
                                          </span>
                                        </div>
                                        {isSelected && (
                                          <Check className="w-3.5 h-3.5 text-white shrink-0" />
                                        )}
                                      </button>
                                    )
                                  })}
                                </>
                              )}
                            </>
                          )
                        })()}
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Single-Column Popover for Single-Schema Engines (MySQL / Redis) */
                  <div className="absolute top-full mt-1.5 left-0 z-50 w-60 rounded-md bg-elevated border border-border-hover shadow-2xl p-1.5 animate-fadeIn">
                    <div className="flex items-center gap-1.5 px-2 py-1 mb-1 rounded bg-base border border-border-base">
                      <Search className="w-3 h-3 text-muted shrink-0" />
                      <input
                        type="text"
                        value={dbFilter}
                        onChange={(e) => setDbFilter(e.target.value)}
                        placeholder="Search databases..."
                        className="w-full bg-transparent text-xs text-primary placeholder-[#78756D] outline-none font-mono"
                        autoFocus
                      />
                    </div>

                    <div className="max-h-64 overflow-y-auto space-y-0.5">
                      {filteredDatabases.length === 0 ? (
                        <div className="px-3 py-3 text-center text-xs text-muted">
                          No databases found
                        </div>
                      ) : (
                        filteredDatabases.map((db) => {
                          const isCurrentDb = db.name === activeDatabase
                          return (
                            <button
                              key={db.name}
                              type="button"
                              onClick={() => {
                                onSelectDatabase?.(db.name)
                                setIsDbMenuOpen(false)
                                setDbFilter("")
                              }}
                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition cursor-pointer text-left ${
                                isCurrentDb
                                  ? "bg-[#282723] text-primary"
                                  : "hover:bg-hover/60 text-[#D4D1C8]"
                              }`}
                            >
                              <div className="flex items-center gap-2 truncate min-w-0 flex-1">
                                <Database className="w-3.5 h-3.5 text-status-warning shrink-0" />
                                <span className="font-mono text-xs truncate">
                                  {db.name}
                                </span>
                              </div>
                              {isCurrentDb && (
                                <Check className="w-3.5 h-3.5 text-accent shrink-0 ml-2" />
                              )}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                ))}
            </div>

            {/* 2. Data Source Dropdown (shows only Data Source name e.g. Postgres, MySQL, Redis) */}
            <div className="relative" ref={sourceMenuRef}>
              <button
                type="button"
                onClick={() => {
                  const nextState = !isSourceMenuOpen
                  setIsSourceMenuOpen(nextState)
                  setIsDbMenuOpen(false)
                  setIsTxMenuOpen(false)
                  setIsPresetsMenuOpen(false)
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-base border border-border-base hover:border-border-hover text-xs text-primary transition cursor-pointer shrink-0"
                title={`Data Source: ${displayEngineName}${dataSourceName ? ` (${dataSourceName})` : ""}`}
              >
                {getDatabaseBrandIcon(engine, "w-3.5 h-3.5 shrink-0")}
                <span className="font-medium text-xs whitespace-nowrap">
                  {displayEngineName}
                </span>
                <ChevronDown className="w-3 h-3 text-muted shrink-0" />
              </button>

              {isSourceMenuOpen && (
                <div className="absolute top-full mt-1.5 left-0 z-50 min-w-[210px] rounded-md bg-elevated border border-border-hover shadow-2xl p-1 animate-fadeIn">
                  <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-muted uppercase">
                    Connected Data Sources
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    {dataSources.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted text-center">
                        No active connections
                      </div>
                    ) : (
                      dataSources.map((ds) => {
                        const isSelected =
                          ds.name === dataSourceName || ds.id === dataSourceName
                        const dsDisplayName = getEngineDisplayName(ds.engine)
                        return (
                          <button
                            key={ds.id}
                            type="button"
                            onClick={() => {
                              onSelectDataSource?.(ds.id)
                              setIsSourceMenuOpen(false)
                            }}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition cursor-pointer text-left ${
                              isSelected
                                ? "bg-[#282723] text-primary"
                                : "hover:bg-hover/60 text-[#D4D1C8]"
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate">
                              {getDatabaseBrandIcon(
                                ds.engine,
                                "w-3.5 h-3.5 shrink-0",
                              )}
                              <span className="font-mono text-xs">
                                {dsDisplayName}
                              </span>
                              {ds.name && ds.name !== dsDisplayName && (
                                <span className="text-[10px] text-muted truncate">
                                  ({ds.name})
                                </span>
                              )}
                            </div>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-accent shrink-0 ml-2" />
                            )}
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Telemetry & Console Expand Toggle */}
        <div className="flex items-center gap-2">
          {/* Compact Toggle Button (only when in table data mode) */}
          {isTableDataMode && (
            <button
              onClick={() => setIsEditorExpanded(!isEditorExpanded)}
              className={`flex items-center gap-1 px-2 py-1 rounded border text-xs transition cursor-pointer ${
                isEditorExpanded
                  ? "bg-elevated border-border-hover text-primary"
                  : "bg-base border-border-base hover:border-border-hover text-muted"
              }`}
              title={
                isEditorExpanded
                  ? "Collapse query console"
                  : "Expand query console"
              }
            >
              <Code2 className="w-3.5 h-3.5 text-accent" />
              <span>SQL</span>
              {isEditorExpanded ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* 1. Full Editor Mode when Data View is not shown (new query console / no SELECT results) */}
      {!showDataView ? (
        <div className="flex-1 w-full h-full bg-base relative overflow-hidden flex flex-col">
          <div className="flex-1 w-full h-full relative overflow-hidden">
            <SqlEditor
              ref={mainSqlEditorRef}
              value={query}
              onChange={setQuery}
              onExecute={onExecute}
              onTargetChange={setActiveTarget}
              engine={engine}
              schema={schemaCatalog}
              activeSchema={activeSchema}
              activeDatabase={activeDatabase}
              showRunGutter={true}
              placeholder="Write SQL query here... e.g. SELECT * FROM users LIMIT 10;"
              className="w-full h-full"
            />
          </div>
          {queryError && (
            <div className="border-t border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-200 shrink-0 flex items-start justify-between">
              <div className="flex items-start gap-2 overflow-hidden">
                <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <pre className="font-mono text-xs whitespace-pre-wrap text-red-300 overflow-auto max-h-28">
                  {queryError}
                </pre>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Compact SQL Preview Bar (when collapsed in table data view) */}
          {!isGridMaximized && !isEditorExpanded && (
            <div className="h-9 border-b border-border-base bg-[#161615] px-3.5 flex items-center justify-between text-xs shrink-0">
              <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-elevated text-muted border border-border-base shrink-0 font-medium">
                  Query
                </span>
                <div className="font-mono text-xs truncate select-text flex items-center gap-0.5">
                  {renderHighlightedSql(query)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setIsEditorExpanded(true)}
                  className="text-[11px] text-accent hover:underline cursor-pointer font-medium"
                >
                  Edit Query
                </button>
              </div>
            </div>
          )}

          {/* Expanded SQL Editor Area with Draggable Splitter */}
          {!isGridMaximized && isEditorExpanded && (
            <>
              {/* SQL Editor Area with CodeMirror 6 Syntax Highlighting */}
              <div
                style={{ height: `${editorHeight}px` }}
                className="w-full border-b border-border-base bg-base relative shrink-0 overflow-hidden flex"
              >
                <SqlEditor
                  ref={splitSqlEditorRef}
                  value={query}
                  onChange={setQuery}
                  onExecute={onExecute}
                  onTargetChange={setActiveTarget}
                  engine={engine}
                  schema={schemaCatalog}
                  activeSchema={activeSchema}
                  activeDatabase={activeDatabase}
                  showRunGutter={true}
                  placeholder="Write SQL query here... e.g. SELECT * FROM users LIMIT 10;"
                  className="flex-1 w-full h-full"
                />
              </div>

              {/* Draggable Horizontal Splitter Handle */}
              <div
                onMouseDown={handleMouseDownSplitter}
                className="h-1.5 bg-elevated hover:bg-accent transition-colors cursor-row-resize flex items-center justify-center group shrink-0 border-b border-border-base"
                title="Drag to resize SQL editor and data table"
              >
                <div className="w-8 h-[2px] rounded bg-[#383631] group-hover:bg-base transition" />
              </div>
            </>
          )}

          {/* Bottom Results / Data Grid Pane */}
          <div className="flex-1 flex flex-col bg-base overflow-hidden">
            {/* Results Header Toolbar */}
            <div className="h-9 border-b border-border-base bg-surface flex items-center justify-between px-3.5 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5 font-medium text-xs text-primary">
                  <Table className="w-4 h-4 text-accent" />
                  <span>Data View</span>
                </div>

                {queryResult &&
                  queryResult.rows &&
                  queryResult.rows.length > 0 && (
                    <>
                      <div className="h-3.5 w-[1px] bg-[#282723] mx-0.5"></div>
                      <button
                        onClick={handleExportCsv}
                        className="flex items-center gap-1 px-2 py-0.5 rounded text-xs text-muted hover:text-primary hover:bg-elevated transition cursor-pointer"
                        title="Export results to CSV"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export CSV</span>
                      </button>
                    </>
                  )}
              </div>

              {/* Right Grid Filter & Maximize & Close */}
              <div className="flex items-center gap-2 text-xs">
                {queryResult &&
                  queryResult.rows &&
                  queryResult.rows.length > 0 && (
                    <div className="relative">
                      <input
                        type="text"
                        value={gridFilter}
                        onChange={(e) => setGridFilter(e.target.value)}
                        placeholder="Filter rows..."
                        className="bg-base border border-border-base text-primary text-[11px] rounded px-2.5 py-1 outline-none w-36 focus:border-accent placeholder-[#78756D]"
                      />
                    </div>
                  )}
                <button
                  onClick={() => setIsGridMaximized(!isGridMaximized)}
                  className="p-1 text-muted hover:text-primary rounded hover:bg-elevated transition cursor-pointer"
                  title={
                    isGridMaximized ? "Restore View" : "Maximize Results Grid"
                  }
                >
                  {isGridMaximized ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
                {!isTableDataMode && (
                  <button
                    onClick={() => setIsDataViewDismissed(true)}
                    className="p-1 text-muted hover:text-status-danger rounded hover:bg-elevated transition cursor-pointer"
                    title="Hide Data View"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Results Body */}
            <div className="flex-1 overflow-auto bg-base">
              {queryError ? (
                <div className="p-4 m-3 rounded bg-red-500/10 border border-red-500/30 text-red-200">
                  <div className="flex items-center gap-2 font-semibold text-xs mb-1">
                    <XCircle className="w-4 h-4 text-red-400" />
                    <span>Execution Failed</span>
                  </div>
                  <pre className="font-mono text-xs whitespace-pre-wrap mt-2 bg-black/20 p-2.5 rounded border border-red-500/20 text-red-300">
                    {queryError}
                  </pre>
                </div>
              ) : queryResult &&
                queryResult.columns &&
                queryResult.columns.length > 0 ? (
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead className="sticky top-0 bg-surface border-b border-border-base text-muted select-none z-10">
                    <tr>
                      <th className="w-10 px-2.5 py-1.5 text-center text-faint border-r border-border-base">
                        #
                      </th>
                      {queryResult.columns.map((col, idx) => (
                        <th
                          key={idx}
                          className="px-3.5 py-1.5 border-r border-border-base"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-primary font-medium font-sans">
                              {col.name}
                            </span>
                            <span className="text-[10px] text-muted font-normal uppercase">
                              {col.dataType}
                            </span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#201F1C]">
                    {filteredRows.map((row, rowIdx) => (
                      <tr
                        key={rowIdx}
                        className="hover:bg-elevated/60 transition cursor-pointer"
                      >
                        <td className="px-2.5 py-1.5 text-center text-faint border-r border-border-subtle">
                          {rowIdx + 1}
                        </td>
                        {row?.map((cell, cellIdx) => (
                          <td
                            key={cellIdx}
                            className="px-3.5 py-1.5 border-r border-border-subtle whitespace-nowrap max-w-sm truncate"
                          >
                            {cell === null ? (
                              <span className="text-faint italic text-[11px]">
                                NULL
                              </span>
                            ) : typeof cell === "boolean" ? (
                              <span
                                className={`px-1.5 py-0.2 rounded text-[10px] font-medium ${
                                  cell
                                    ? "bg-[rgba(126,159,133,0.12)] text-status-success"
                                    : "bg-[rgba(201,122,114,0.12)] text-status-danger"
                                }`}
                              >
                                {cell ? "true" : "false"}
                              </span>
                            ) : (
                              <span className="text-primary">
                                {String(cell)}
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted">
                  <Table className="w-8 h-8 mx-auto text-muted/40 mb-2" />
                  <p className="text-xs">No records returned</p>
                  <p className="text-[11px] text-faint mt-0.5">
                    Press ⌘↵ to run query or browse tables in sidebar
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
