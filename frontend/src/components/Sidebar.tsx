import React, { useState, useRef, useEffect } from "react"
import { ActiveNavTab } from "./ActivityBar"
import {
  ChevronRight,
  ChevronDown,
  Database,
  Plus,
  RefreshCw,
  Search,
  X,
  Table as TableIcon,
  Columns,
  Key,
  Zap,
  CheckCircle2,
  Loader2,
  Play,
  Layers,
  Power,
  Folder,
} from "lucide-react"
import {
  SchemaInfo,
  TableInfo,
  TableDetails,
  DatabaseInfo,
  ConnectionConfig,
} from "../../bindings/quartz/internal/domain/models"
import { QueryHistoryItem, ConnectedDataSource } from "../types/database"
import { ContextMenu, ContextMenuItem } from "./ContextMenu"
import { getDatabaseBrandIcon } from "./icons/DatabaseIcons"
import { Workspace } from "../types/workspace"
import { getCachedSourceTree } from "../utils/workspacePersistence"
import { useResizableSplitter } from "../hooks/useResizableSplitter"
import { STORAGE_KEYS } from "../constants/storage"
import {
  ScratchesView,
  ProjectFilesView,
  QueryHistoryView,
  buildDataSourceContextMenu,
  buildDatabaseContextMenu,
  buildSchemaContextMenu,
  buildTableContextMenu,
} from "./sidebar/index"

interface SidebarProps {
  activeTab: ActiveNavTab
  activeConnection: string | null
  databaseName: string
  latencyMs?: number
  serverVersion?: string
  connectedSources?: Record<string, ConnectedDataSource>
  databases?: DatabaseInfo[]
  schemasByDb?: Record<string, SchemaInfo[]>
  tablesByDbAndSchema?: Record<string, Record<string, TableInfo[]>>
  tableDetailsCache: Record<string, TableDetails>
  isLoadingSchemas: boolean
  onOpenConnectionModal: () => void
  onRefreshSchemas: (sourceId?: string, dbName?: string) => void | Promise<void>
  onSelectTable: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
  ) => void
  onQueryTable: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
    engine?: string,
  ) => void
  onInspectTableCategory: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
    category: "columns" | "keys" | "indexes" | "checks",
  ) => void
  onExpandDatabase: (sourceId: string, dbName: string) => void
  onExpandSchema: (sourceId: string, dbName: string, schema: string) => void
  onExpandTable: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
  ) => void
  selectedTable: string
  selectedSchema: string
  selectedDatabase?: string
  selectedSourceId?: string
  onSwitchDatabase?: (
    sourceId: string,
    dbName: string,
    schemaName?: string,
  ) => void
  consoleTabs?: { id: string; title: string; type: string }[]
  activeConsoleTabId?: string
  onSelectConsoleTab?: (tabId: string) => void
  onNewConsoleTab?: (
    sourceId?: string,
    dbName?: string,
    schemaName?: string,
    defaultSql?: string,
  ) => void
  queryHistory?: QueryHistoryItem[]
  onSelectHistoryQuery?: (sql: string) => void
  savedConnections?: ConnectionConfig[]
  onQuickConnect?: (conn: ConnectionConfig) => void
  onEditConnection?: (conn: ConnectionConfig) => void
  onDeleteConnection?: (id: string) => void
  onRequestDeleteConnection?: (id: string, name: string) => void
  onDisconnectSource?: (sourceId: string) => void
  activeWorkspace?: Workspace
  workspaces?: Workspace[]
  onToggleConnectionInWorkspace?: (
    workspaceId: string,
    connectionId: string,
  ) => void

  // Context Menu Actions
  onRequestDropTable?: (
    sourceId: string,
    dbName: string,
    schema: string,
    table: string,
  ) => void
  onRequestTruncateTable?: (
    sourceId: string,
    dbName: string,
    schema: string,
    table: string,
  ) => void
  onRequestDropSchema?: (
    sourceId: string,
    dbName: string,
    schema: string,
  ) => void
  onRequestDropDatabase?: (sourceId: string, dbName: string) => void
  onRequestEditKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestSetTtl?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestRenameKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestDeleteKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestAddKey?: (sourceId: string, dbName: string) => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  activeConnection,
  databaseName,
  latencyMs,
  serverVersion,
  connectedSources = {},
  databases = [],
  schemasByDb = {},
  tablesByDbAndSchema = {},
  tableDetailsCache,
  isLoadingSchemas,
  activeWorkspace,
  workspaces = [],
  onToggleConnectionInWorkspace,
  onOpenConnectionModal,
  onRefreshSchemas,
  onSelectTable,
  onQueryTable,
  onInspectTableCategory,
  onExpandDatabase,
  onExpandSchema,
  onExpandTable,
  selectedTable,
  selectedSchema,
  selectedDatabase,
  selectedSourceId,
  onSwitchDatabase,
  consoleTabs = [],
  activeConsoleTabId,
  onSelectConsoleTab,
  onNewConsoleTab,
  queryHistory = [],
  onSelectHistoryQuery,
  savedConnections = [],
  onQuickConnect,
  onEditConnection,
  onDeleteConnection,
  onRequestDeleteConnection,
  onDisconnectSource,
  onRequestDropTable,
  onRequestTruncateTable,
  onRequestDropSchema,
  onRequestDropDatabase,
  onRequestEditKey,
  onRequestSetTtl,
  onRequestRenameKey,
  onRequestDeleteKey,
  onRequestAddKey,
}) => {
  // Draggable Sidebar Width with localStorage persistence
  const { size: sidebarWidth, handleMouseDown: handleMouseDownSplitter } = useResizableSplitter({
    storageKey: STORAGE_KEYS.SIDEBAR_WIDTH,
    initialSize: 270,
    minSize: 200,
    maxSize: 650,
    direction: "horizontal",
  })

  // Seamless Refresh Rotation State (single 360° rotation at 1s speed)
  const [refreshRotation, setRefreshRotation] = useState(0)
  const [isManualSpinning, setIsManualSpinning] = useState(false)
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current)
      }
    }
  }, [])

  // Search filter
  const [filterText, setFilterText] = useState("")

  // Expand / Collapse state map for tree nodes with localStorage persistence
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>(
    () => {
      try {
        const saved = localStorage.getItem("quartz_tree_expanded_nodes")
        if (saved) return JSON.parse(saved)
      } catch {
        // fallback
      }
      return {
        "node-root": true,
        "node-other-connections": false,
      }
    },
  )

  // Context Menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    items: ContextMenuItem[]
  } | null>(null)

  const handleTriggerRefresh = async (sourceId?: string, dbName?: string) => {
    if (isManualSpinning) return
    setIsManualSpinning(true)
    setRefreshRotation((prev) => prev + 360)
    const start = Date.now()

    try {
      await onRefreshSchemas(sourceId, dbName)
    } finally {
      const elapsed = Date.now() - start
      const ROTATION_MS = 1000
      if (elapsed < ROTATION_MS) {
        refreshTimerRef.current = setTimeout(() => {
          setIsManualSpinning(false)
        }, ROTATION_MS - elapsed)
      } else {
        setIsManualSpinning(false)
      }
    }
  }

  const toggleNode = (nodeId: string, currentlyOpen: boolean) => {
    setExpandedNodes((prev) => {
      const next = { ...prev, [nodeId]: !currentlyOpen }
      try {
        localStorage.setItem("quartz_tree_expanded_nodes", JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const isExpanded = (
    nodeId: string,
    nodeType: "source" | "db" | "schema" | "table" = "db",
    contextName?: string,
  ) => {
    if (typeof expandedNodes[nodeId] === "boolean") {
      return expandedNodes[nodeId]
    }
    if (nodeType === "source") {
      return true
    }
    if (nodeType === "db") {
      // Only the selected/active database defaults to open; all others remain collapsed!
      return Boolean(
        contextName && selectedDatabase && contextName === selectedDatabase,
      )
    }
    if (nodeType === "schema") {
      // Schemas remain collapsed by default until manually opened by user
      return false
    }
    return false
  }

  // Unified workspace data sources (DataGrip style)
  const workspaceConnIds = activeWorkspace?.connectionIds || []

  const workspaceSavedConns = savedConnections.filter((conn) => {
    if (workspaceConnIds.length === 0) return true
    return workspaceConnIds.includes(conn.id)
  })

  interface WorkspaceDataSourceItem {
    id: string
    config: ConnectionConfig
    connectedSource: ConnectedDataSource
    isConnected: boolean
  }

  const workspaceSources: WorkspaceDataSourceItem[] = workspaceSavedConns.map(
    (conn) => {
      const liveSource = connectedSources[conn.id]
      const cachedTree = getCachedSourceTree(conn.id)

      let connectedSource: ConnectedDataSource
      if (liveSource) {
        // Merge live source with cached tree so any already-cached tables from other databases/schemas
        // are instantly visible even before live background introspection completes
        const mergedTables: Record<string, Record<string, TableInfo[]>> = {}
        for (const [db, schemas] of Object.entries(
          cachedTree?.tablesByDbAndSchema || {},
        )) {
          mergedTables[db] = { ...schemas }
        }
        for (const [db, schemas] of Object.entries(
          liveSource.tablesByDbAndSchema || {},
        )) {
          mergedTables[db] = {
            ...(mergedTables[db] || {}),
            ...schemas,
          }
        }

        connectedSource = {
          ...liveSource,
          databases:
            liveSource.databases && liveSource.databases.length > 0
              ? liveSource.databases
              : cachedTree?.databases || [],
          schemasByDb: {
            ...(cachedTree?.schemasByDb || {}),
            ...(liveSource.schemasByDb || {}),
          },
          tablesByDbAndSchema: mergedTables,
        }
      } else {
        connectedSource = {
          id: conn.id,
          config: conn,
          databases:
            cachedTree?.databases ||
            (conn.database ? [{ name: conn.database, isCurrent: false }] : []),
          schemasByDb: cachedTree?.schemasByDb || {},
          tablesByDbAndSchema: cachedTree?.tablesByDbAndSchema || {},
          isExpanded: true,
          status: "inactive",
          error: undefined,
        }
      }

      return {
        id: conn.id,
        config: conn,
        connectedSource,
        isConnected: Boolean(liveSource && liveSource.status === "connected"),
      }
    },
  )

  // Include any connected sources assigned to this workspace that may not yet be in savedConnections
  Object.values(connectedSources).forEach((s) => {
    if (
      (workspaceConnIds.length === 0 || workspaceConnIds.includes(s.id)) &&
      !workspaceSources.some((item) => item.id === s.id)
    ) {
      workspaceSources.push({
        id: s.id,
        config: s.config,
        connectedSource: s,
        isConnected: true,
      })
    }
  })

  const fetchingSchemasRef = useRef<Set<string>>(new Set())

  // Auto-fetch tables for any open schema whose tables are not yet loaded
  useEffect(() => {
    for (const item of workspaceSources) {
      if (!item.isConnected || item.connectedSource?.status === "inactive")
        continue
      const source = item.connectedSource
      if (!source?.databases) continue
      for (const db of source.databases) {
        const dbNodeId = `db-${source.id}-${db.name}`
        if (!isExpanded(dbNodeId, "db", db.name)) continue
        const schemas = source.schemasByDb[db.name] || []
        const dbTables = source.tablesByDbAndSchema[db.name] || {}
        for (const sc of schemas) {
          const schemaNodeId = `schema-${source.id}-${db.name}-${sc.name}`
          const isOpen = isExpanded(schemaNodeId, "schema", sc.name)
          const reqKey = `${source.id}:${db.name}:${sc.name}`
          if (isOpen && dbTables[sc.name] === undefined) {
            if (!fetchingSchemasRef.current.has(reqKey)) {
              fetchingSchemasRef.current.add(reqKey)
              onExpandSchema(source.id, db.name, sc.name)
            }
          } else if (dbTables[sc.name] !== undefined) {
            fetchingSchemasRef.current.delete(reqKey)
          }
        }
      }
    }
  })

  const hasWorkspaceSources = workspaceSources.length > 0

  // Context Menu Handlers
  const handleDataSourceContextMenu = (
    e: React.MouseEvent,
    source: ConnectedDataSource,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    const items = buildDataSourceContextMenu({
      source,
      workspaces,
      onNewConsoleTab,
      handleTriggerRefresh,
      onToggleConnectionInWorkspace,
      onDisconnectSource,
      onEditConnection,
      onRequestDeleteConnection,
      onDeleteConnection,
    })
    setContextMenu({ x: e.clientX, y: e.clientY, items })
  }

  const handleDatabaseContextMenu = (
    e: React.MouseEvent,
    sourceId: string,
    db: DatabaseInfo,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    const source = connectedSources[sourceId]
    const items = buildDatabaseContextMenu({
      sourceId,
      db,
      source,
      onNewConsoleTab,
      onExpandDatabase,
      onExpandSchema,
      onRequestDropDatabase,
      onRequestAddKey,
    })
    setContextMenu({ x: e.clientX, y: e.clientY, items })
  }

  const handleSchemaContextMenu = (
    e: React.MouseEvent,
    sourceId: string,
    dbName: string,
    sc: SchemaInfo,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    const items = buildSchemaContextMenu({
      sourceId,
      dbName,
      sc,
      onNewConsoleTab,
      onExpandSchema,
      onRequestDropSchema,
    })
    setContextMenu({ x: e.clientX, y: e.clientY, items })
  }

  const handleTableContextMenu = (
    e: React.MouseEvent,
    sourceId: string,
    dbName: string,
    schemaName: string,
    table: TableInfo,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    const source = connectedSources[sourceId]
    const items = buildTableContextMenu({
      sourceId,
      dbName,
      schemaName,
      table,
      source,
      tableDetailsCache,
      onQueryTable,
      onSelectTable,
      onNewConsoleTab,
      onRequestTruncateTable,
      onRequestDropTable,
      onRequestEditKey,
      onRequestSetTtl,
      onRequestRenameKey,
      onRequestDeleteKey,
      onRequestAddKey,
    })
    setContextMenu({ x: e.clientX, y: e.clientY, items })
  }

  const normalizedFilter = filterText.trim().toLowerCase()

  return (
    <aside
      style={{ width: `${sidebarWidth}px` }}
      className="border-r border-border-base bg-surface flex flex-col shrink-0 select-none relative overflow-hidden"
    >
      {/* Draggable Vertical Splitter Handle */}
      <div
        onMouseDown={handleMouseDownSplitter}
        className="absolute top-0 right-0 w-1.5 h-full hover:w-2 hover:bg-accent transition-colors cursor-col-resize z-40"
        title="Drag to resize sidebar width"
      />

      {/* Sidebar Header Toolbar */}
      <div className="px-3.5 py-2.5 border-b border-border-base flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-primary">
            {activeTab === "explorer" && "Database Explorer"}
            {activeTab === "scratches" && "Scratches & Consoles"}
            {activeTab === "files" && "Project Files"}
            {activeTab === "history" && "Query History"}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onOpenConnectionModal}
            className="w-6 h-6 text-muted hover:text-primary hover:bg-hover rounded transition-colors cursor-pointer flex items-center justify-center shrink-0"
            title="Add Data Source (+)"
          >
            <Plus className="w-3.5 h-3.5 text-accent" />
          </button>
          <button
            onClick={() => handleTriggerRefresh()}
            className={`w-6 h-6 rounded transition-colors flex items-center justify-center shrink-0 ${
              isManualSpinning || isLoadingSchemas
                ? "text-accent hover:bg-hover cursor-default"
                : "text-muted hover:text-primary hover:bg-hover cursor-pointer"
            }`}
            title="Refresh All Catalogs"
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
        </div>
      </div>

      {/* Quick Search / Filter Bar */}
      <div className="px-3 py-2 border-b border-border-base shrink-0">
        <div className="relative">
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter schemas, tables, views..."
            className="w-full bg-base border border-border-base focus:border-accent text-primary text-xs rounded pl-7 pr-6 py-1.5 outline-none transition placeholder-[#78756D]"
          />
          <Search className="w-3.5 h-3.5 text-muted absolute left-2 top-2 pointer-events-none" />
          {filterText && (
            <button
              onClick={() => setFilterText("")}
              className="absolute right-2 top-2 text-muted hover:text-primary"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* VIEW 1: DATABASE EXPLORER TREE */}
      {activeTab === "explorer" && (
        <div className="flex-1 overflow-y-auto py-2 px-2 text-xs">
          {/* MULTI-DATASOURCE ACTIVE & WORKSPACE NODES */}
          {hasWorkspaceSources ? (
            <div className="space-y-2 mb-3">
              {workspaceSources.map((item) => {
                const source = item.connectedSource
                const sourceNodeId = `source-${source.id}`
                const isSourceOpen = isExpanded(
                  sourceNodeId,
                  "source",
                  source.id,
                )
                const isSourceConnected =
                  item.isConnected && source.status === "connected"
                const isSourceReconnecting = source.status === "reconnecting"
                const isSourceError =
                  source.status === "error" || Boolean(source.error)

                return (
                  <div
                    key={source.id}
                    className="tree-group border border-[#242320] rounded bg-[#151514] overflow-hidden"
                  >
                    {/* Top-Level DataSource Root Node */}
                    <div
                      className="group flex items-center justify-between px-2.5 py-1.5 bg-[#1A1917] hover:bg-hover cursor-pointer text-primary transition"
                      onClick={() => toggleNode(sourceNodeId, isSourceOpen)}
                      onContextMenu={(e) =>
                        handleDataSourceContextMenu(e, source)
                      }
                    >
                      <div className="flex items-center gap-2 overflow-hidden flex-1 mr-1">
                        {isSourceOpen ? (
                          <ChevronDown className="w-3 h-3 text-muted shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-muted shrink-0" />
                        )}
                        <span className="shrink-0 flex items-center justify-center">
                          {getDatabaseBrandIcon(
                            source.config.engine,
                            "w-3.5 h-3.5",
                          )}
                        </span>
                        <span className="font-medium text-primary truncate text-xs">
                          {source.config.name}
                        </span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                            isSourceConnected
                              ? "bg-status-success"
                              : isSourceReconnecting
                                ? "bg-[#E6B450] animate-pulse"
                                : isSourceError
                                  ? "bg-status-danger"
                                  : "bg-muted"
                          }`}
                          title={
                            isSourceConnected
                              ? "Connected"
                              : isSourceReconnecting
                                ? "Reconnecting..."
                                : isSourceError
                                  ? `Inactive / Connection error: ${source.error || "Server offline"} - Click to retry`
                                  : "Inactive - Click to connect"
                          }
                        />
                      </div>

                      <div className="flex items-center gap-1.5 text-muted shrink-0">
                        {(!isSourceConnected || isSourceError) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              onQuickConnect
                                ? onQuickConnect(item.config)
                                : handleTriggerRefresh(source.id)
                            }}
                            className="p-1 text-muted hover:text-accent hover:bg-hover rounded transition cursor-pointer"
                            title={
                              isSourceError
                                ? "Retry Connection"
                                : "Connect to DataSource"
                            }
                          >
                            {isSourceError ? (
                              <RefreshCw className="w-3 h-3 text-status-danger" />
                            ) : (
                              <Play className="w-3 h-3 fill-current" />
                            )}
                          </button>
                        )}
                        {isSourceConnected && onDisconnectSource && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              onDisconnectSource(source.id)
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 text-muted hover:text-status-danger hover:bg-hover rounded transition cursor-pointer"
                            title="Disconnect DataSource"
                          >
                            <Power className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Databases List Under This DataSource */}
                    {isSourceOpen && (
                      <div className="p-1 space-y-0.5">
                        {isSourceError && (
                          <div className="px-2 py-1 mx-1 mb-1 bg-[#241715] border border-[#3E2220] rounded text-[10px] text-status-danger flex items-center justify-between">
                            <span className="truncate mr-2 font-mono">
                              {source.error ||
                                "Connection offline — browsing cached structure"}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                onQuickConnect
                                  ? onQuickConnect(item.config)
                                  : handleTriggerRefresh(source.id)
                              }}
                              className="text-primary hover:underline shrink-0 cursor-pointer font-medium"
                            >
                              Retry
                            </button>
                          </div>
                        )}
                        {source.databases.length === 0 ? (
                          <div className="p-2 text-center text-muted text-[11px]">
                            No databases found
                          </div>
                        ) : (
                          source.databases.map((db) => {
                            const isMySQL =
                              (source.config.engine || "")
                                .toLowerCase()
                                .includes("mysql") ||
                              (source.config.engine || "")
                                .toLowerCase()
                                .includes("mariadb")
                            const isRedis = (source.config.engine || "")
                              .toLowerCase()
                              .includes("redis")
                            const isSchemaFlattened = isMySQL || isRedis
                            const dbNodeId = `db-${source.id}-${db.name}`
                            const dbSchemas = source.schemasByDb[db.name] || []
                            const dbTables =
                              source.tablesByDbAndSchema[db.name] || {}

                            const flattenedSchemaName =
                              dbSchemas.find((s) => s.name === db.name)
                                ?.name ||
                              dbSchemas[0]?.name ||
                              db.name
                            const tables =
                              dbTables[flattenedSchemaName] ??
                              dbTables[db.name] ??
                              dbTables[""] ??
                              Object.values(dbTables)[0]
                            const isTablesLoaded = tables !== undefined

                            const hasRedisKeys = isTablesLoaded
                              ? tables.length > 0
                              : dbSchemas[0]?.tableCount !== undefined
                                ? (dbSchemas[0].tableCount || 0) > 0
                                : db.sizePretty !== undefined
                                  ? (parseInt(db.sizePretty, 10) || 0) > 0
                                  : false

                            const canExpandDb = isRedis ? hasRedisKeys : true
                            const isDbOpen =
                              canExpandDb && isExpanded(dbNodeId, "db", db.name)

                            const filteredSchemas = dbSchemas.filter((s) => {
                              if (!normalizedFilter) return true
                              if (
                                s.name.toLowerCase().includes(normalizedFilter)
                              )
                                return true
                              const tbls = dbTables[s.name] || []
                              return tbls.some((t) =>
                                t.name.toLowerCase().includes(normalizedFilter),
                              )
                            })

                            // Shared renderer for table item across MySQL and PostgreSQL/multi-schema
                            const renderTableNode = (
                              tbl: TableInfo,
                              schemaName: string,
                            ) => {
                              const tableNodeId = `tbl-${source.id}-${db.name}-${schemaName}-${tbl.name}`
                              const isTblOpen = isExpanded(
                                tableNodeId,
                                "table",
                                tbl.name,
                              )
                              const isSelected =
                                selectedTable === tbl.name &&
                                (selectedSchema === schemaName ||
                                  (isSchemaFlattened &&
                                    (selectedDatabase === db.name ||
                                      (!selectedDatabase &&
                                        db.name === source.config.database))))
                              const details =
                                tableDetailsCache[
                                  `${source.id}:${db.name}:${schemaName}.${tbl.name}`
                                ] ||
                                tableDetailsCache[
                                  `${source.id}:${db.name}:${db.name}.${tbl.name}`
                                ] ||
                                tableDetailsCache[
                                  `${schemaName}.${tbl.name}`
                                ] ||
                                tableDetailsCache[`${db.name}.${tbl.name}`]

                              return (
                                <div key={tbl.name} className="space-y-0.5">
                                  {/* Table Row: Clicking opens table data view directly */}
                                  <div
                                    onClick={() =>
                                      onQueryTable(
                                        source.id,
                                        db.name,
                                        schemaName,
                                        tbl.name,
                                        source.config.engine,
                                      )
                                    }
                                    onContextMenu={(e) =>
                                      handleTableContextMenu(
                                        e,
                                        source.id,
                                        db.name,
                                        schemaName,
                                        tbl,
                                      )
                                    }
                                    className={`group flex items-center justify-between px-2 py-0.5 rounded cursor-pointer transition select-none outline-none ${
                                      isSelected
                                        ? "bg-elevated text-accent font-medium"
                                        : "hover:bg-hover text-primary"
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 overflow-hidden flex-1 mr-1">
                                      {/* Arrow toggle for structure categories (hidden for Redis keys) */}
                                      {!isRedis && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            const willOpen = !isTblOpen
                                            toggleNode(tableNodeId, isTblOpen)
                                            if (willOpen) {
                                              onExpandTable(
                                                source.id,
                                                db.name,
                                                schemaName,
                                                tbl.name,
                                              )
                                            }
                                          }}
                                          className="p-0.5 text-muted hover:text-primary transition focus:outline-none"
                                        >
                                          {isTblOpen ? (
                                            <ChevronDown className="w-2.5 h-2.5 text-muted shrink-0" />
                                          ) : (
                                            <ChevronRight className="w-2.5 h-2.5 text-muted shrink-0" />
                                          )}
                                        </button>
                                      )}
                                      {isRedis ? (
                                        <Key className="w-3 h-3 text-status-warning shrink-0" />
                                      ) : (
                                        <TableIcon className="w-3 h-3 text-muted shrink-0" />
                                      )}
                                      <span className="font-mono text-[11px] truncate">
                                        {tbl.name}
                                      </span>
                                    </div>

                                    {!isRedis && (
                                      <div className="flex items-center gap-1">
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            onQueryTable(
                                              source.id,
                                              db.name,
                                              schemaName,
                                              tbl.name,
                                              source.config.engine,
                                            )
                                          }}
                                          className="opacity-0 group-hover:opacity-100 p-0.5 text-muted hover:text-accent transition cursor-pointer focus:outline-none"
                                          title="Select First 1,000 Rows"
                                        >
                                          <Play className="w-2.5 h-2.5 fill-current" />
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {/* Category Counters Under Table (Columns, Keys, Indexes, Checks - omitted for Redis) */}
                                  {isTblOpen && !isRedis && (
                                    <div className="pl-2.5 border-l border-border-base ml-6 space-y-0.5 py-0.5 text-xs">
                                      {/* Columns */}
                                      <div
                                        onClick={() =>
                                          onInspectTableCategory(
                                            source.id,
                                            db.name,
                                            schemaName,
                                            tbl.name,
                                            "columns",
                                          )
                                        }
                                        className="group flex items-center justify-between px-2 py-0.5 rounded hover:bg-elevated cursor-pointer text-primary transition"
                                      >
                                        <div className="flex items-center gap-1.5 text-secondary group-hover:text-primary flex-1 mr-2 min-w-0">
                                          <Columns className="w-3 h-3 text-accent shrink-0" />
                                          <span className="font-mono text-[11px] truncate">
                                            columns
                                          </span>
                                        </div>
                                        {details?.columns &&
                                          details.columns.length > 0 && (
                                            <div className="flex items-center gap-1 shrink-0">
                                              <span className="text-[10px] font-mono text-muted group-hover:text-primary">
                                                {details.columns.length}
                                              </span>
                                            </div>
                                          )}
                                      </div>

                                      {/* Keys */}
                                      <div
                                        onClick={() =>
                                          onInspectTableCategory(
                                            source.id,
                                            db.name,
                                            schemaName,
                                            tbl.name,
                                            "keys",
                                          )
                                        }
                                        className="group flex items-center justify-between px-2 py-0.5 rounded hover:bg-elevated cursor-pointer text-primary transition"
                                      >
                                        <div className="flex items-center gap-1.5 text-secondary group-hover:text-primary flex-1 mr-2 min-w-0">
                                          <Key className="w-3 h-3 text-status-warning shrink-0" />
                                          <span className="font-mono text-[11px] truncate">
                                            keys
                                          </span>
                                        </div>
                                        {details?.constraints &&
                                          (() => {
                                            const count =
                                              details.constraints.filter(
                                                (c) =>
                                                  c.type === "PRIMARY KEY" ||
                                                  c.type === "FOREIGN KEY" ||
                                                  c.type === "UNIQUE",
                                              ).length
                                            return count > 0 ? (
                                              <div className="flex items-center gap-1 shrink-0">
                                                <span className="text-[10px] font-mono text-muted group-hover:text-primary">
                                                  {count}
                                                </span>
                                              </div>
                                            ) : null
                                          })()}
                                      </div>

                                      {/* Indexes */}
                                      <div
                                        onClick={() =>
                                          onInspectTableCategory(
                                            source.id,
                                            db.name,
                                            schemaName,
                                            tbl.name,
                                            "indexes",
                                          )
                                        }
                                        className="group flex items-center justify-between px-2 py-0.5 rounded hover:bg-elevated cursor-pointer text-primary transition"
                                      >
                                        <div className="flex items-center gap-1.5 text-secondary group-hover:text-primary flex-1 mr-2 min-w-0">
                                          <Zap className="w-3 h-3 text-accent shrink-0" />
                                          <span className="font-mono text-[11px] truncate">
                                            indexes
                                          </span>
                                        </div>
                                        {details?.indexes &&
                                          details.indexes.length > 0 && (
                                            <div className="flex items-center gap-1 shrink-0">
                                              <span className="text-[10px] font-mono text-muted group-hover:text-primary">
                                                {details.indexes.length}
                                              </span>
                                            </div>
                                          )}
                                      </div>

                                      {/* Checks */}
                                      <div
                                        onClick={() =>
                                          onInspectTableCategory(
                                            source.id,
                                            db.name,
                                            schemaName,
                                            tbl.name,
                                            "checks",
                                          )
                                        }
                                        className="group flex items-center justify-between px-2 py-0.5 rounded hover:bg-elevated cursor-pointer text-primary transition"
                                      >
                                        <div className="flex items-center gap-1.5 text-secondary group-hover:text-primary flex-1 mr-2 min-w-0">
                                          <CheckCircle2 className="w-3 h-3 text-status-success shrink-0" />
                                          <span className="font-mono text-[11px] truncate">
                                            checks
                                          </span>
                                        </div>
                                        {details?.constraints &&
                                          (() => {
                                            const count =
                                              details.constraints.filter(
                                                (c) => c.type === "CHECK",
                                              ).length
                                            return count > 0 ? (
                                              <div className="flex items-center gap-1 shrink-0">
                                                <span className="text-[10px] font-mono text-muted group-hover:text-primary">
                                                  {count}
                                                </span>
                                              </div>
                                            ) : null
                                          })()}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )
                            }

                            const isDbSelected =
                              selectedDatabase === db.name &&
                              (selectedSourceId === source.id ||
                                (!selectedSourceId &&
                                  source.status === "connected"))

                            return (
                              <div key={db.name} className="space-y-0.5">
                                {/* Database Node */}
                                <div
                                  className={`group flex items-center justify-between px-2 py-1 rounded cursor-pointer transition select-none outline-none ${
                                    isDbOpen || isDbSelected
                                      ? "bg-elevated text-primary font-medium"
                                      : "hover:bg-hover text-[#9B9A93] hover:text-primary"
                                  }`}
                                  onClick={() => {
                                    if (canExpandDb) {
                                      const willOpen = !isDbOpen
                                      toggleNode(dbNodeId, isDbOpen)
                                      if (willOpen) {
                                        onExpandDatabase(source.id, db.name)
                                        if (isSchemaFlattened) {
                                          onExpandSchema(
                                            source.id,
                                            db.name,
                                            db.name,
                                          )
                                        }
                                      }
                                    }
                                    if (onSwitchDatabase) {
                                      onSwitchDatabase(
                                        source.id,
                                        db.name,
                                        isSchemaFlattened ? db.name : undefined,
                                      )
                                    }
                                  }}
                                  onContextMenu={(e) =>
                                    handleDatabaseContextMenu(e, source.id, db)
                                  }
                                >
                                  <div className="flex items-center gap-1.5 overflow-hidden flex-1 mr-2 min-w-0">
                                    {canExpandDb ? (
                                      isDbOpen ? (
                                        <ChevronDown className="w-2.5 h-2.5 text-muted shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-2.5 h-2.5 text-muted shrink-0" />
                                      )
                                    ) : (
                                      <span className="w-2.5 h-2.5 shrink-0" />
                                    )}
                                    <Database className="w-3.5 h-3.5 text-accent shrink-0" />
                                    <span className="font-mono text-xs truncate">
                                      {db.name}
                                    </span>
                                  </div>
                                </div>

                                {/* Schema-flattened Engines (MySQL / MariaDB / Redis): Directly list tables/keys under database node */}
                                {canExpandDb &&
                                  isDbOpen &&
                                  isSchemaFlattened &&
                                  (() => {
                                    const flattenedSchemaName =
                                      dbSchemas.find((s) => s.name === db.name)
                                        ?.name ||
                                      dbSchemas[0]?.name ||
                                      db.name
                                    const tables =
                                      dbTables[flattenedSchemaName] ??
                                      dbTables[db.name] ??
                                      dbTables[""] ??
                                      Object.values(dbTables)[0]
                                    const isTablesLoaded = tables !== undefined

                                    const filteredTables = (
                                      tables || []
                                    ).filter((t) => {
                                      if (!normalizedFilter) return true
                                      if (
                                        db.name
                                          .toLowerCase()
                                          .includes(normalizedFilter)
                                      )
                                        return true
                                      return t.name
                                        .toLowerCase()
                                        .includes(normalizedFilter)
                                    })

                                    return (
                                      <div className="pl-3 border-l border-border-base ml-2.5 space-y-0.5 mt-0.5">
                                        {!isTablesLoaded ? (
                                          !item.isConnected ||
                                          source.status === "inactive" ||
                                          source.status === "error" ? (
                                            <div className="py-1 px-2 text-muted text-[11px] font-mono italic">
                                              {isRedis
                                                ? "No cached keys"
                                                : "No cached tables"}
                                            </div>
                                          ) : (
                                            <div className="p-2 text-center text-muted flex items-center justify-center gap-1.5 text-xs">
                                              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                                              <span>
                                                {isRedis
                                                  ? "Loading keys..."
                                                  : "Loading tables..."}
                                              </span>
                                            </div>
                                          )
                                        ) : filteredTables.length === 0 ? (
                                          <div className="py-1 px-2 text-muted text-[11px] font-mono italic flex items-center justify-between">
                                            <span>
                                              {filterText
                                                ? "No matches"
                                                : isRedis
                                                  ? "No keys"
                                                  : "No tables"}
                                            </span>
                                            {isRedis && !filterText && onRequestAddKey && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation()
                                                  onRequestAddKey(source.id, db.name)
                                                }}
                                                className="text-accent hover:text-accent-hover text-[11px] font-sans font-medium flex items-center gap-1 cursor-pointer not-italic"
                                              >
                                                <Plus className="w-3 h-3" />
                                                <span>Add key</span>
                                              </button>
                                            )}
                                          </div>
                                        ) : (
                                          filteredTables.map((tbl) =>
                                            renderTableNode(
                                              tbl,
                                              flattenedSchemaName,
                                            ),
                                          )
                                        )}
                                      </div>
                                    )
                                  })()}

                                {/* Multi-Schema Engines (PostgreSQL / SQLite / others): Schemas Under Database */}
                                {isDbOpen && !isSchemaFlattened && (
                                  <div className="pl-3 border-l border-border-base ml-2.5 space-y-0.5 mt-0.5">
                                    {source.schemasByDb[db.name] ===
                                    undefined ? (
                                      <div className="p-2 text-center text-muted flex items-center justify-center gap-1.5 text-xs">
                                        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                                        <span>Loading schemas...</span>
                                      </div>
                                    ) : filteredSchemas.length === 0 ? (
                                      <div className="p-1.5 text-center text-muted text-[11px]">
                                        {filterText
                                          ? "No matches"
                                          : "No schemas"}
                                      </div>
                                    ) : (
                                      filteredSchemas.map((sc) => {
                                        const schemaNodeId = `schema-${source.id}-${db.name}-${sc.name}`
                                        const tables = dbTables[sc.name]
                                        const isTablesLoaded =
                                          tables !== undefined

                                        const hasTables = isTablesLoaded
                                          ? tables.length > 0
                                          : sc.tableCount !== undefined ||
                                              sc.viewCount !== undefined
                                            ? (sc.tableCount || 0) +
                                                (sc.viewCount || 0) >
                                              0
                                            : false

                                        const isSchemaOpen =
                                          hasTables &&
                                          isExpanded(
                                            schemaNodeId,
                                            "schema",
                                            sc.name,
                                          )
                                        const isCurrentSchema =
                                          selectedSchema === sc.name &&
                                          (selectedDatabase === db.name ||
                                            (!selectedDatabase &&
                                              db.name ===
                                                source.config.database))

                                        const filteredTables = (
                                          tables || []
                                        ).filter((t) => {
                                          if (!normalizedFilter) return true
                                          return t.name
                                            .toLowerCase()
                                            .includes(normalizedFilter)
                                        })

                                        return (
                                          <div
                                            key={sc.name}
                                            className="space-y-0.5"
                                          >
                                            {/* Schema Node */}
                                            <div
                                              className={`group flex items-center justify-between px-2 py-0.5 rounded cursor-pointer transition ${
                                                isSchemaOpen || isCurrentSchema
                                                  ? "text-primary font-medium"
                                                  : "hover:bg-hover text-[#9B9A93] hover:text-primary"
                                              }`}
                                              onClick={() => {
                                                if (hasTables) {
                                                  const willOpen = !isSchemaOpen
                                                  toggleNode(
                                                    schemaNodeId,
                                                    isSchemaOpen,
                                                  )
                                                  if (willOpen) {
                                                    onExpandSchema(
                                                      source.id,
                                                      db.name,
                                                      sc.name,
                                                    )
                                                  }
                                                }
                                                if (onSwitchDatabase) {
                                                  onSwitchDatabase(
                                                    source.id,
                                                    db.name,
                                                    sc.name,
                                                  )
                                                }
                                              }}
                                              onContextMenu={(e) =>
                                                handleSchemaContextMenu(
                                                  e,
                                                  source.id,
                                                  db.name,
                                                  sc,
                                                )
                                              }
                                            >
                                              <div className="flex items-center gap-1.5 overflow-hidden flex-1 mr-2 min-w-0">
                                                {hasTables ? (
                                                  isSchemaOpen ? (
                                                    <ChevronDown className="w-2.5 h-2.5 text-muted shrink-0" />
                                                  ) : (
                                                    <ChevronRight className="w-2.5 h-2.5 text-muted shrink-0" />
                                                  )
                                                ) : (
                                                  <span className="w-2.5 h-2.5 shrink-0" />
                                                )}
                                                <Layers className="w-3.5 h-3.5 text-accent shrink-0" />
                                                <span className="font-mono text-xs truncate">
                                                  {sc.name}
                                                </span>
                                              </div>

                                              {/* Hide 0 counter until tables are loaded */}
                                              {isTablesLoaded &&
                                                tables.length > 0 && (
                                                  <div className="flex items-center gap-1 shrink-0">
                                                    <span className="text-[10px] text-muted font-mono group-hover:text-primary">
                                                      {tables.length}
                                                    </span>
                                                  </div>
                                                )}
                                            </div>

                                            {/* Tables Under Schema */}
                                            {hasTables && isSchemaOpen && (
                                              <div className="pl-3 border-l border-border-base ml-2.5 space-y-0.5 mt-0.5">
                                                {tables === undefined ? (
                                                  !item.isConnected ||
                                                  source.status ===
                                                    "inactive" ||
                                                  source.status === "error" ? (
                                                    <div className="py-1 px-2 text-muted text-[11px] font-mono italic">
                                                      No cached tables
                                                    </div>
                                                  ) : (
                                                    <div className="p-2 text-center text-muted flex items-center justify-center gap-1.5 text-xs">
                                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                                                      <span>
                                                        Loading tables...
                                                      </span>
                                                    </div>
                                                  )
                                                ) : filteredTables.length ===
                                                  0 ? (
                                                  <div className="py-1 px-2 text-muted text-[11px] font-mono italic">
                                                    {filterText
                                                      ? "No matches"
                                                      : "No tables"}
                                                  </div>
                                                ) : (
                                                  filteredTables.map((tbl) =>
                                                    renderTableNode(
                                                      tbl,
                                                      sc.name,
                                                    ),
                                                  )
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        )
                                      })
                                    )}
                                  </div>
                                )}
                              </div>
                            )
                          })
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="py-8 px-4 text-center">
              <Folder className="w-7 h-7 text-[#E6B450]/40 mx-auto mb-2" />
              <p className="text-xs text-primary font-medium mb-1">
                Workspace is Empty
              </p>
              <p className="text-[11px] text-muted font-mono mb-3 leading-relaxed">
                No data sources assigned to &ldquo;
                {activeWorkspace?.name || "Workspace"}&rdquo;.
              </p>
              <button
                onClick={onOpenConnectionModal}
                className="px-2.5 py-1 bg-elevated hover:bg-hover text-primary border border-border-base rounded text-xs font-medium transition cursor-pointer"
              >
                + Add Data Source
              </button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: SCRATCHES & CONSOLES */}
      {activeTab === "scratches" && (
        <ScratchesView
          consoleTabs={consoleTabs}
          activeConsoleTabId={activeConsoleTabId}
          onSelectConsoleTab={onSelectConsoleTab}
          onNewConsoleTab={onNewConsoleTab}
          selectedSourceId={selectedSourceId}
          selectedDatabase={selectedDatabase}
          selectedSchema={selectedSchema}
        />
      )}

      {/* VIEW 3: PROJECT FILES */}
      {activeTab === "files" && <ProjectFilesView />}

      {/* VIEW 4: QUERY HISTORY */}
      {activeTab === "history" && (
        <QueryHistoryView
          queryHistory={queryHistory}
          onSelectHistoryQuery={onSelectHistoryQuery}
        />
      )}

      {/* Context Menu Dropdown Portal */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
    </aside>
  )
}
