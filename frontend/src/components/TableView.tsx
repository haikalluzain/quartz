import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useCallback,
} from "react"
import {
  QueryResult,
  TableDetails,
} from "../../bindings/quartz/internal/domain/models"
import * as DatabaseService from "../../bindings/quartz/internal/transport/wails/databaseservice"
import {
  Play,
  AlertCircle,
  XCircle,
  X,
  Key,
  ChevronDown,
  Clock,
  Calendar,
  Database,
  Copy,
  Check,
  Loader2,
  Search,
} from "lucide-react"
import {
  classifyColumnEditor,
  isAutoIncrementColumn,
} from "../utils/columnTypeHelper"
import { BooleanCellEditor } from "./table/BooleanCellEditor"
import { EnumCellEditor } from "./table/EnumCellEditor"
import { DateTimeCellEditor } from "./table/DateTimeCellEditor"
import { TableToolbar } from "./table/TableToolbar"
import { TableConsoleDrawer } from "./table/TableConsoleDrawer"
import { useResizableSplitter } from "../hooks/useResizableSplitter"
import { STORAGE_KEYS } from "../constants/storage"
import { exportToCsv } from "../utils/csvExport"
import {
  saveTableViewQuery,
  getTableViewQuery,
} from "../utils/workspacePersistence"
import { copyToClipboard } from "../utils/clipboard"
import {
  buildSetStringCommand,
  validateRedisContent,
  resolveInitialEditContent,
} from "../utils/redisCommands"
import {
  RedisValueEditor,
  RedisValueEditorHandle,
} from "./redis/RedisValueEditor"

export interface TableViewProps {
  sourceId: string
  database: string
  schema: string
  table: string
  engine?: string
  tableDetails: TableDetails | null
  queryResult: QueryResult | null
  queryError: string | null
  isExecuting: boolean
  onRefresh: (
    queryOverride?: string,
    dbOverride?: string,
    schemaOverride?: string,
    tableOverride?: string,
  ) => void | Promise<any>
  onStop?: () => void
  schemaCatalog?: Record<string, Record<string, string[]>>
  initialQuery?: string
  onQueryChange?: (query: string) => void
  isConnected?: boolean
  onConnect?: () => void
  initialEdit?: boolean
  initialViewMode?: "json" | "string"
}

interface AddedRow {
  id: string
  values: Record<string, any>
}

interface EditingCellState {
  rowKey: string
  colName: string
  isNew: boolean
  initialValue: any
}

export const TableView: React.FC<TableViewProps> = ({
  sourceId,
  database,
  schema,
  table,
  engine = "",
  tableDetails,
  queryResult,
  queryError,
  isExecuting,
  onRefresh,
  onStop,
  schemaCatalog,
  initialQuery,
  onQueryChange,
  isConnected = true,
  onConnect,
  initialEdit = false,
  initialViewMode,
}) => {
  // Grid display controls
  const [gridFilter, setGridFilter] = useState("")
  const [isGridMaximized, setIsGridMaximized] = useState(false)

  // Compute effective schema combining schemaCatalog with current table columns fallback
  const effectiveSchema = useMemo(() => {
    const base: Record<string, Record<string, string[]>> = {}

    if (schemaCatalog) {
      for (const [sName, tables] of Object.entries(schemaCatalog)) {
        base[sName] = { ...tables }
      }
    }

    const currentSchemaName = schema || "public"
    const currentTableName = table
    const colNames =
      queryResult?.columns?.map((c) => c.name) ||
      tableDetails?.columns?.map((c) => c.name) ||
      []

    if (currentTableName && colNames.length > 0) {
      if (!base[currentSchemaName]) {
        base[currentSchemaName] = {}
      }
      const existing = base[currentSchemaName][currentTableName] || []
      base[currentSchemaName][currentTableName] = Array.from(
        new Set([...existing, ...colNames]),
      )

      if (database && database !== currentSchemaName) {
        if (!base[database]) {
          base[database] = {}
        }
        const existingDb = base[database][currentTableName] || []
        base[database][currentTableName] = Array.from(
          new Set([...existingDb, ...colNames]),
        )
      }
    }

    return base
  }, [
    schemaCatalog,
    schema,
    database,
    table,
    queryResult?.columns,
    tableDetails?.columns,
  ])

  // Display Query (schema omitted from display per specification)
  const isMySQL = (engine || "").toLowerCase().includes("mysql")
  const isRedis = (engine || "").toLowerCase().includes("redis")
  const displaySql = useMemo(() => {
    if (isRedis) return `GET "${table}"`
    return isMySQL
      ? `SELECT * FROM \`${table}\` LIMIT 1000;`
      : `SELECT * FROM "${table}" LIMIT 1000;`
  }, [isMySQL, isRedis, table])

  const tableKey = `${sourceId}_${database}_${schema}_${table}`

  // Inline SQL Console State with Auto-Saved Query Persistence
  const [isConsoleOpen, setIsConsoleOpen] = useState(false)
  const [editorQuery, setEditorQuery] = useState<string>(() => {
    if (initialQuery) return initialQuery
    const saved = getTableViewQuery(tableKey)
    return saved !== null ? saved : displaySql
  })

  const editorQueryRef = useRef(editorQuery)
  useEffect(() => {
    editorQueryRef.current = editorQuery
  }, [editorQuery])

  // Sync editor query only when table identity (tableKey) changes
  const lastTableKeyRef = useRef(tableKey)
  useEffect(() => {
    if (lastTableKeyRef.current !== tableKey) {
      lastTableKeyRef.current = tableKey
      const saved = getTableViewQuery(tableKey)
      if (saved !== null) {
        setEditorQuery(saved)
      } else if (initialQuery) {
        setEditorQuery(initialQuery)
      } else {
        setEditorQuery(displaySql)
      }
    }
  }, [displaySql, tableKey, initialQuery])

  // Debounced auto-save for Table View query
  const querySaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handleEditorQueryChange = (val: string) => {
    setEditorQuery(val)
    if (onQueryChange) {
      onQueryChange(val)
    }
    if (querySaveTimerRef.current) {
      clearTimeout(querySaveTimerRef.current)
    }
    querySaveTimerRef.current = setTimeout(() => {
      saveTableViewQuery(tableKey, val)
    }, 250)
  }

  // Cleanup & flush pending query save on unmount
  useEffect(() => {
    return () => {
      if (querySaveTimerRef.current) {
        clearTimeout(querySaveTimerRef.current)
        saveTableViewQuery(tableKey, editorQueryRef.current)
      }
    }
  }, [tableKey])

  // Extendable console height (default: ~5 lines = 115px)
  const { size: consoleHeight, handleMouseDown: handleMouseDownSplitter } = useResizableSplitter({
    storageKey: STORAGE_KEYS.TABLEVIEW_CONSOLE_HEIGHT,
    initialSize: 115,
    minSize: 60,
    maxSize: 500,
    direction: "vertical",
  })

  // Seamless Refresh Rotation State (single 360° rotation at 1s speed)
  const [refreshRotation, setRefreshRotation] = useState(0)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isQueryRunning = isExecuting && !isRefreshing

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current)
      }
    }
  }, [])

  const handleRefreshClick = async () => {
    if (isRefreshing || isQueryRunning) return
    setIsRefreshing(true)
    setRefreshRotation((prev) => prev + 360)
    const startTime = Date.now()

    try {
      const sqlToRun = !isRedis && isConsoleOpen ? editorQuery : undefined
      await Promise.resolve(onRefresh(sqlToRun, database, schema, table))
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

  const handleRun = (customSql?: string) => {
    const sqlToRun =
      customSql || (!isRedis && isConsoleOpen ? editorQuery : undefined)
    onRefresh(sqlToRun, database, schema, table)
  }

  // Internal table details fallback in case parent didn't have it loaded yet
  const [internalDetails, setInternalDetails] = useState<TableDetails | null>(
    tableDetails,
  )
  useEffect(() => {
    if (tableDetails) {
      setInternalDetails(tableDetails)
    } else if (sourceId && database && schema && table) {
      DatabaseService.GetTableDetailsForDatabase(
        sourceId,
        database,
        schema,
        table,
      )
        .then((fresh) => {
          if (fresh) setInternalDetails(fresh)
        })
        .catch(() => {})
    }
  }, [tableDetails, sourceId, database, schema, table])

  // Redis-specific Data Viewer State & Data Resolvers
  const [redisViewMode, setRedisViewMode] = useState<"json" | "string">(
    initialViewMode || "json",
  )
  const isInitialModeSyncedRef = useRef<string | null>(null)
  const [isContentCopied, setIsContentCopied] = useState(false)
  const [isModeDropdownOpen, setIsModeDropdownOpen] = useState(false)
  const modeDropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isModeDropdownOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      if (
        modeDropdownRef.current &&
        !modeDropdownRef.current.contains(e.target as Node)
      ) {
        setIsModeDropdownOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [isModeDropdownOpen])

  const redisData = useMemo(() => {
    if (
      !isRedis ||
      !queryResult ||
      !queryResult.rows ||
      queryResult.rows.length === 0
    ) {
      return null
    }

    const cols = queryResult.columns || []
    const rows = queryResult.rows || []

    // Case 1: Hash result (Field, Value columns)
    if (
      cols.length === 2 &&
      cols[0].name.toLowerCase() === "field" &&
      cols[1].name.toLowerCase() === "value"
    ) {
      const obj: Record<string, any> = {}
      const rawLines: string[] = []
      for (const r of rows) {
        if (!r) continue
        const field = String(r[0] ?? "")
        const val = r[1]
        rawLines.push(`${field}: ${val}`)
        try {
          obj[field] = typeof val === "string" ? JSON.parse(val) : val
        } catch {
          obj[field] = val
        }
      }
      return {
        type: "hash",
        jsonString: JSON.stringify(obj, null, 2),
        rawString: rawLines.join("\n"),
        itemCount: rows.length,
      }
    }

    // Case 2: List result (Index, Value columns)
    if (
      cols.length === 2 &&
      cols[0].name.toLowerCase() === "index" &&
      cols[1].name.toLowerCase() === "value"
    ) {
      const arr = rows.map((r) => {
        if (!r) return null
        const val = r[1]
        try {
          return typeof val === "string" ? JSON.parse(val) : val
        } catch {
          return val
        }
      })
      const rawLines = rows.map((r, idx) => `${idx + 1}) ${r ? r[1] : ""}`)
      return {
        type: "list",
        jsonString: JSON.stringify(arr, null, 2),
        rawString: rawLines.join("\n"),
        itemCount: rows.length,
      }
    }

    // Case 3: Set result (Member column)
    if (cols.length === 1 && cols[0].name.toLowerCase() === "member") {
      const arr = rows.map((r) => {
        if (!r) return null
        const val = r[0]
        try {
          return typeof val === "string" ? JSON.parse(val) : val
        } catch {
          return val
        }
      })
      const rawLines = rows.map((r, idx) => `${idx + 1}) ${r ? r[0] : ""}`)
      return {
        type: "set",
        jsonString: JSON.stringify(arr, null, 2),
        rawString: rawLines.join("\n"),
        itemCount: rows.length,
      }
    }

    // Case 4: ZSet result (Member, Score)
    if (
      cols.length === 2 &&
      cols[0].name.toLowerCase() === "member" &&
      cols[1].name.toLowerCase() === "score"
    ) {
      const arr = rows.map((r) => ({
        member: r ? r[0] : null,
        score: r ? r[1] : null,
      }))
      const rawLines = rows.map(
        (r, idx) => `${idx + 1}) [score: ${r ? r[1] : ""}] ${r ? r[0] : ""}`,
      )
      return {
        type: "zset",
        jsonString: JSON.stringify(arr, null, 2),
        rawString: rawLines.join("\n"),
        itemCount: rows.length,
      }
    }

    // Case 5: Single cell string (GET result)
    const rawFirstCell = rows[0]?.[0]
    const rawStr =
      typeof rawFirstCell === "string"
        ? rawFirstCell
        : String(rawFirstCell ?? "")

    if (typeof rawFirstCell === "string") {
      const trimmed = rawFirstCell.trim()
      if (
        (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
        (trimmed.startsWith("[") && trimmed.endsWith("]"))
      ) {
        try {
          const parsed = JSON.parse(trimmed)
          return {
            type: "json",
            jsonString: JSON.stringify(parsed, null, 2),
            rawString: rawStr,
            itemCount: 1,
          }
        } catch {
          // Not valid JSON string, fall through
        }
      }
      // Return structured key-value json view
      const envelope = {
        key: table,
        type: internalDetails?.table?.type || "string",
        value: rawFirstCell,
      }
      return {
        type: "string",
        jsonString: JSON.stringify(envelope, null, 2),
        rawString: rawStr,
        itemCount: 1,
      }
    }

    // Fallback: construct JSON object from rows
    const fallbackObj =
      rows.length === 1 && cols.length === 1
        ? { key: table, value: rawFirstCell }
        : rows.map((r) => {
            const rowObj: Record<string, any> = {}
            if (r) {
              cols.forEach((col, idx) => {
                rowObj[col.name] = r[idx]
              })
            }
            return rowObj
          })

    return {
      type: "data",
      jsonString: JSON.stringify(fallbackObj, null, 2),
      rawString:
        typeof rawFirstCell === "string"
          ? rawFirstCell
          : JSON.stringify(fallbackObj, null, 2),
      itemCount: rows.length,
    }
  }, [isRedis, queryResult, table, internalDetails])

  useEffect(() => {
    const tabKey = `${sourceId}:${database}:${table}`
    if (isInitialModeSyncedRef.current !== tabKey) {
      if (initialViewMode) {
        setRedisViewMode(initialViewMode)
        isInitialModeSyncedRef.current = tabKey
      } else if (redisData?.type === "string") {
        setRedisViewMode("string")
        isInitialModeSyncedRef.current = tabKey
      } else if (redisData) {
        setRedisViewMode("json")
        isInitialModeSyncedRef.current = tabKey
      }
    }
  }, [table, database, sourceId, initialViewMode, redisData])

  const redisFilteredContent = useMemo(() => {
    const content =
      redisViewMode === "json"
        ? redisData?.jsonString || ""
        : redisData?.rawString || ""
    if (!content) return ""
    if (!gridFilter.trim()) return content
    const lower = gridFilter.toLowerCase()
    const lines = content.split("\n")
    const matched = lines.filter((l) => l.toLowerCase().includes(lower))
    return matched.length > 0
      ? matched.join("\n")
      : `// No lines matching "${gridFilter}"`
  }, [redisViewMode, redisData?.jsonString, redisData?.rawString, gridFilter])

  const handleCopyContent = useCallback(async () => {
    const textToCopy =
      (gridFilter.trim()
        ? redisFilteredContent
        : redisViewMode === "json"
          ? redisData?.jsonString
          : redisData?.rawString) ??
      redisFilteredContent ??
      ""

    if (textToCopy === undefined || textToCopy === null) return

    const success = await copyToClipboard(textToCopy)
    if (success) {
      setIsContentCopied(true)
      setTimeout(() => setIsContentCopied(false), 2000)
    }
  }, [
    gridFilter,
    redisFilteredContent,
    redisViewMode,
    redisData?.jsonString,
    redisData?.rawString,
  ])

  const keyTypeDisplay = useMemo(() => {
    const rawType = internalDetails?.table?.type || redisData?.type || "STRING"
    return rawType.toUpperCase()
  }, [internalDetails?.table?.type, redisData?.type])

  const keyTtlDisplay = useMemo(() => {
    if (!internalDetails?.ddl) return "persisted"
    const match = internalDetails.ddl.match(/TTL:\s*([^\n\r]+)/i)
    return match ? match[1].trim() : "persisted"
  }, [internalDetails?.ddl])

  // Redis In-Editor Value Modification State
  const [isEditingRedis, setIsEditingRedis] = useState(false)
  const [editedRedisContent, setEditedRedisContent] = useState("")
  const [isRedisDirty, setIsRedisDirty] = useState(false)
  const [isSavingRedis, setIsSavingRedis] = useState(false)
  const [redisSaveSuccess, setRedisSaveSuccess] = useState(false)
  const [redisValidationError, setRedisValidationError] = useState<string | null>(null)
  const redisEditorHandleRef = useRef<RedisValueEditorHandle>(null)

  // Reset editing state on table or database change
  useEffect(() => {
    setIsEditingRedis(false)
    setEditedRedisContent("")
    setIsRedisDirty(false)
    setRedisValidationError(null)
  }, [table, database, sourceId])

  // Synchronize editor content on refresh if user has not made local unsaved edits
  useEffect(() => {
    if (isEditingRedis && !isRedisDirty && redisData) {
      const raw = redisData?.rawString || ""
      const json = redisData?.jsonString || ""
      const resolved = resolveInitialEditContent(raw, json, redisViewMode)
      setEditedRedisContent(resolved.content)
      redisEditorHandleRef.current?.setValue(resolved.content)
    }
  }, [redisData, isEditingRedis, isRedisDirty, redisViewMode])

  const handleStartEditing = useCallback(() => {
    const raw = redisData?.rawString || ""
    const json = redisData?.jsonString || ""
    const resolved = resolveInitialEditContent(raw, json, redisViewMode)
    if (resolved.mode !== redisViewMode) {
      setRedisViewMode(resolved.mode)
    }
    setEditedRedisContent(resolved.content)
    redisEditorHandleRef.current?.setValue(resolved.content)
    setIsRedisDirty(false)
    setRedisValidationError(null)
    setIsEditingRedis(true)
    setTimeout(() => {
      redisEditorHandleRef.current?.focus()
    }, 50)
  }, [redisData?.rawString, redisData?.jsonString, redisViewMode])

  // Auto-enter edit mode when tab was opened with initialEdit flag
  useEffect(() => {
    if (
      initialEdit &&
      isRedis &&
      keyTypeDisplay === "STRING" &&
      !isEditingRedis &&
      redisData
    ) {
      handleStartEditing()
    }
  }, [
    initialEdit,
    isRedis,
    keyTypeDisplay,
    isEditingRedis,
    redisData,
    handleStartEditing,
  ])

  const handleCancelEditing = useCallback(() => {
    setIsEditingRedis(false)
    setIsRedisDirty(false)
    setRedisValidationError(null)
    setEditedRedisContent("")
  }, [])

  const handleSaveRedisContent = useCallback(
    async (contentOverride?: string) => {
      if (isSavingRedis) return

      const contentToSave =
        contentOverride !== undefined
          ? contentOverride
          : (redisEditorHandleRef.current?.getValue() ?? editedRedisContent)

      // Pre-save validation in JSON mode
      if (redisViewMode === "json") {
        const validation = validateRedisContent(contentToSave, "json")
        if (!validation.isValid) {
          setRedisValidationError(validation.error)
          return
        }
      }

      setIsSavingRedis(true)
      setRedisValidationError(null)

      try {
        const cmd = buildSetStringCommand(table, contentToSave)
        await DatabaseService.ExecuteQueryForDatabase(
          sourceId,
          database || "0",
          schema || "0",
          cmd,
          10,
        )
        setRedisSaveSuccess(true)
        setIsRedisDirty(false)
        setIsEditingRedis(false)
        setTimeout(() => setRedisSaveSuccess(false), 2000)
        onRefresh()
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        setRedisValidationError(msg)
      } finally {
        setIsSavingRedis(false)
      }
    },
    [
      isSavingRedis,
      redisViewMode,
      editedRedisContent,
      table,
      sourceId,
      database,
      schema,
      onRefresh,
    ],
  )


  // Primary key introspection
  const primaryKeyCols = useMemo(() => {
    const cols = internalDetails?.columns || []
    return cols.filter((c) => c.isPrimaryKey).map((c) => c.name)
  }, [internalDetails])

  const hasPrimaryKey = primaryKeyCols.length > 0

  // Primary key column indices in the active queryResult
  const pkIndices = useMemo(() => {
    if (!queryResult?.columns || primaryKeyCols.length === 0) return []
    return primaryKeyCols
      .map((pk) =>
        queryResult.columns!.findIndex(
          (col) => col.name.toLowerCase() === pk.toLowerCase(),
        ),
      )
      .filter((idx) => idx !== -1)
  }, [queryResult?.columns, primaryKeyCols])

  // Uncommitted Mutation States
  const [addedRows, setAddedRows] = useState<AddedRow[]>([])
  // pendingEdits: rowKey -> { colName: draftValue }
  const [pendingEdits, setPendingEdits] = useState<
    Record<string, Record<string, any>>
  >({})
  // deletedRowKeys: Set of rowKeys marked for deletion
  const [deletedRowKeys, setDeletedRowKeys] = useState<Set<string>>(new Set())
  // Selected rows for checkbox selection
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<string>>(new Set())

  // Inline Cell Editing & Selection State
  const [selectedCell, setSelectedCell] = useState<{
    rowKey: string
    colName: string
  } | null>(null)
  const [editingCell, setEditingCell] = useState<EditingCellState | null>(null)
  const [cellDraftValue, setCellDraftValue] = useState<string>("")
  const editInputRef = useRef<HTMLInputElement>(null)
  const gridContainerRef = useRef<HTMLDivElement>(null)
  const activeTdRef = useRef<HTMLTableCellElement | null>(null)
  const ghostSpanRef = useRef<HTMLSpanElement | null>(null)
  const [maxOverlayWidth, setMaxOverlayWidth] = useState<number>(800)
  const [isOverflowing, setIsOverflowing] = useState<boolean>(false)
  const [lockedCellWidth, setLockedCellWidth] = useState<number | null>(null)

  // Focus input and select draft text when entering edit mode
  useEffect(() => {
    if (editingCell && editInputRef.current) {
      editInputRef.current.focus()
      editInputRef.current.select()
      if (editInputRef.current.scrollLeft !== 0) {
        editInputRef.current.scrollLeft = 0
      }
    }
  }, [editingCell])

  // Lock cell width on edit entry and reactively evaluate content overflow on every keystroke
  useLayoutEffect(() => {
    if (!editingCell || !activeTdRef.current) {
      setIsOverflowing(false)
      setLockedCellWidth(null)
      return
    }
    const currentWidth = activeTdRef.current.getBoundingClientRect().width
    if (lockedCellWidth === null && currentWidth > 0) {
      setLockedCellWidth(currentWidth)
    }
    if (ghostSpanRef.current) {
      const textWidth = ghostSpanRef.current.offsetWidth
      const cellWidth = lockedCellWidth ?? currentWidth
      setIsOverflowing(textWidth > cellWidth + 2)
    }
    if (
      editInputRef.current &&
      (!ghostSpanRef.current ||
        ghostSpanRef.current.offsetWidth < maxOverlayWidth)
    ) {
      if (editInputRef.current.scrollLeft !== 0) {
        editInputRef.current.scrollLeft = 0
      }
    }
  }, [cellDraftValue, editingCell, lockedCellWidth, maxOverlayWidth])

  // Dynamically compute maximum available width for the overlay editor,
  // capping expansion at the visible right edge of the grid viewport
  useEffect(() => {
    if (!editingCell) return

    const measure = () => {
      if (activeTdRef.current && gridContainerRef.current) {
        const tdRect = activeTdRef.current.getBoundingClientRect()
        const containerRect = gridContainerRef.current.getBoundingClientRect()
        // Distance from cell left edge to grid container visible right edge minus margin
        const available = containerRect.right - tdRect.left - 16
        setMaxOverlayWidth(Math.max(tdRect.width, available))
      }
    }

    measure()

    const container = gridContainerRef.current
    if (container) {
      container.addEventListener("scroll", measure, { passive: true })
    }
    window.addEventListener("resize", measure)

    return () => {
      if (container) {
        container.removeEventListener("scroll", measure)
      }
      window.removeEventListener("resize", measure)
    }
  }, [editingCell])

  // Atomic Commit Execution State & Errors
  const [isCommitting, setIsCommitting] = useState(false)
  const [commitError, setCommitError] = useState<{
    message: string
    failedStatement?: string
    failedIndex?: number
  } | null>(null)

  // Helper to compute a row's unique identifier
  const getRowKey = (r: any[], fallbackIdx: number): string => {
    if (pkIndices.length > 0 && pkIndices.length === primaryKeyCols.length) {
      return pkIndices.map((i) => String(r[i])).join(":::")
    }
    return `row-${fallbackIdx}`
  }

  // Map original rows by rowKey
  const originalRowMap = useMemo(() => {
    const map = new Map<string, any[]>()
    if (queryResult?.rows) {
      queryResult.rows.forEach((r, idx) => {
        if (r) {
          map.set(getRowKey(r, idx), r)
        }
      })
    }
    return map
  }, [queryResult?.rows, pkIndices, primaryKeyCols.length])

  // Reactive check whether a specific cell in an existing row is dirty (differs from original database value)
  const isCellDirty = (
    rowKey: string,
    colName: string,
    colIdx: number,
  ): boolean => {
    const origRow = originalRowMap.get(rowKey)
    const origVal = origRow && colIdx >= 0 ? origRow[colIdx] : undefined
    const origStr =
      origVal === null || origVal === undefined ? "" : String(origVal)

    if (
      editingCell &&
      editingCell.rowKey === rowKey &&
      editingCell.colName === colName &&
      !editingCell.isNew
    ) {
      return cellDraftValue !== origStr
    }

    const pendingVal = pendingEdits[rowKey]?.[colName]
    if (pendingVal !== undefined) {
      return String(pendingVal) !== origStr
    }

    return false
  }

  // Total pending changes count evaluated reactively on every keystroke
  const pendingChangeCount = useMemo(() => {
    let count = addedRows.length + deletedRowKeys.size
    const dirtyCells = new Set<string>()

    // Check committed pendingEdits
    for (const [rKey, colEdits] of Object.entries(pendingEdits)) {
      if (deletedRowKeys.has(rKey)) continue
      const origRow = originalRowMap.get(rKey)
      for (const [colName, val] of Object.entries(colEdits)) {
        const cellKey = `${rKey}:::${colName}`
        if (
          editingCell &&
          editingCell.rowKey === rKey &&
          editingCell.colName === colName &&
          !editingCell.isNew
        ) {
          continue
        }
        const colIdx =
          queryResult?.columns?.findIndex((c) => c.name === colName) ?? -1
        const origVal = origRow && colIdx >= 0 ? origRow[colIdx] : undefined
        const origStr =
          origVal === null || origVal === undefined ? "" : String(origVal)
        if (String(val) !== origStr) {
          dirtyCells.add(cellKey)
        }
      }
    }

    // Check active in-flight draft
    if (editingCell && !editingCell.isNew) {
      const cellKey = `${editingCell.rowKey}:::${editingCell.colName}`
      const origRow = originalRowMap.get(editingCell.rowKey)
      const colIdx =
        queryResult?.columns?.findIndex(
          (c) => c.name === editingCell.colName,
        ) ?? -1
      const origVal = origRow && colIdx >= 0 ? origRow[colIdx] : undefined
      const origStr =
        origVal === null || origVal === undefined ? "" : String(origVal)
      if (cellDraftValue !== origStr) {
        dirtyCells.add(cellKey)
      }
    }

    return count + dirtyCells.size
  }, [
    addedRows.length,
    deletedRowKeys,
    pendingEdits,
    originalRowMap,
    queryResult?.columns,
    editingCell,
    cellDraftValue,
  ])

  // Add Row
  const handleAddRow = () => {
    if (!hasPrimaryKey) return
    const newId = `new-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
    const newRow: AddedRow = {
      id: newId,
      values: {},
    }
    setAddedRows((prev) => [...prev, newRow])
    if (queryResult?.columns && queryResult.columns.length > 0) {
      const firstEditableCol = queryResult.columns.find((col) => {
        const colDetails = internalDetails?.columns?.find(
          (c) => c.name.toLowerCase() === col.name.toLowerCase(),
        )
        return !isAutoIncrementColumn(colDetails || col)
      })

      if (firstEditableCol) {
        setEditingCell({
          rowKey: newId,
          colName: firstEditableCol.name,
          isNew: true,
          initialValue: "",
        })
        setSelectedCell({
          rowKey: newId,
          colName: firstEditableCol.name,
        })
        setCellDraftValue("")
      } else {
        setSelectedCell({
          rowKey: newId,
          colName: queryResult.columns[0].name,
        })
      }
    }
  }

  // Delete Row
  const handleDeleteRow = () => {
    if (!hasPrimaryKey || selectedRowKeys.size === 0 || isQueryRunning) return

    setDeletedRowKeys((prev) => {
      const next = new Set(prev)
      selectedRowKeys.forEach((key) => {
        if (!key.startsWith("new-")) {
          next.add(key)
        }
      })
      return next
    })

    setAddedRows((prev) => prev.filter((row) => !selectedRowKeys.has(row.id)))
    setSelectedRowKeys(new Set())
  }

  // Discard / Revert All uncommitted changes
  const handleRevert = () => {
    setAddedRows([])
    setPendingEdits({})
    setDeletedRowKeys(new Set())
    setSelectedRowKeys(new Set())
    setEditingCell(null)
    setSelectedCell(null)
    setLockedCellWidth(null)
    setCommitError(null)
  }

  // Commit Cell Draft
  const commitCellDraft = (
    targetCell?: EditingCellState,
    draftVal?: string,
  ) => {
    const cell = targetCell || editingCell
    if (!cell) return
    const val = draftVal !== undefined ? draftVal : cellDraftValue

    if (cell.isNew) {
      setAddedRows((prev) =>
        prev.map((row) =>
          row.id === cell.rowKey
            ? { ...row, values: { ...row.values, [cell.colName]: val } }
            : row,
        ),
      )
    } else {
      const orig =
        cell.initialValue === null || cell.initialValue === undefined
          ? ""
          : String(cell.initialValue)

      if (val === orig) {
        setPendingEdits((prev) => {
          const rowEdits = { ...(prev[cell.rowKey] || {}) }
          delete rowEdits[cell.colName]
          if (Object.keys(rowEdits).length === 0) {
            const next = { ...prev }
            delete next[cell.rowKey]
            return next
          }
          return { ...prev, [cell.rowKey]: rowEdits }
        })
      } else {
        setPendingEdits((prev) => ({
          ...prev,
          [cell.rowKey]: { ...(prev[cell.rowKey] || {}), [cell.colName]: val },
        }))
      }
    }
    setEditingCell(null)
    setLockedCellWidth(null)
  }

  const cancelEditingCell = () => {
    setEditingCell(null)
    setLockedCellWidth(null)
  }

  // Dismiss/commit cell on outside click
  useEffect(() => {
    if (!editingCell) return

    const handleDocumentClick = (e: MouseEvent) => {
      if (
        activeTdRef.current &&
        !activeTdRef.current.contains(e.target as Node)
      ) {
        const colDetails = internalDetails?.columns?.find(
          (c) => c.name.toLowerCase() === editingCell.colName.toLowerCase(),
        )
        const colDef = colDetails ||
          queryResult?.columns?.find(
            (c) => c.name.toLowerCase() === editingCell.colName.toLowerCase(),
          ) || {
            name: editingCell.colName,
            dataType: "text",
          }
        const activeEditorKind = classifyColumnEditor(
          colDef,
          internalDetails?.constraints,
        )
        const isPopover =
          activeEditorKind.kind === "date" ||
          activeEditorKind.kind === "time" ||
          activeEditorKind.kind === "datetime" ||
          activeEditorKind.kind === "boolean" ||
          activeEditorKind.kind === "enum"

        if (isPopover) {
          cancelEditingCell()
        } else {
          commitCellDraft()
        }
      }
    }

    const timer = setTimeout(() => {
      document.addEventListener("mousedown", handleDocumentClick)
    }, 100)

    return () => {
      clearTimeout(timer)
      document.removeEventListener("mousedown", handleDocumentClick)
    }
  }, [editingCell, cellDraftValue, internalDetails, queryResult])

  // Tab key navigation across cells
  const handleCellKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault()
      commitCellDraft()
    } else if (e.key === "Escape") {
      e.preventDefault()
      setEditingCell(null)
      setLockedCellWidth(null)
    } else if (e.key === "Tab" && queryResult?.columns) {
      e.preventDefault()
      const currentCell = editingCell
      if (!currentCell) return

      const currentVal = cellDraftValue
      commitCellDraft(currentCell, currentVal)

      const colIdx = queryResult.columns.findIndex(
        (c) => c.name === currentCell.colName,
      )
      let nextColIdx = e.shiftKey ? colIdx - 1 : colIdx + 1

      // On newly added rows, skip auto-increment columns during Tab navigation
      if (currentCell.isNew) {
        while (
          nextColIdx >= 0 &&
          nextColIdx < queryResult.columns.length &&
          isAutoIncrementColumn(
            internalDetails?.columns?.find(
              (c) =>
                c.name.toLowerCase() ===
                queryResult.columns![nextColIdx].name.toLowerCase(),
            ) || queryResult.columns[nextColIdx],
          )
        ) {
          nextColIdx = e.shiftKey ? nextColIdx - 1 : nextColIdx + 1
        }
      }

      if (nextColIdx >= 0 && nextColIdx < queryResult.columns.length) {
        const nextCol = queryResult.columns[nextColIdx]
        let nextVal: any = ""
        if (currentCell.isNew) {
          const row = addedRows.find((r) => r.id === currentCell.rowKey)
          nextVal = row?.values[nextCol.name] ?? ""
        } else {
          const origRow = originalRowMap.get(currentCell.rowKey)
          const editedVal = pendingEdits[currentCell.rowKey]?.[nextCol.name]
          nextVal =
            editedVal !== undefined
              ? editedVal
              : origRow
                ? origRow[nextColIdx]
                : ""
        }

        setEditingCell({
          rowKey: currentCell.rowKey,
          colName: nextCol.name,
          isNew: currentCell.isNew,
          initialValue: nextVal,
        })
        setSelectedCell({
          rowKey: currentCell.rowKey,
          colName: nextCol.name,
        })
        setCellDraftValue(
          nextVal === null || nextVal === undefined ? "" : String(nextVal),
        )
      }
    }
  }

  // Start editing a specific cell
  const startEditingCell = (
    rowKey: string,
    colName: string,
    isNew: boolean,
    currentVal: any,
    cellWidth?: number,
  ) => {
    if (!hasPrimaryKey || deletedRowKeys.has(rowKey)) return

    // Auto Increment columns cannot be manually edited on added rows
    const colDetails =
      internalDetails?.columns?.find(
        (c) => c.name.toLowerCase() === colName.toLowerCase(),
      ) ||
      queryResult?.columns?.find(
        (c) => c.name.toLowerCase() === colName.toLowerCase(),
      )
    if (isNew && isAutoIncrementColumn(colDetails)) {
      return
    }

    if (cellWidth) {
      setLockedCellWidth(cellWidth)
    }
    setEditingCell({
      rowKey,
      colName,
      isNew,
      initialValue: currentVal,
    })
    setSelectedCell({
      rowKey,
      colName,
    })
    setCellDraftValue(
      currentVal === null || currentVal === undefined ? "" : String(currentVal),
    )
  }

  // Atomic Transaction Batch Commit
  const handleCommit = async () => {
    if (pendingChangeCount === 0 || isCommitting || !hasPrimaryKey) return

    const quoteIdent = (name: string) =>
      isMySQL
        ? `\`${name.replace(/`/g, "``")}\``
        : `"${name.replace(/"/g, '""')}"`

    const quoteVal = (val: any, colName?: string) => {
      if (val === null || val === undefined) return "NULL"
      if (typeof val === "boolean")
        return isMySQL ? (val ? "1" : "0") : val ? "TRUE" : "FALSE"
      if (typeof val === "number") return `${val}`
      const str = String(val).trim()
      if (str.toUpperCase() === "NULL") return "NULL"

      const col = colName
        ? internalDetails?.columns?.find(
            (c) => c.name.toLowerCase() === colName.toLowerCase(),
          ) ||
          queryResult?.columns?.find(
            (c) => c.name.toLowerCase() === colName.toLowerCase(),
          )
        : undefined
      const kind = col
        ? classifyColumnEditor(col, internalDetails?.constraints).kind
        : undefined

      if (kind === "boolean") {
        if (str.toLowerCase() === "true" || str === "1")
          return isMySQL ? "1" : "TRUE"
        if (str.toLowerCase() === "false" || str === "0")
          return isMySQL ? "0" : "FALSE"
        return "NULL"
      }

      if (kind === "date" || kind === "time" || kind === "datetime") {
        if (str === "") return "NULL"
        return `'${str.replace(/'/g, "''")}'`
      }

      if (str === "") {
        return (col && "isNullable" in col ? col.isNullable : true)
          ? "NULL"
          : "''"
      }

      return `'${str.replace(/'/g, "''")}'`
    }

    const tableRef = isMySQL
      ? schema
        ? `\`${schema}\`.\`${table}\``
        : `\`${table}\``
      : schema
        ? `"${schema}"."${table}"`
        : `"${table}"`

    const statements: string[] = []

    // Merge any active in-flight editing draft before building statements
    const effectiveAddedRows = addedRows.map((row) =>
      editingCell && editingCell.isNew && row.id === editingCell.rowKey
        ? {
            ...row,
            values: { ...row.values, [editingCell.colName]: cellDraftValue },
          }
        : row,
    )

    // Pre-commit validation: Ensure required (NOT NULL without default) columns on added rows
    // have values, preventing invalid INSERTs that would fail and unnecessarily increment auto-increment sequences.
    for (const newRow of effectiveAddedRows) {
      for (const col of internalDetails?.columns || []) {
        if (
          !col.isNullable &&
          !col.defaultValue &&
          !isAutoIncrementColumn(col)
        ) {
          const val = newRow.values[col.name]
          if (val === undefined || val === null || String(val).trim() === "") {
            setCommitError({
              message: `Column "${col.name}" is required (NOT NULL) and cannot be empty.`,
            })
            setEditingCell({
              rowKey: newRow.id,
              colName: col.name,
              isNew: true,
              initialValue: "",
            })
            setSelectedCell({
              rowKey: newRow.id,
              colName: col.name,
            })
            setCellDraftValue("")
            return
          }
        }
      }
    }

    const effectiveEdits: Record<string, Record<string, any>> = {}
    for (const [rKey, edits] of Object.entries(pendingEdits)) {
      effectiveEdits[rKey] = { ...edits }
    }
    if (editingCell && !editingCell.isNew) {
      const origRow = originalRowMap.get(editingCell.rowKey)
      const colIdx =
        queryResult?.columns?.findIndex(
          (c) => c.name === editingCell.colName,
        ) ?? -1
      const origVal = origRow && colIdx >= 0 ? origRow[colIdx] : undefined
      const origStr =
        origVal === null || origVal === undefined ? "" : String(origVal)
      if (cellDraftValue === origStr) {
        if (effectiveEdits[editingCell.rowKey]) {
          delete effectiveEdits[editingCell.rowKey][editingCell.colName]
          if (Object.keys(effectiveEdits[editingCell.rowKey]).length === 0) {
            delete effectiveEdits[editingCell.rowKey]
          }
        }
      } else {
        effectiveEdits[editingCell.rowKey] = {
          ...(effectiveEdits[editingCell.rowKey] || {}),
          [editingCell.colName]: cellDraftValue,
        }
      }
    }

    // 1. INSERT statements for effectiveAddedRows
    for (const newRow of effectiveAddedRows) {
      const keys = Object.keys(newRow.values).filter((k) => {
        if (newRow.values[k] === undefined || newRow.values[k] === "")
          return false
        const colDetails = internalDetails?.columns?.find(
          (c) => c.name.toLowerCase() === k.toLowerCase(),
        )
        // Auto Increment columns are excluded from INSERT statements so the database assigns values
        if (isAutoIncrementColumn(colDetails)) return false
        return true
      })
      if (keys.length > 0) {
        const cols = keys.map((k) => quoteIdent(k)).join(", ")
        const vals = keys.map((k) => quoteVal(newRow.values[k], k)).join(", ")
        statements.push(`INSERT INTO ${tableRef} (${cols}) VALUES (${vals});`)
      } else {
        if (isMySQL) {
          statements.push(`INSERT INTO ${tableRef} () VALUES ();`)
        } else {
          statements.push(`INSERT INTO ${tableRef} DEFAULT VALUES;`)
        }
      }
    }

    // 2. UPDATE statements for effectiveEdits
    for (const [rKey, edits] of Object.entries(effectiveEdits)) {
      if (deletedRowKeys.has(rKey)) continue
      const origRow = originalRowMap.get(rKey)
      if (!origRow) continue

      const setPairs = Object.entries(edits)
        .map(([col, val]) => `${quoteIdent(col)} = ${quoteVal(val, col)}`)
        .join(", ")

      const whereClauses = pkIndices
        .map(
          (colIdx, i) =>
            `${quoteIdent(primaryKeyCols[i])} = ${quoteVal(origRow[colIdx], primaryKeyCols[i])}`,
        )
        .join(" AND ")

      statements.push(
        `UPDATE ${tableRef} SET ${setPairs} WHERE ${whereClauses};`,
      )
    }

    // 3. DELETE statements for deletedRowKeys
    for (const rKey of deletedRowKeys) {
      const origRow = originalRowMap.get(rKey)
      if (!origRow) continue

      const whereClauses = pkIndices
        .map(
          (colIdx, i) =>
            `${quoteIdent(primaryKeyCols[i])} = ${quoteVal(origRow[colIdx], primaryKeyCols[i])}`,
        )
        .join(" AND ")

      statements.push(`DELETE FROM ${tableRef} WHERE ${whereClauses};`)
    }

    if (statements.length === 0) return

    setIsCommitting(true)
    setCommitError(null)

    try {
      const result = await DatabaseService.ExecuteBatchForDatabase(
        sourceId,
        database,
        schema,
        statements,
      )

      if (result && result.success) {
        setAddedRows([])
        setPendingEdits({})
        setDeletedRowKeys(new Set())
        setSelectedRowKeys(new Set())
        setEditingCell(null)
        setSelectedCell(null)
        onRefresh()
      } else {
        setCommitError({
          message:
            result?.error || "Batch transaction failed and was rolled back.",
          failedStatement: result?.failedStatement,
          failedIndex: result?.failedIndex,
        })
      }
    } catch (err: any) {
      setCommitError({
        message: err?.message || String(err),
      })
    } finally {
      setIsCommitting(false)
    }
  }

  // Row selection toggling
  const handleToggleSelectRow = (rowKey: string) => {
    setSelectedRowKeys((prev) => {
      const next = new Set(prev)
      if (next.has(rowKey)) {
        next.delete(rowKey)
      } else {
        next.add(rowKey)
      }
      return next
    })
  }

  // Prepare table data rows (existing + added rows)
  interface GridRowItem {
    key: string
    isNew: boolean
    isDeleted: boolean
    cells: Record<string, any>
    rawRow?: any[]
  }

  const allGridRows: GridRowItem[] = useMemo(() => {
    const list: GridRowItem[] = []

    // Existing rows from queryResult
    if (queryResult?.rows && queryResult.columns) {
      queryResult.rows.forEach((r, idx) => {
        if (!r) return
        const key = getRowKey(r, idx)
        const isDeleted = deletedRowKeys.has(key)
        const cells: Record<string, any> = {}

        queryResult.columns!.forEach((col, colIdx) => {
          const editedVal = pendingEdits[key]?.[col.name]
          cells[col.name] = editedVal !== undefined ? editedVal : r[colIdx]
        })

        list.push({
          key,
          isNew: false,
          isDeleted,
          cells,
          rawRow: r,
        })
      })
    }

    // Added rows
    addedRows.forEach((ar) => {
      list.push({
        key: ar.id,
        isNew: true,
        isDeleted: false,
        cells: ar.values,
      })
    })

    return list
  }, [
    queryResult?.rows,
    queryResult?.columns,
    addedRows,
    pendingEdits,
    deletedRowKeys,
    pkIndices,
  ])

  // Apply row filtering
  const filteredGridRows = useMemo(() => {
    const query = gridFilter.trim().toLowerCase()
    if (!query) return allGridRows

    return allGridRows.filter((item) => {
      // Exclude deleted rows from active filter results per specification
      if (item.isDeleted) return false

      return Object.values(item.cells).some((val) => {
        if (val === null || val === undefined) return false
        return String(val).toLowerCase().includes(query)
      })
    })
  }, [allGridRows, gridFilter])

  // Select/Deselect all visible non-deleted rows
  const isAllSelected =
    filteredGridRows.length > 0 &&
    filteredGridRows.every((r) => selectedRowKeys.has(r.key))

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedRowKeys(new Set())
    } else {
      const next = new Set<string>()
      filteredGridRows.forEach((r) => next.add(r.key))
      setSelectedRowKeys(next)
    }
  }

  // CSV / JSON Export
  const handleExportCsv = () => {
    if (isRedis) {
      if (!redisData?.jsonString) return
      const blob = new Blob([redisData.jsonString], {
        type: "application/json;charset=utf-8;",
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `${table}_${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      return
    }

    if (!queryResult?.columns || filteredGridRows.length === 0) return
    const colNames = queryResult.columns.map((c) => c.name)
    const rowValues = filteredGridRows.map((item) =>
      colNames.map((colName) => item.cells[colName]),
    )
    exportToCsv(
      `${table}_export_${new Date().toISOString().slice(0, 10)}.csv`,
      colNames,
      rowValues,
    )
  }

  return (
    <div className="flex-1 flex flex-col bg-base h-full overflow-hidden select-none">
      {/* 1. Main Action Toolbar */}
      <TableToolbar
        isQueryRunning={isQueryRunning}
        isRefreshing={isRefreshing}
        refreshRotation={refreshRotation}
        hasPrimaryKey={hasPrimaryKey}
        selectedRowKeysCount={selectedRowKeys.size}
        pendingChangeCount={pendingChangeCount}
        isCommitting={isCommitting}
        filteredRowCount={
          isRedis
            ? redisData?.itemCount ?? (queryResult?.rows?.length || 0)
            : filteredGridRows.length
        }
        gridFilter={gridFilter}
        isConsoleOpen={isConsoleOpen}
        isGridMaximized={isGridMaximized}
        isRedis={isRedis}
        onRun={() => handleRun()}
        onRefreshClick={handleRefreshClick}
        onStop={onStop}
        onAddRow={handleAddRow}
        onDeleteRow={handleDeleteRow}
        onRevert={handleRevert}
        onCommit={handleCommit}
        onExportCsv={handleExportCsv}
        onGridFilterChange={setGridFilter}
        onToggleConsole={() => setIsConsoleOpen(!isConsoleOpen)}
        onToggleMaximizeGrid={() => setIsGridMaximized(!isGridMaximized)}
      />

      {/* 2. SQL Console Drawer (omitted for Redis key viewer) */}
      {!isRedis && (
        <TableConsoleDrawer
          isGridMaximized={isGridMaximized}
          isConsoleOpen={isConsoleOpen}
          consoleHeight={consoleHeight}
          editorQuery={editorQuery}
          displaySql={displaySql}
          engine={engine}
          effectiveSchema={effectiveSchema}
          schema={schema}
          database={database}
          onOpenConsole={() => setIsConsoleOpen(true)}
          onEditorQueryChange={handleEditorQueryChange}
          onRun={handleRun}
          onMouseDownSplitter={handleMouseDownSplitter}
        />
      )}

      {/* 3. Banners & Notifications */}
      {/* No Primary Key Warning Banner (omitted for Redis) */}
      {!isRedis &&
        !hasPrimaryKey &&
        queryResult &&
        queryResult.columns &&
        queryResult.columns.length > 0 && (
          <div className="px-3.5 py-1.5 bg-[#E6B450]/10 border-b border-[#E6B450]/20 flex items-center gap-2 text-xs text-status-warning shrink-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Read-only: This table has no primary key. Add a primary key to
              enable inline editing, row additions, and deletions.
            </span>
          </div>
        )}

      {/* Commit Error Banner */}
      {commitError && (
        <div className="px-3.5 py-2 bg-red-500/10 border-b border-red-500/30 text-xs text-red-200 shrink-0">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <XCircle className="w-4 h-4 text-red-400 shrink-0" />
              <div className="font-medium text-red-300 truncate leading-tight">
                Commit failed
                {commitError.failedIndex !== undefined
                  ? ` at statement #${commitError.failedIndex + 1}`
                  : ""}
                : {commitError.message}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCommitError(null)}
              className="text-muted hover:text-primary p-1 -mr-1 rounded hover:bg-red-500/20 transition shrink-0 flex items-center justify-center cursor-pointer"
              title="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {commitError.failedStatement && (
            <pre className="font-mono text-[11px] text-red-400/90 mt-2 ml-6 whitespace-pre-wrap max-h-20 overflow-auto bg-black/30 p-1.5 rounded border border-red-500/20">
              {commitError.failedStatement}
            </pre>
          )}
        </div>
      )}

      {/* Query Error Banner */}
      {queryError && (
        <div className="p-3 m-2 rounded bg-red-500/10 border border-red-500/30 text-red-200 shrink-0">
          <div className="flex items-center gap-2 font-semibold text-xs mb-1">
            <XCircle className="w-4 h-4 text-red-400" />
            <span>Execution Failed</span>
          </div>
          <pre className="font-mono text-xs whitespace-pre-wrap mt-1 bg-black/20 p-2 rounded border border-red-500/20 text-red-300">
            {queryError}
          </pre>
        </div>
      )}

      {/* 4. Interactive Data View: Redis Read-Only JSON Viewer vs Relational Data Grid */}
      {isRedis ? (
        <div className="flex-1 flex flex-col min-h-0 bg-base overflow-hidden">
          {/* Key Metadata Header Bar */}
          <div className="h-9 px-3 bg-surface border-b border-border-base flex items-center justify-between shrink-0 gap-2 text-xs">
            {/* Left: Clean Key Title & Metadata without boxed clutter */}
            <div className="flex items-center gap-2.5 overflow-hidden min-w-0">
              <div
                className="flex items-center gap-1.5 min-w-0"
                title={table}
              >
                <Key className="w-3.5 h-3.5 text-status-warning shrink-0" />
                <span className="font-mono font-medium text-xs text-primary truncate max-w-[280px] sm:max-w-[380px] md:max-w-[480px]">
                  {table}
                </span>
              </div>

              <span className="px-1.5 py-0.5 rounded bg-accent/15 text-accent text-[10px] font-mono font-bold uppercase tracking-wider shrink-0">
                {keyTypeDisplay}
              </span>

              <div className="flex items-center gap-1.5 text-[11px] font-mono text-muted shrink-0">
                <span>db{database || "0"}</span>
                <span className="text-muted/40">•</span>
                <span>TTL: {keyTtlDisplay}</span>
              </div>
            </div>

            {/* Right: Consistent icon actions matching TableToolbar */}
            <div className="flex items-center gap-1 shrink-0">
              {/* Data View Mode Dropdown: JSON vs string */}
              <div className="relative" ref={modeDropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsModeDropdownOpen(!isModeDropdownOpen)}
                  className="flex items-center gap-1 px-2 py-1 rounded hover:bg-elevated text-xs font-mono text-secondary hover:text-primary transition cursor-pointer select-none"
                  title="Switch data view mode"
                >
                  <span className="font-medium text-accent">
                    {redisViewMode === "json" ? "JSON" : "string"}
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 text-muted transition-transform duration-150 ${
                      isModeDropdownOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isModeDropdownOpen && (
                  <div className="absolute top-full right-0 mt-1 w-28 rounded-md bg-surface border border-border-base shadow-xl py-1 z-50 text-xs font-mono animate-in fade-in duration-75">
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditingRedis) {
                          try {
                            const currentVal =
                              redisEditorHandleRef.current?.getValue() ??
                              editedRedisContent
                            const formatted = JSON.stringify(
                              JSON.parse(currentVal),
                              null,
                              2,
                            )
                            redisEditorHandleRef.current?.setValue(formatted)
                          } catch {
                            // Leave as-is if invalid JSON
                          }
                        }
                        setRedisViewMode("json")
                        setIsModeDropdownOpen(false)
                      }}
                      className={`w-full text-left px-2.5 py-1.5 flex items-center justify-between hover:bg-hover transition cursor-pointer ${
                        redisViewMode === "json"
                          ? "text-accent font-semibold bg-elevated/40"
                          : "text-primary"
                      }`}
                    >
                      <span>JSON</span>
                      {redisViewMode === "json" && (
                        <Check className="w-3.5 h-3.5 text-accent shrink-0" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRedisViewMode("string")
                        setIsModeDropdownOpen(false)
                      }}
                      className={`w-full text-left px-2.5 py-1.5 flex items-center justify-between hover:bg-hover transition cursor-pointer ${
                        redisViewMode === "string"
                          ? "text-accent font-semibold bg-elevated/40"
                          : "text-primary"
                      }`}
                    >
                      <span>string</span>
                      {redisViewMode === "string" && (
                        <Check className="w-3.5 h-3.5 text-accent shrink-0" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Search / Find in Redis Value */}
              <button
                type="button"
                onClick={() => redisEditorHandleRef.current?.openSearch()}
                className="p-1.5 text-muted hover:text-primary hover:bg-elevated rounded transition cursor-pointer flex items-center justify-center shrink-0"
                title="Find in value (⌘F)"
              >
                <Search className="w-3.5 h-3.5" />
              </button>

              {/* Icon-only Copy Button */}
              <button
                type="button"
                onClick={handleCopyContent}
                className="p-1.5 text-muted hover:text-primary hover:bg-elevated rounded transition cursor-pointer flex items-center justify-center shrink-0"
                title={
                  isContentCopied
                    ? "Copied to clipboard!"
                    : redisViewMode === "json"
                      ? "Copy formatted JSON"
                      : "Copy raw string"
                }
              >
                {isContentCopied ? (
                  <Check className="w-3.5 h-3.5 text-status-success" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* JSON / String Viewer or Active Text Editor Body */}
          {redisData ? (
            <div className="flex-1 flex flex-col min-h-0 bg-base relative overflow-hidden">
              {redisValidationError && (
                <div className="px-3.5 py-1.5 bg-status-danger-bg border-b border-status-danger/30 text-status-danger text-xs font-mono flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="font-semibold shrink-0">JSON Error:</span>
                    <span className="truncate">{redisValidationError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRedisValidationError(null)}
                    className="text-status-danger hover:opacity-80 p-0.5 cursor-pointer shrink-0 ml-2"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <div className="flex-1 relative min-h-0 flex flex-col">
                {/* In-Editor Redis Action Controls (Top-Right Corner) */}
                <div className="absolute top-1.5 right-4 z-30 select-none flex items-center justify-end h-5">
                  {isEditingRedis ? (
                    <div className="flex items-center gap-2.5 h-full">
                      <button
                        type="button"
                        onClick={handleCancelEditing}
                        disabled={isSavingRedis}
                        className="h-5 flex items-center text-xs font-medium text-muted hover:text-primary transition cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveRedisContent()}
                        disabled={isSavingRedis || (!isRedisDirty && !redisSaveSuccess)}
                        className={`h-5 flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer ${
                          redisSaveSuccess
                            ? "text-status-success"
                            : isRedisDirty
                              ? "text-accent hover:text-accent-hover"
                              : "text-muted/40 cursor-not-allowed"
                        }`}
                      >
                        {isSavingRedis ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : redisSaveSuccess ? (
                          <Check className="w-3 h-3 text-status-success" />
                        ) : null}
                        <span>{redisSaveSuccess ? "Saved" : "Save"}</span>
                      </button>
                    </div>
                  ) : keyTypeDisplay === "STRING" ? (
                    <button
                      type="button"
                      onClick={handleStartEditing}
                      className="h-5 flex items-center text-xs font-medium text-primary hover:text-accent transition cursor-pointer select-none"
                    >
                      Edit
                    </button>
                  ) : null}
                </div>
                <RedisValueEditor
                  ref={redisEditorHandleRef}
                  value={isEditingRedis ? editedRedisContent : redisFilteredContent}
                  mode={redisViewMode}
                  readOnly={!isEditingRedis}
                  onSave={(val) => void handleSaveRedisContent(val)}
                  onCancel={handleCancelEditing}
                  onDirtyChange={(dirty) => {
                    setIsRedisDirty(dirty)
                    if (redisValidationError) setRedisValidationError(null)
                  }}
                  placeholder={
                    redisViewMode === "json"
                      ? '{\n  "key": "value"\n}'
                      : "Enter string value..."
                  }
                />
              </div>
            </div>
          ) : !isConnected ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted">
              <Database className="w-8 h-8 text-faint mb-2.5 opacity-60" />
              <p className="text-xs text-primary font-medium">
                Redis connection is inactive
              </p>
              <p className="text-[11px] text-muted mt-1 max-w-sm">
                Click Connect or Run to activate the connection and load key
                data for &ldquo;{table}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => (onConnect ? onConnect() : handleRun())}
                className="mt-3.5 px-3 py-1.5 rounded bg-elevated hover:bg-hover text-primary border border-border-base font-medium text-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <Play className="w-3 h-3 text-accent fill-accent" />
                <span>Connect &amp; Load Key</span>
              </button>
            </div>
          ) : isExecuting ? (
            <div className="h-full flex items-center justify-center p-6 text-muted gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-accent" />
              <span>Fetching key data...</span>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted">
              <p className="text-xs">No value returned or key does not exist</p>
              <p className="text-[11px] text-faint mt-0.5">
                Click Run to query key
              </p>
            </div>
          )}
        </div>
      ) : (
        <div
          ref={gridContainerRef}
          className="flex-1 overflow-auto bg-base relative"
        >
        {queryResult &&
        queryResult.columns &&
        queryResult.columns.length > 0 ? (
          <table className="w-full text-left border-collapse text-xs font-mono">
            <thead className="sticky top-0 bg-surface border-b border-border-base text-muted select-none z-10">
              <tr>
                {/* Checkbox Column */}
                <th className="w-8 px-2 py-1.5 text-center border-r border-border-base">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={handleToggleSelectAll}
                    disabled={!hasPrimaryKey}
                    className="accent-[#4FA39C] cursor-pointer"
                  />
                </th>

                {/* Data Columns (No # numbering column per user request) */}
                {queryResult.columns.map((col, idx) => {
                  const isPk = primaryKeyCols.some(
                    (pk) => pk.toLowerCase() === col.name.toLowerCase(),
                  )
                  return (
                    <th
                      key={idx}
                      className="px-3 py-1.5 border-r border-border-base whitespace-nowrap"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {isPk && (
                            <span title="Primary Key">
                              <Key className="w-3 h-3 text-status-warning shrink-0" />
                            </span>
                          )}
                          <span className="text-primary font-medium font-sans">
                            {col.name}
                          </span>
                        </div>
                        <span className="text-[10px] text-muted font-normal uppercase">
                          {col.dataType}
                        </span>
                      </div>
                    </th>
                  )
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-[#201F1C]">
              {filteredGridRows.map((rowItem) => {
                const isSelected = selectedRowKeys.has(rowItem.key)
                const isRowEditing = editingCell?.rowKey === rowItem.key
                const isGridEditing = editingCell !== null

                // Row background styling based on state (DataGrip convention)
                let rowBg = isSelected
                  ? "bg-[#282723]/30 hover:bg-hover/50"
                  : "hover:bg-elevated/60"
                if (rowItem.isNew) {
                  rowBg =
                    "bg-[rgba(126,159,133,0.15)] hover:bg-[rgba(126,159,133,0.22)]"
                } else if (rowItem.isDeleted) {
                  rowBg =
                    "bg-[rgba(201,122,114,0.15)] hover:bg-[rgba(201,122,114,0.22)]"
                }

                // Dim non-active rows only while a cell is in State B (overflow overlay) to focus attention on the active row
                const rowDimClass =
                  isGridEditing && isOverflowing && !isRowEditing
                    ? "opacity-35"
                    : "opacity-100"

                return (
                  <tr
                    key={rowItem.key}
                    className={`${rowBg} ${rowDimClass} transition-opacity duration-150 select-text`}
                  >
                    {/* Checkbox */}
                    <td className="px-2 py-1.5 text-center border-r border-border-subtle">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectRow(rowItem.key)}
                        disabled={!hasPrimaryKey}
                        className="accent-[#4FA39C] cursor-pointer"
                      />
                    </td>

                    {/* Cell values */}
                    {queryResult.columns!.map((col, colIdx) => {
                      const cellValue = rowItem.cells[col.name]
                      const isEdited =
                        !rowItem.isNew &&
                        isCellDirty(rowItem.key, col.name, colIdx)

                      const isCurrentlyEditing =
                        editingCell?.rowKey === rowItem.key &&
                        editingCell?.colName === col.name

                      const isSelectedCell =
                        selectedCell?.rowKey === rowItem.key &&
                        selectedCell?.colName === col.name

                      const colDetails = internalDetails?.columns?.find(
                        (c) => c.name.toLowerCase() === col.name.toLowerCase(),
                      )
                      const isAutoIncNew =
                        rowItem.isNew &&
                        isAutoIncrementColumn(colDetails || col)
                      const editorKind = classifyColumnEditor(
                        colDetails || {
                          name: col.name,
                          dataType: col.dataType,
                        },
                        internalDetails?.constraints,
                        cellValue,
                      )

                      // Cell background styling based on active editing, selected, or pending edit states
                      let defaultCursor = rowItem.isNew
                        ? editorKind.kind === "text"
                          ? "cursor-text"
                          : "cursor-pointer"
                        : "cursor-default"

                      let cellClass = isAutoIncNew
                        ? "px-3 py-1.5 border-r border-border-subtle whitespace-nowrap relative cursor-not-allowed select-none max-w-sm truncate text-muted"
                        : `px-3 py-1.5 border-r border-border-subtle whitespace-nowrap relative ${defaultCursor} select-text`

                      if (isCurrentlyEditing) {
                        if (editorKind.kind !== "text") {
                          cellClass += " z-50 overflow-visible"
                          if (isEdited) {
                            cellClass +=
                              " bg-[rgba(230,180,80,0.18)] text-primary"
                          } else if (isSelectedCell) {
                            cellClass +=
                              " bg-[rgba(79,163,156,0.12)] text-primary"
                          }
                        } else if (isOverflowing) {
                          // State B: overlay needs overflow-visible and z-40 to cover neighboring cells
                          cellClass += " z-40 overflow-visible"
                        } else {
                          // State A: inside cell bounds, visually identical to display cell
                          cellClass += " max-w-sm truncate"
                          if (isEdited) {
                            cellClass +=
                              " bg-[rgba(230,180,80,0.18)] text-primary"
                          } else if (isSelectedCell) {
                            cellClass +=
                              " bg-[rgba(79,163,156,0.12)] text-primary"
                          }
                        }
                      } else {
                        cellClass += " max-w-sm truncate"
                        if (isSelectedCell) {
                          if (isEdited) {
                            cellClass +=
                              " bg-[rgba(230,180,80,0.28)] text-primary"
                          } else {
                            cellClass +=
                              " bg-[rgba(79,163,156,0.12)] text-primary"
                          }
                        } else if (isEdited) {
                          cellClass +=
                            " bg-[rgba(230,180,80,0.18)] text-primary"
                        }
                      }

                      if (rowItem.isDeleted) {
                        cellClass += " line-through text-[#8E8B82]"
                      }

                      return (
                        <td
                          key={col.name}
                          ref={isCurrentlyEditing ? activeTdRef : undefined}
                          className={cellClass}
                          style={
                            isCurrentlyEditing && lockedCellWidth
                              ? {
                                  width: `${lockedCellWidth}px`,
                                  minWidth: `${lockedCellWidth}px`,
                                  maxWidth: `${lockedCellWidth}px`,
                                }
                              : undefined
                          }
                          onClick={(e) => {
                            if (isCurrentlyEditing) return
                            if (editingCell) {
                              const activeColDetails =
                                internalDetails?.columns?.find(
                                  (c) =>
                                    c.name.toLowerCase() ===
                                    editingCell.colName.toLowerCase(),
                                )
                              const activeColDef = activeColDetails ||
                                queryResult?.columns?.find(
                                  (c) =>
                                    c.name.toLowerCase() ===
                                    editingCell.colName.toLowerCase(),
                                ) || {
                                  name: editingCell.colName,
                                  dataType: "text",
                                }
                              const activeEditorKind = classifyColumnEditor(
                                activeColDef,
                                internalDetails?.constraints,
                              )
                              const isPopover =
                                activeEditorKind.kind === "date" ||
                                activeEditorKind.kind === "time" ||
                                activeEditorKind.kind === "datetime" ||
                                activeEditorKind.kind === "boolean" ||
                                activeEditorKind.kind === "enum"

                              if (isPopover) {
                                cancelEditingCell()
                              } else {
                                commitCellDraft()
                              }
                            }
                            setSelectedCell({
                              rowKey: rowItem.key,
                              colName: col.name,
                            })

                            if (
                              rowItem.isNew &&
                              !isAutoIncNew &&
                              hasPrimaryKey &&
                              !rowItem.isDeleted
                            ) {
                              const currentWidth =
                                e.currentTarget.getBoundingClientRect().width
                              startEditingCell(
                                rowItem.key,
                                col.name,
                                rowItem.isNew,
                                cellValue,
                                currentWidth,
                              )
                            }
                          }}
                          title={
                            isAutoIncNew
                              ? "Auto Increment: Managed automatically by database on save"
                              : undefined
                          }
                          onDoubleClick={(e) => {
                            if (
                              hasPrimaryKey &&
                              !rowItem.isDeleted &&
                              !isAutoIncNew
                            ) {
                              const currentWidth =
                                e.currentTarget.getBoundingClientRect().width
                              startEditingCell(
                                rowItem.key,
                                col.name,
                                rowItem.isNew,
                                cellValue,
                                currentWidth,
                              )
                            }
                          }}
                        >
                          {isCurrentlyEditing ? (
                            editorKind.kind === "boolean" ? (
                              <div className="relative w-full h-full min-w-0 flex items-center justify-between">
                                <div className="truncate font-mono text-xs">
                                  {cellDraftValue === "true" ? (
                                    <span className="text-status-success font-mono text-xs">
                                      true
                                    </span>
                                  ) : cellDraftValue === "false" ? (
                                    <span className="text-status-danger font-mono text-xs">
                                      false
                                    </span>
                                  ) : (
                                    <span className="text-faint italic text-[11px]">
                                      NULL
                                    </span>
                                  )}
                                </div>
                                <ChevronDown className="w-3 h-3 text-muted shrink-0 ml-1 opacity-70" />
                                <BooleanCellEditor
                                  currentValue={cellDraftValue}
                                  isNullable={colDetails?.isNullable ?? true}
                                  onCommit={(newVal) => {
                                    setCellDraftValue(newVal)
                                    commitCellDraft(undefined, newVal)
                                  }}
                                  onCancel={cancelEditingCell}
                                />
                              </div>
                            ) : editorKind.kind === "enum" ? (
                              <div className="relative w-full h-full min-w-0 flex items-center justify-between">
                                <div className="truncate font-mono text-xs text-primary">
                                  {cellValue !== null &&
                                  cellValue !== undefined &&
                                  String(cellValue).toUpperCase() !== "NULL" &&
                                  String(cellValue) !== "" ? (
                                    String(cellValue)
                                  ) : (
                                    <span className="text-faint italic text-[11px]">
                                      NULL
                                    </span>
                                  )}
                                </div>
                                <ChevronDown className="w-3 h-3 text-muted shrink-0 ml-1 opacity-70" />
                                <EnumCellEditor
                                  options={editorKind.options || []}
                                  currentValue={cellValue}
                                  isNullable={colDetails?.isNullable ?? true}
                                  onCommit={(newVal) => {
                                    setCellDraftValue(newVal)
                                    commitCellDraft(undefined, newVal)
                                  }}
                                  onCancel={cancelEditingCell}
                                />
                              </div>
                            ) : editorKind.kind === "date" ||
                              editorKind.kind === "time" ||
                              editorKind.kind === "datetime" ? (
                              <div className="relative w-full h-full min-w-0 flex items-center justify-between">
                                <div className="truncate font-mono text-xs text-primary">
                                  {cellValue !== null &&
                                  cellValue !== undefined &&
                                  String(cellValue).toUpperCase() !== "NULL" &&
                                  String(cellValue) !== "" ? (
                                    String(cellValue)
                                  ) : (
                                    <span className="text-faint italic text-[11px]">
                                      NULL
                                    </span>
                                  )}
                                </div>
                                {editorKind.kind === "time" ? (
                                  <Clock className="w-3 h-3 text-muted shrink-0 ml-1 opacity-70" />
                                ) : (
                                  <Calendar className="w-3 h-3 text-muted shrink-0 ml-1 opacity-70" />
                                )}
                                <DateTimeCellEditor
                                  mode={editorKind.kind}
                                  currentValue={cellValue}
                                  isNullable={colDetails?.isNullable ?? true}
                                  onCommit={(newVal) => {
                                    setCellDraftValue(newVal)
                                    commitCellDraft(undefined, newVal)
                                  }}
                                  onCancel={cancelEditingCell}
                                />
                              </div>
                            ) : (
                              <>
                                {/* Static invisible placeholder in normal document flow ensuring the cell & column retain exact geometry */}
                                <span className="invisible pointer-events-none select-none truncate block max-w-full font-mono text-xs">
                                  {cellValue === null || cellValue === undefined
                                    ? "NULL"
                                    : typeof cellValue === "boolean"
                                      ? cellValue
                                        ? "true"
                                        : "false"
                                      : String(cellValue)}
                                </span>

                                {/* Unified Overlay Container for both State A and State B - NO UNMOUNTING */}
                                <div
                                  className={`absolute inline-grid items-center rounded-none ${
                                    isOverflowing
                                      ? "top-[-1px] left-[-1px] h-[calc(100%+2px)] z-50 bg-[#1E1D1A] border border-border-hover shadow-lg shadow-black/50"
                                      : "inset-0 w-full h-full z-30 bg-transparent border-0 shadow-none"
                                  }`}
                                  style={{
                                    minWidth: isOverflowing
                                      ? "calc(100% + 2px)"
                                      : "100%",
                                    maxWidth: isOverflowing
                                      ? `${maxOverlayWidth}px`
                                      : "100%",
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                  onDoubleClick={(e) => e.stopPropagation()}
                                >
                                  {/* Ghost sizer dictates grid width based on content */}
                                  <span
                                    ref={ghostSpanRef}
                                    className="invisible col-start-1 row-start-1 whitespace-pre font-mono text-xs px-3 py-1.5 pointer-events-none select-none"
                                  >
                                    {cellDraftValue || " "}
                                  </span>

                                  {/* Active text input - SINGLE STABLE COMPONENT NEVER UNMOUNTED */}
                                  <input
                                    ref={editInputRef}
                                    type="text"
                                    value={cellDraftValue}
                                    onChange={(e) => {
                                      setCellDraftValue(e.target.value)
                                      if (
                                        e.target.scrollLeft !== 0 &&
                                        (!ghostSpanRef.current ||
                                          ghostSpanRef.current.offsetWidth <
                                            maxOverlayWidth)
                                      ) {
                                        e.target.scrollLeft = 0
                                      }
                                    }}
                                    onBlur={() => commitCellDraft()}
                                    onKeyDown={handleCellKeyDown}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      if (
                                        e.currentTarget.scrollLeft !== 0 &&
                                        (!ghostSpanRef.current ||
                                          ghostSpanRef.current.offsetWidth <
                                            maxOverlayWidth)
                                      ) {
                                        e.currentTarget.scrollLeft = 0
                                      }
                                    }}
                                    onScroll={(e) => {
                                      if (
                                        e.currentTarget.scrollLeft !== 0 &&
                                        (!ghostSpanRef.current ||
                                          ghostSpanRef.current.offsetWidth <
                                            maxOverlayWidth)
                                      ) {
                                        e.currentTarget.scrollLeft = 0
                                      }
                                    }}
                                    onSelect={(e) => {
                                      const target =
                                        e.currentTarget as HTMLInputElement
                                      if (
                                        target.scrollLeft !== 0 &&
                                        (!ghostSpanRef.current ||
                                          ghostSpanRef.current.offsetWidth <
                                            maxOverlayWidth)
                                      ) {
                                        target.scrollLeft = 0
                                      }
                                    }}
                                    onDoubleClick={(e) => e.stopPropagation()}
                                    className="col-start-1 row-start-1 w-full h-full min-w-0 m-0 p-0 box-border bg-transparent text-primary outline-none border-none ring-0 rounded-none pl-3 pr-2 py-1.5 font-mono text-xs cursor-text overflow-x-hidden"
                                  />
                                </div>
                              </>
                            )
                          ) : (
                            <span>
                              {isAutoIncNew ? (
                                <span
                                  className="text-muted italic text-[11px] font-mono select-none px-1.5 py-0.5 rounded bg-[#201F1C]/70 border border-border-base"
                                  title="Auto Increment: Value generated automatically by database on save"
                                >
                                  AUTO
                                </span>
                              ) : cellValue === null ||
                                cellValue === undefined ||
                                String(cellValue).toUpperCase() === "NULL" ||
                                (editorKind.kind !== "text" &&
                                  cellValue === "") ? (
                                <span className="text-faint italic text-[11px]">
                                  NULL
                                </span>
                              ) : typeof cellValue === "boolean" ? (
                                <span
                                  className={`font-mono text-xs ${
                                    cellValue
                                      ? "text-status-success"
                                      : "text-status-danger"
                                  }`}
                                >
                                  {cellValue ? "true" : "false"}
                                </span>
                              ) : (
                                <span className="text-primary">
                                  {String(cellValue)}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : !isConnected ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted">
            <Database className="w-8 h-8 text-faint mb-2.5 opacity-60" />
            <p className="text-xs text-primary font-medium">Database connection is inactive</p>
            <p className="text-[11px] text-muted mt-1 max-w-sm">
              Click Connect or Run to activate the connection and load live table data for &ldquo;{table}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => (onConnect ? onConnect() : handleRun())}
              className="mt-3.5 px-3 py-1.5 rounded bg-elevated hover:bg-hover text-primary border border-border-base font-medium text-xs transition cursor-pointer flex items-center gap-1.5"
            >
              <Play className="w-3 h-3 text-accent fill-accent" />
              <span>Connect &amp; Load Table</span>
            </button>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted">
            <p className="text-xs">No records returned</p>
            <p className="text-[11px] text-faint mt-0.5">
              Click Run to query table data
            </p>
          </div>
        )}
      </div>
      )}
    </div>
  )
}
