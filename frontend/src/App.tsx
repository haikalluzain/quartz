import React, { useState, useEffect, useCallback, useRef, useMemo } from "react"
import * as DatabaseService from "../bindings/quartz/internal/transport/wails/databaseservice"
import {
  ConnectionConfig,
  QueryResult,
  TestConnectionResult,
  EngineType,
  SSLMode,
  TableInfo,
  TableDetails,
} from "../bindings/quartz/internal/domain/models"
import { Header } from "./components/Header"
import { ActivityBar, ActiveNavTab } from "./components/ActivityBar"
import { Sidebar } from "./components/Sidebar"
import { SqlWorkspace } from "./components/SqlWorkspace"
import { TableView } from "./components/TableView"
import { TableStructureInspector } from "./components/TableStructureInspector"
import { StatusBar } from "./components/StatusBar"
import {
  ConnectionModal,
  getEnginePlaceholder,
} from "./components/ConnectionModal"
import { CommandPalette } from "./components/CommandPalette"
import { ConfirmModal } from "./components/ConfirmModal"
import { ConfirmDropModal } from "./components/ConfirmDropModal"
import { ConfirmDropModalConfig } from "./hooks/useTableAlterations"
import { RedisTtlModal } from "./components/redis/RedisTtlModal"
import { RedisRenameModal } from "./components/redis/RedisRenameModal"
import { RedisAddKeyModal } from "./components/redis/RedisAddKeyModal"
import {
  buildExpireCommand,
  buildRenameCommand,
  buildNewKeyCommand,
  type NewKeyParams,
} from "./utils/redisCommands"
import { EmptyWorkspaceScreen } from "./components/EmptyWorkspaceScreen"
import { DesignSystemShowcase } from "./components/design-system/DesignSystemShowcase"
import { QueryHistoryItem, ConnectedDataSource } from "./types/database"
import { getDatabaseBrandIcon } from "./components/icons/DatabaseIcons"
import { useTableAlterations } from "./hooks/useTableAlterations"
import { useWorkspaces } from "./hooks/useWorkspaces"
import { Plus, X } from "lucide-react"

const ENGINES_META: Record<string, { port: number; db: string; user: string }> =
  {
    [EngineType.EnginePostgres]: {
      port: 5432,
      db: "postgres",
      user: "postgres",
    },
    [EngineType.EngineMySQL]: { port: 3306, db: "", user: "root" },
    [EngineType.EngineRedis]: { port: 6379, db: "0", user: "" },
    [EngineType.EngineSQLite]: { port: 0, db: "", user: "" },
  }

import {
  TabItem,
  saveCachedSourceTree,
  getSidebarState,
  getWorkspaceTabs,
  saveTabQueries,
  getTabQueries,
  saveLastAccessed,
  getLastAccessed,
} from "./utils/workspacePersistence"

export default function App() {
  // Connection modal config draft
  const [config, setConfig] = useState<ConnectionConfig>({
    id: "",
    name: "",
    engine: EngineType.EnginePostgres,
    host: "localhost",
    port: 5432,
    database: "postgres",
    user: "postgres",
    password: "",
    sslMode: SSLMode.SSLModeDisable,
    savePassword: true,
  })

  // Multi-DataSource Connected State (DataGrip style: multiple simultaneous connected datasources)
  const [connectedSources, setConnectedSources] = useState<
    Record<string, ConnectedDataSource>
  >({})
  const [activeConnectionId, setActiveConnectionId] = useState<string | null>(
    () => {
      const wsId =
        localStorage.getItem("quartz_active_workspace_id") || "default"
      const saved = getSidebarState(wsId)
      return saved?.activeConnectionId ?? null
    },
  )

  const [testResult, setTestResult] = useState<TestConnectionResult | null>(
    null,
  )
  const [isTesting, setIsTesting] = useState(false)
  const [isConnecting, setIsConnecting] = useState(false)
  const [connectionError, setConnectionError] = useState<string | null>(null)
  const [isConnectionModalOpen, setIsConnectionModalOpen] = useState(false)
  const [isCmdPaletteOpen, setIsCmdPaletteOpen] = useState(false)
  const [isDesignSystemOpen, setIsDesignSystemOpen] = useState(() => {
    return (
      window.location.hash === "#design-system" ||
      window.location.pathname === "/design-system"
    )
  })

  // Global Table Details Cache (shared across inspector)
  const [tableDetailsCache, setTableDetailsCache] = useState<
    Record<string, TableDetails>
  >({})
  const [isLoadingSchemas, setIsLoadingSchemas] = useState(false)
  const [isLoadingTableDetails, setIsLoadingTableDetails] = useState(false)

  const [selectedDatabase, setSelectedDatabase] = useState<string>(() => {
    const wsId =
      localStorage.getItem("quartz_active_workspace_id") || "default"
    const saved = getSidebarState(wsId)
    return saved?.selectedDatabase || "postgres"
  })
  const [selectedSchema, setSelectedSchema] = useState<string>(() => {
    const wsId =
      localStorage.getItem("quartz_active_workspace_id") || "default"
    const saved = getSidebarState(wsId)
    return saved?.selectedSchema || "public"
  })
  const [selectedDatabases, setSelectedDatabases] = useState<
    Record<string, string>
  >(() => {
    const wsId =
      localStorage.getItem("quartz_active_workspace_id") || "default"
    const saved = getSidebarState(wsId)
    return saved?.selectedDatabases || {}
  })
  const [selectedSchemas, setSelectedSchemas] = useState<
    Record<string, string>
  >(() => {
    const wsId =
      localStorage.getItem("quartz_active_workspace_id") || "default"
    const saved = getSidebarState(wsId)
    return saved?.selectedSchemas || {}
  })
  const [selectedTable, setSelectedTable] = useState<string>(() => {
    const wsId =
      localStorage.getItem("quartz_active_workspace_id") || "default"
    const saved = getSidebarState(wsId)
    return saved?.selectedTable || ""
  })
  const [queryHistory, setQueryHistory] = useState<QueryHistoryItem[]>([])
  const [savedConnections, setSavedConnections] = useState<ConnectionConfig[]>(
    [],
  )

  // Safe resolver for per-source selected database (avoids cross-connection leaks)
  const getSelectedDbForSource = useCallback(
    (sourceId?: string | null): string => {
      if (!sourceId) return selectedDatabase || "postgres"
      const src = connectedSources[sourceId]
      const validDbs = src?.databases?.map((d) => d.name) || []
      const candidate = selectedDatabases[sourceId] || src?.config?.database
      if (
        candidate &&
        (validDbs.length === 0 || validDbs.includes(candidate))
      ) {
        return candidate
      }
      if (validDbs.length > 0) {
        return validDbs[0]
      }
      return src?.config?.database || "postgres"
    },
    [connectedSources, selectedDatabases, selectedDatabase],
  )

  // Safe resolver for per-source selected schema
  const getSelectedSchemaForSource = useCallback(
    (sourceId?: string | null, dbName?: string): string | undefined => {
      if (!sourceId) return selectedSchema || undefined
      const src = connectedSources[sourceId]
      if (src?.config?.engine === EngineType.EngineMySQL) {
        return dbName || getSelectedDbForSource(sourceId)
      }
      const candidate = selectedSchemas[sourceId]
      if (candidate) return candidate
      const dbSchemas =
        dbName && src?.schemasByDb ? src.schemasByDb[dbName] : undefined
      if (dbSchemas && dbSchemas.length > 0) {
        return (
          dbSchemas.find((s) => s.name === "public")?.name || dbSchemas[0].name
        )
      }
      return "public"
    },
    [connectedSources, selectedSchemas, selectedSchema, getSelectedDbForSource],
  )

  // Navigation and Workspace tabs
  const [activeNavTab, setActiveNavTab] = useState<ActiveNavTab>("explorer")
  const [tabs, setTabs] = useState<TabItem[]>(() => {
    const wsId =
      localStorage.getItem("quartz_active_workspace_id") || "default"
    const saved = getWorkspaceTabs(wsId)
    return saved?.tabs || []
  })
  const [activeTabId, setActiveTabId] = useState<string>(() => {
    const wsId =
      localStorage.getItem("quartz_active_workspace_id") || "default"
    const saved = getWorkspaceTabs(wsId)
    return (
      saved?.activeTabId ||
      (saved?.tabs && saved.tabs.length > 0 ? saved.tabs[0].id : "")
    )
  })

  // Per-tab Query and Execution state
  const [tabQueries, setTabQueries] = useState<Record<string, string>>(() => {
    const wsId =
      localStorage.getItem("quartz_active_workspace_id") || "default"
    return getTabQueries(wsId)
  })
  const autoConnectedMapRef = useRef<Record<string, boolean>>({})
  const saveTabQueriesTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tabQueriesRef = useRef(tabQueries)
  useEffect(() => {
    tabQueriesRef.current = tabQueries
  }, [tabQueries])
  const [tabResults, setTabResults] = useState<
    Record<string, QueryResult | null>
  >({})
  const [tabErrors, setTabErrors] = useState<Record<string, string | null>>({})
  const [limit, setLimit] = useState(1000)
  const [isExecuting, setIsExecuting] = useState(false)
  const [lastLatency, setLastLatency] = useState<number | undefined>(undefined)
  const [serverVersion, setServerVersion] = useState<string | undefined>(
    undefined,
  )
  // Schema catalogs cache for SQL Autocomplete: Record<"sourceId:dbName", Record<string, Record<string, string[]>>>
  const [schemaCatalogs, setSchemaCatalogs] = useState<
    Record<string, Record<string, Record<string, string[]>>>
  >({})

  // Destructive Confirmation Modal
  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    isOpen: boolean
    title: string
    message: string
    sql: string
    confirmLabel?: string
    onConfirm: () => Promise<void>
  } | null>(null)

  // DataGrip-styled Confirm Drop Modal
  const [confirmDropModalConfig, setConfirmDropModalConfig] =
    useState<ConfirmDropModalConfig | null>(null)

  // Redis Key Lifecycle Modals
  const [redisTtlModalConfig, setRedisTtlModalConfig] = useState<{
    isOpen: boolean
    sourceId: string
    dbName: string
    keyName: string
    currentTtl?: number
  } | null>(null)

  const [redisRenameModalConfig, setRedisRenameModalConfig] = useState<{
    isOpen: boolean
    sourceId: string
    dbName: string
    keyName: string
  } | null>(null)

  const [redisAddKeyModalConfig, setRedisAddKeyModalConfig] = useState<{
    isOpen: boolean
    sourceId: string
    dbName: string
  } | null>(null)

  // Load Saved Connections from Local Store
  const loadSavedConnections = useCallback(async () => {
    try {
      const conns = await DatabaseService.ListSavedConnections()
      if (conns) {
        setSavedConnections(conns)
        return conns
      }
    } catch (err) {
      console.error("Failed loading saved connections:", err)
    }
    return []
  }, [])

  useEffect(() => {
    loadSavedConnections()
  }, [loadSavedConnections])

  // Load Table Details for a specific database and source
  const loadTableDetails = useCallback(
    async (
      sourceId: string,
      dbName: string,
      schemaName: string,
      tableName: string,
      forceRefresh = false,
    ) => {
      const key = `${sourceId}:${dbName}:${schemaName}.${tableName}`
      if (!forceRefresh && tableDetailsCache[key]) return tableDetailsCache[key]

      setIsLoadingTableDetails(true)
      try {
        const details = await DatabaseService.GetTableDetailsForDatabase(
          sourceId,
          dbName,
          schemaName,
          tableName,
        )
        if (details) {
          setTableDetailsCache((prev) => ({ ...prev, [key]: details }))
          return details
        }
      } catch (err) {
        console.error(
          `Failed loading table details for ${key} in ${dbName}:`,
          err,
        )
      } finally {
        setIsLoadingTableDetails(false)
      }
      return null
    },
    [tableDetailsCache],
  )

  // Load Schema Catalog (tables & columns) for CodeMirror autocompletion
  const loadSchemaCatalog = useCallback(
    async (
      sourceId?: string,
      dbName?: string,
      schemaName?: string,
      forceRefresh = false,
    ) => {
      const currentTab = tabs.find((t) => t.id === activeTabId)
      const srcId = sourceId || currentTab?.sourceId || activeConnectionId
      if (!srcId) return null
      const src = connectedSources[srcId]
      if (src && (src.config?.engine || "").toLowerCase().includes("redis")) {
        return null
      }

      const validDbs = src?.databases?.map((d) => d.name) || []
      let candidateDb =
        dbName ||
        (currentTab?.sourceId === srcId ? currentTab?.database : undefined) ||
        selectedDatabases[srcId] ||
        src?.config?.database

      if (
        validDbs.length > 0 &&
        candidateDb &&
        !validDbs.includes(candidateDb) &&
        candidateDb !== src?.config?.database
      ) {
        candidateDb = src?.config?.database || validDbs[0]
      }
      const targetDb =
        candidateDb ||
        src?.config?.database ||
        (validDbs.length > 0 ? validDbs[0] : "postgres")

      const targetSchema =
        schemaName !== undefined
          ? schemaName
          : (currentTab?.sourceId === srcId
              ? currentTab?.schemaName
              : undefined) ||
            selectedSchemas[srcId] ||
            (src?.config?.engine === EngineType.EngineMySQL
              ? targetDb
              : "public")
      const cacheKey = `${srcId}:${targetDb}`

      if (!forceRefresh && schemaCatalogs[cacheKey]) {
        return schemaCatalogs[cacheKey]
      }

      try {
        const catalog = await DatabaseService.GetSchemaCatalogForDatabase(
          srcId,
          targetDb,
          targetSchema,
        )
        if (catalog) {
          setSchemaCatalogs((prev) => ({
            ...prev,
            [cacheKey]: catalog as Record<string, Record<string, string[]>>,
          }))
          return catalog
        }
      } catch (err) {
        console.warn(`Failed loading schema catalog for ${targetDb}:`, err)
      }
      return null
    },
    [
      tabs,
      activeTabId,
      activeConnectionId,
      connectedSources,
      selectedDatabases,
      selectedSchemas,
      schemaCatalogs,
    ],
  )

  // Load Tables for a specific database & schema
  const loadTablesForSchema = useCallback(
    async (sourceId: string, dbName: string, schemaName: string) => {
      const src = connectedSources[sourceId]
      if (src?.databases && src.databases.length > 0) {
        const exists =
          src.databases.some((d) => d.name === dbName) ||
          src.config?.database === dbName
        if (!exists) {
          console.warn(
            `[Safe Guard] Database ${dbName} does not belong to data source ${sourceId}`,
          )
          setConnectedSources((prev) => {
            const s = prev[sourceId]
            if (!s) return prev
            return {
              ...prev,
              [sourceId]: {
                ...s,
                tablesByDbAndSchema: {
                  ...s.tablesByDbAndSchema,
                  [dbName]: {
                    ...(s.tablesByDbAndSchema[dbName] || {}),
                    [schemaName]: [],
                  },
                },
              },
            }
          })
          return []
        }
      }

      try {
        const tbls = await DatabaseService.ListTablesForDatabase(
          sourceId,
          dbName,
          schemaName,
        )
        if (tbls) {
          saveCachedSourceTree(sourceId, {
            tablesByDbAndSchema: {
              [dbName]: {
                [schemaName]: tbls,
              },
            },
          })
        }
        setConnectedSources((prev) => {
          const s = prev[sourceId]
          if (!s) return prev
          return {
            ...prev,
            [sourceId]: {
              ...s,
              status: "connected",
              error: undefined,
              tablesByDbAndSchema: {
                ...s.tablesByDbAndSchema,
                [dbName]: {
                  ...(s.tablesByDbAndSchema[dbName] || {}),
                  [schemaName]: tbls || [],
                },
              },
            },
          }
        })
        return tbls || []
      } catch (err: any) {
        console.error(`Failed listing tables for ${dbName}.${schemaName}:`, err)
        setConnectedSources((prev) => {
          const s = prev[sourceId]
          if (!s) return prev
          return {
            ...prev,
            [sourceId]: {
              ...s,
              tablesByDbAndSchema: {
                ...s.tablesByDbAndSchema,
                [dbName]: {
                  ...(s.tablesByDbAndSchema[dbName] || {}),
                  [schemaName]: [],
                },
              },
            },
          }
        })
        return []
      }
    },
    [connectedSources],
  )

  // Load Schemas for a specific database
  const loadSchemasForDatabase = useCallback(
    async (sourceId: string, dbName: string) => {
      const src = connectedSources[sourceId]
      if (src?.databases && src.databases.length > 0) {
        const exists =
          src.databases.some((d) => d.name === dbName) ||
          src.config?.database === dbName
        if (!exists) {
          console.warn(
            `[Safe Guard] Database ${dbName} does not belong to data source ${sourceId}`,
          )
          return []
        }
      }

      try {
        const scList = await DatabaseService.ListSchemasForDatabase(
          sourceId,
          dbName,
        )
        if (scList) {
          saveCachedSourceTree(sourceId, {
            schemasByDb: {
              [dbName]: scList,
            },
          })
          setConnectedSources((prev) => {
            const s = prev[sourceId]
            if (!s) return prev
            return {
              ...prev,
              [sourceId]: {
                ...s,
                status: "connected",
                error: undefined,
                schemasByDb: {
                  ...s.schemasByDb,
                  [dbName]: scList,
                },
              },
            }
          })

          // Auto-prefetch tables for all schemas in this database
          Promise.all(
            scList.map((sc) => loadTablesForSchema(sourceId, dbName, sc.name)),
          ).catch((err) => {
            console.error("Failed prefetching schema tables:", err)
          })

          return scList
        }
      } catch (err: any) {
        console.error(`Failed loading schemas for database ${dbName}:`, err)
        const errMsg = err?.message || String(err) || "Failed to list schemas"
        setConnectedSources((prev) => {
          const s = prev[sourceId]
          if (!s) return prev
          return {
            ...prev,
            [sourceId]: {
              ...s,
              status: "error",
              error: errMsg,
            },
          }
        })
      }
      return []
    },
    [connectedSources, loadTablesForSchema],
  )

  // Test Connection
  const handleTestConnection = async () => {
    setIsTesting(true)
    setTestResult(null)
    setConnectionError(null)
    try {
      const res = await DatabaseService.TestConnection(config)
      setTestResult(res)
      if (res?.success) {
        setLastLatency(res.latencyMs)
        if (res.version) setServerVersion(res.version)
      } else {
        setConnectionError(res?.message || "Connection test failed")
      }
    } catch (err: any) {
      setConnectionError(err?.message || String(err))
      setTestResult({
        success: false,
        message: err?.message || String(err),
        latencyMs: 0,
      })
    } finally {
      setIsTesting(false)
    }
  }

  // Helper to connect and register a data source
  const connectAndRegisterSource = async (targetConfig: ConnectionConfig) => {
    const connId = await DatabaseService.Connect(targetConfig)
    setActiveConnectionId(connId)

    // Retrieve database list
    const rawDbList = await DatabaseService.ListDatabases(connId).catch(
      () => [],
    )
    const dbList = rawDbList || []

    // Check last-accessed state for this connection
    const connKey = targetConfig.id || targetConfig.name || connId
    const lastState = getLastAccessed(connKey)

    // Resolve target database:
    // 1. Last accessed database if it exists in dbList
    // 2. targetConfig.database if specified
    // 3. First non-system database (preferring app databases over 'postgres'/'user' if available)
    // 4. dbList[0]?.name || 'default'
    let primaryDb = ""
    if (
      lastState?.database &&
      dbList.some((d) => d.name === lastState.database)
    ) {
      primaryDb = lastState.database
    } else if (targetConfig.database) {
      primaryDb = targetConfig.database
    } else {
      const appDb = dbList.find(
        (d) => d.name !== "postgres" && d.name !== "user",
      )
      primaryDb = appDb ? appDb.name : dbList[0]?.name || "default"
    }

    // Explicitly fetch schemas for primaryDb
    const scList =
      (await DatabaseService.ListSchemasForDatabase(connId, primaryDb).catch(
        () => [],
      )) || []

    // Resolve target schema:
    let primaryScName = ""
    if (lastState?.schema && scList.some((s) => s.name === lastState.schema)) {
      primaryScName = lastState.schema
    } else {
      const publicSc = scList.find((s) => s.name === "public")
      primaryScName = publicSc ? publicSc.name : scList[0]?.name || ""
    }

    // Explicitly fetch tables for all schemas in primaryDb
    const primaryTablesMap: Record<string, TableInfo[]> = {}
    if (scList.length > 0) {
      await Promise.all(
        scList.map(async (sc) => {
          try {
            const fetched = await DatabaseService.ListTablesForDatabase(
              connId,
              primaryDb,
              sc.name,
            )
            primaryTablesMap[sc.name] = fetched || []
          } catch (err) {
            console.warn(`Failed prefetching tables for ${primaryDb}.${sc.name}:`, err)
            primaryTablesMap[sc.name] = []
          }
        }),
      )
    }

    const initialTables = primaryTablesMap[primaryScName] || []

    const newSource: ConnectedDataSource = {
      id: connId,
      config: { ...targetConfig, id: targetConfig.id || connId },
      databases: dbList,
      schemasByDb: { [primaryDb]: scList },
      tablesByDbAndSchema: { [primaryDb]: primaryTablesMap },
      isExpanded: true,
      latencyMs: testResult?.latencyMs,
      serverVersion: testResult?.version,
      status: "connected",
      error: undefined,
    }

    // Persist structural tree for offline/inactive cache browsing
    saveCachedSourceTree(connId, {
      databases: dbList,
      schemasByDb: { [primaryDb]: scList },
      tablesByDbAndSchema: { [primaryDb]: primaryTablesMap },
      serverVersion: testResult?.version,
    })

    setConnectedSources((prev) => ({
      ...prev,
      [connId]: newSource,
    }))

    setSelectedDatabases((prev) => ({ ...prev, [connId]: primaryDb }))
    setSelectedDatabase(primaryDb)
    if (primaryScName) {
      setSelectedSchemas((prev) => ({ ...prev, [connId]: primaryScName }))
      setSelectedSchema(primaryScName)
    }

    // Update expandedNodes in localStorage so primaryDb and its schema are expanded
    try {
      const existingExpandedRaw = localStorage.getItem(
        "quartz_tree_expanded_nodes",
      )
      const expandedMap: Record<string, boolean> = existingExpandedRaw
        ? JSON.parse(existingExpandedRaw)
        : {}
      expandedMap[`source-${connId}`] = true
      expandedMap[`db-${connId}-${primaryDb}`] = true
      localStorage.setItem(
        "quartz_tree_expanded_nodes",
        JSON.stringify(expandedMap),
      )
    } catch {
      // ignore
    }

    // Persist last accessed database & schema
    saveLastAccessed(connKey, {
      database: primaryDb,
      schema: primaryScName,
    })

    const targetTable =
      lastState?.tableName &&
      initialTables.some((t) => t.name === lastState.tableName)
        ? lastState.tableName
        : null

    if (!targetTable) {
      setTabs((prev) =>
        prev.map((t) =>
          t.sourceId === ""
            ? { ...t, sourceId: connId, database: primaryDb }
            : t,
        ),
      )
    }

    return {
      connId,
      primaryDb,
      primarySc: primaryScName,
      targetTable,
      engine: targetConfig.engine,
    }
  }

  // Disconnect a specific data source
  const handleDisconnectSource = async (sourceId: string) => {
    try {
      await DatabaseService.Disconnect(sourceId)
    } catch (err) {
      console.error(err)
    }

    setConnectedSources((prev) => {
      const next = { ...prev }
      delete next[sourceId]
      return next
    })

    if (activeConnectionId === sourceId) {
      const remainingIds = Object.keys(connectedSources).filter(
        (id) => id !== sourceId,
      )
      setActiveConnectionId(remainingIds.length > 0 ? remainingIds[0] : null)
    }
  }

  // Disconnect active connection from header
  const handleDisconnect = async () => {
    if (!activeConnectionId) return
    await handleDisconnectSource(activeConnectionId)
  }

  // Workspace management (DataGrip style)
  const {
    workspaces,
    setWorkspaces,
    activeWorkspaceId,
    activeWorkspace,
    handleCreateWorkspace,
    handleRenameWorkspace,
    handleDeleteWorkspace,
    handleUpdateWorkspaceConnections,
    handleToggleConnectionInWorkspace,
    handleSwitchWorkspace,
  } = useWorkspaces({
    savedConnections,
    tabs,
    activeTabId,
    tabQueriesRef,
    saveTabQueriesTimeoutRef,
    activeConnectionId,
    selectedDatabase,
    selectedSchema,
    selectedTable,
    selectedDatabases,
    selectedSchemas,
    connectedSources,
    setTabs,
    setActiveTabId,
    setTabQueries,
    setActiveConnectionId,
    setSelectedDatabase,
    setSelectedSchema,
    setSelectedTable,
    setSelectedDatabases,
    setSelectedSchemas,
    handleDisconnectSource,
    connectAndRegisterSource,
    autoConnectedMapRef,
  })

  // Comprehensive Catalog & Connection Refresh (Detects offline/refused connections and connects disconnected workspace sources)
  const handleRefreshCatalogs = useCallback(
    async (sourceId?: string, dbName?: string) => {
      setIsLoadingSchemas(true)

      const workspaceConnIds = activeWorkspace?.connectionIds || []
      const workspaceSavedConns = savedConnections.filter((conn) => {
        if (workspaceConnIds.length === 0) return true
        return workspaceConnIds.includes(conn.id)
      })

      const refreshSource = async (
        currentSource: ConnectedDataSource,
        targetDbName?: string,
      ) => {
        const targetId = currentSource.id

        // If source is already in error, attempt a direct reconnect
        if (currentSource.status === "error") {
          try {
            const res = await connectAndRegisterSource(currentSource.config)
            if (res?.targetTable && res?.primarySc) {
              handleQueryTable(
                res.connId,
                res.primaryDb,
                res.primarySc,
                res.targetTable,
                res.engine,
              )
            }
            return
          } catch (err: any) {
            const errMsg = err?.message || String(err) || "Connection failed"
            setConnectedSources((prev) => {
              const s = prev[targetId]
              if (!s) return prev
              return {
                ...prev,
                [targetId]: {
                  ...s,
                  status: "error",
                  error: errMsg,
                },
              }
            })
            return
          }
        }

        try {
          // Test if connection is active by requesting its database catalog
          const dbList = await DatabaseService.ListDatabases(targetId)

          setConnectedSources((prev) => {
            const s = prev[targetId]
            if (!s) return prev
            return {
              ...prev,
              [targetId]: {
                ...s,
                databases: dbList || [],
                status: "connected",
                error: undefined,
              },
            }
          })

          if (targetDbName) {
            await loadSchemasForDatabase(targetId, targetDbName)
          } else {
            const allDbs =
              dbList && dbList.length > 0
                ? dbList.map((d) => d.name)
                : Object.keys(currentSource.schemasByDb || {})
            for (const d of allDbs) {
              await loadSchemasForDatabase(targetId, d)
            }
          }
        } catch (err: any) {
          console.error(`Refresh error for source ${targetId}:`, err)
          let errMsg = err?.message || String(err) || "Connection lost"

          // Verify with TestConnection to check if server was stopped or if it can reconnect
          try {
            const testRes = await DatabaseService.TestConnection(
              currentSource.config,
            )
            if (testRes?.success) {
              // Server is back online! Reconnect
              const res = await connectAndRegisterSource(currentSource.config)
              if (res?.targetTable && res?.primarySc) {
                handleQueryTable(
                  res.connId,
                  res.primaryDb,
                  res.primarySc,
                  res.targetTable,
                  res.engine,
                )
              }
              return
            } else if (testRes?.message) {
              errMsg = testRes.message
            }
          } catch (testErr: any) {
            if (testErr?.message) errMsg = testErr.message
          }

          // Mark as error so indicator turns RED immediately
          setConnectedSources((prev) => {
            const s = prev[targetId]
            if (!s) return prev
            return {
              ...prev,
              [targetId]: {
                ...s,
                status: "error",
                error: errMsg,
              },
            }
          })
        }
      }

      try {
        if (sourceId) {
          const currentSource = connectedSources[sourceId]
          if (currentSource) {
            await refreshSource(currentSource, dbName)
          } else {
            // Check if sourceId corresponds to a saved connection that is disconnected
            const savedConn = savedConnections.find((c) => c.id === sourceId)
            if (savedConn) {
              try {
                const res = await connectAndRegisterSource(savedConn)
                if (res?.targetTable && res?.primarySc) {
                  handleQueryTable(
                    res.connId,
                    res.primaryDb,
                    res.primarySc,
                    res.targetTable,
                    res.engine,
                  )
                }
              } catch (err: any) {
                console.warn(
                  `Could not connect to ${savedConn.name} during refresh:`,
                  err,
                )
              }
            }
          }
        } else {
          // Refresh all currently connected sources
          const connectedPromises = Object.values(connectedSources).map((src) =>
            refreshSource(src, dbName),
          )

          // Attempt to connect all workspace saved connections that are currently disconnected
          const disconnectedSavedConns = workspaceSavedConns.filter(
            (c) => !connectedSources[c.id],
          )

          const connectPromises = disconnectedSavedConns.map(
            async (savedConn) => {
              try {
                const res = await connectAndRegisterSource(savedConn)
                if (res?.targetTable && res?.primarySc) {
                  handleQueryTable(
                    res.connId,
                    res.primaryDb,
                    res.primarySc,
                    res.targetTable,
                    res.engine,
                  )
                }
              } catch (err: any) {
                console.warn(
                  `Could not connect to ${savedConn.name} during refresh:`,
                  err,
                )
              }
            },
          )

          await Promise.all([...connectedPromises, ...connectPromises])
        }
      } finally {
        setIsLoadingSchemas(false)
      }
    },
    [
      connectedSources,
      savedConnections,
      activeWorkspace,
      loadSchemasForDatabase,
      connectAndRegisterSource,
    ],
  )

  // Auto-connect workspace connections on load
  useEffect(() => {
    if (savedConnections.length > 0) {
      const connIds = activeWorkspace?.connectionIds || []
      const connsToAutoConnect = savedConnections.filter(
        (c) =>
          (connIds.length === 0 || connIds.includes(c.id)) &&
          !connectedSources[c.id] &&
          !autoConnectedMapRef.current[c.id],
      )

      connsToAutoConnect.forEach((c) => {
        autoConnectedMapRef.current[c.id] = true
        connectAndRegisterSource(c)
          .then((res) => {
            if (!res) return
            const curTab = tabs.find((t) => t.id === activeTabId)
            if (
              curTab &&
              curTab.type === "data" &&
              (curTab.sourceId === c.id || !curTab.sourceId) &&
              curTab.tableName
            ) {
              handleQueryTable(
                c.id,
                curTab.database || res.primaryDb,
                curTab.schemaName || res.primarySc,
                curTab.tableName,
                res.engine,
              )
            }
          })
          .catch((err) => {
            console.error(`Auto-connect error for ${c.name}:`, err)
          })
      })
    }
  }, [
    savedConnections,
    activeWorkspace,
    connectedSources,
    connectAndRegisterSource,
    tabs,
    activeTabId,
  ])

  // Save Connection without Connecting
  const handleSaveOnly = async () => {
    try {
      const configToSave: ConnectionConfig = {
        ...config,
        name: config.name.trim() || getEnginePlaceholder(config.engine),
      }
      const saved = await DatabaseService.SaveConnection(configToSave)
      await loadSavedConnections()
      if (saved && activeWorkspace) {
        const currentIds = new Set(activeWorkspace.connectionIds || [])
        if (!currentIds.has(saved.id)) {
          currentIds.add(saved.id)
          handleUpdateWorkspaceConnections(
            activeWorkspace.id,
            Array.from(currentIds),
          )
        }
      }
      setIsConnectionModalOpen(false)
      handleNewConnection()
    } catch (err: any) {
      setConnectionError(err?.message || "Failed saving connection")
    }
  }

  // Delete Saved Connection
  const handleDeleteConnection = async (id: string) => {
    try {
      // Disconnect if currently connected
      if (connectedSources[id]) {
        await handleDisconnectSource(id)
      }
      delete autoConnectedMapRef.current[id]
      await DatabaseService.DeleteConnection(id)
      await loadSavedConnections()

      // Remove from all workspaces
      setWorkspaces((prev) => {
        const updated = prev.map((ws) => ({
          ...ws,
          connectionIds: (ws.connectionIds || []).filter((cid) => cid !== id),
        }))
        localStorage.setItem("quartz_workspaces", JSON.stringify(updated))
        return updated
      })

      if (config.id === id) {
        handleNewConnection()
      }
    } catch (err: any) {
      console.error("Failed deleting connection:", err)
    }
  }

  // Request Delete Connection (in-app confirmation)
  const handleRequestDeleteConnection = (id: string, name: string) => {
    setConfirmModalConfig({
      isOpen: true,
      title: "Delete Saved Data Source",
      message: `Are you sure you want to delete "${name}"? This will permanently remove it from saved data sources and purge saved credentials from the OS Keychain.`,
      sql: "",
      confirmLabel: "Delete",
      onConfirm: async () => {
        await handleDeleteConnection(id)
      },
    })
  }

  // New Connection
  const handleNewConnection = (
    engine: EngineType = EngineType.EnginePostgres,
  ) => {
    const meta = ENGINES_META[engine] || {
      port: 5432,
      db: "postgres",
      user: "postgres",
    }
    setConfig({
      id: "",
      name: "",
      engine,
      host: "localhost",
      port: meta.port,
      database: meta.db,
      user: meta.user,
      password: "",
      sslMode: SSLMode.SSLModeDisable,
      savePassword: true,
    })
    setTestResult(null)
    setConnectionError(null)
  }

  // Open modal to add a brand new connection
  const handleOpenAddConnectionModal = (
    engine: EngineType = EngineType.EnginePostgres,
  ) => {
    handleNewConnection(engine)
    setIsConnectionModalOpen(true)
  }

  // Edit Connection
  const handleEditConnection = (conn: ConnectionConfig) => {
    setConfig(conn)
    setTestResult(null)
    setConnectionError(null)
    setIsConnectionModalOpen(true)
  }

  // Switch Primary Database for active source
  const handleSwitchDatabase = useCallback(
    async (sourceId: string, newDbName: string, newSchemaName?: string) => {
      setActiveConnectionId(sourceId)
      setSelectedDatabases((prev) => ({ ...prev, [sourceId]: newDbName }))
      setSelectedDatabase(newDbName)
      if (newSchemaName) {
        setSelectedSchemas((prev) => ({ ...prev, [sourceId]: newSchemaName }))
        setSelectedSchema(newSchemaName)
      }

      // If active tab belongs to this source, sync its database and schema
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id === activeTabId && t.type === "sql") {
            return {
              ...t,
              sourceId,
              database: newDbName,
              schemaName:
                newSchemaName !== undefined ? newSchemaName : t.schemaName,
              tableName: undefined,
            }
          }
          return t
        }),
      )

      loadSchemasForDatabase(sourceId, newDbName)
      if (newSchemaName) {
        loadTablesForSchema(sourceId, newDbName, newSchemaName)
      }
      loadSchemaCatalog(sourceId, newDbName, newSchemaName, true)

      // Auto-expand newDb in tree
      try {
        const existingExpandedRaw = localStorage.getItem(
          "quartz_tree_expanded_nodes",
        )
        const expandedMap: Record<string, boolean> = existingExpandedRaw
          ? JSON.parse(existingExpandedRaw)
          : {}
        expandedMap[`source-${sourceId}`] = true
        expandedMap[`db-${sourceId}-${newDbName}`] = true
        localStorage.setItem(
          "quartz_tree_expanded_nodes",
          JSON.stringify(expandedMap),
        )
      } catch {
        // ignore
      }

      const src = connectedSources[sourceId]
      const connKey = src?.config?.id || src?.config?.name || sourceId
      saveLastAccessed(connKey, { database: newDbName, schema: newSchemaName })
    },
    [
      activeTabId,
      connectedSources,
      loadSchemasForDatabase,
      loadTablesForSchema,
      loadSchemaCatalog,
    ],
  )

  // Query change handler for active tab with debounced auto-save
  const handleQueryChange = useCallback(
    (val: string) => {
      if (!activeTabId) return
      setTabQueries((prev) => {
        const next = { ...prev, [activeTabId]: val }
        tabQueriesRef.current = next
        return next
      })

      if (saveTabQueriesTimeoutRef.current) {
        clearTimeout(saveTabQueriesTimeoutRef.current)
      }
      saveTabQueriesTimeoutRef.current = setTimeout(() => {
        if (activeWorkspaceId) {
          saveTabQueries(activeWorkspaceId, tabQueriesRef.current)
        }
      }, 250)
    },
    [activeTabId, activeWorkspaceId],
  )

  useEffect(() => {
    return () => {
      if (saveTabQueriesTimeoutRef.current) {
        clearTimeout(saveTabQueriesTimeoutRef.current)
        if (activeWorkspaceId) {
          saveTabQueries(activeWorkspaceId, tabQueriesRef.current)
        }
      }
    }
  }, [activeWorkspaceId])

  // Execute Query (routes to active tab's data source and database)
  const handleExecuteQuery = useCallback(
    async (
      sourceIdOverride?: string,
      queryOverride?: string,
      dbOverride?: string,
      tabIdOverride?: string,
    ) => {
      const targetTabId = tabIdOverride || activeTabId
      const targetTab =
        tabs.find((t) => t.id === targetTabId) ||
        (tabs.length > 0 ? tabs[0] : null)
      const sourceId =
        sourceIdOverride || targetTab?.sourceId || activeConnectionId

      if (!sourceId) {
        handleOpenAddConnectionModal()
        return
      }

      const src = connectedSources[sourceId]
      const validDbs = src?.databases?.map((d) => d.name) || []
      let targetDb =
        dbOverride ||
        targetTab?.database ||
        selectedDatabases[sourceId] ||
        src?.config?.database

      if (
        validDbs.length > 0 &&
        targetDb &&
        !validDbs.includes(targetDb) &&
        targetDb !== src?.config?.database
      ) {
        targetDb = src?.config?.database || validDbs[0]
      }
      if (!targetDb) {
        targetDb =
          src?.config?.database ||
          (validDbs.length > 0 ? validDbs[0] : "postgres")
      }
      const currentQuery = targetTabId
        ? (tabQueries[targetTabId] ?? (targetTab?.query || ""))
        : ""
      const sqlToRun =
        queryOverride !== undefined ? queryOverride : currentQuery
      if (!sqlToRun.trim()) return

      setIsExecuting(true)
      if (targetTabId) {
        setTabErrors((prev) => ({ ...prev, [targetTabId]: null }))
      }
      const startTime = Date.now()

      const targetSchema =
        targetTab?.schemaName && targetTab.schemaName !== "<schema>"
          ? targetTab.schemaName
          : selectedSchemas[sourceId] &&
              selectedSchemas[sourceId] !== "<schema>"
            ? selectedSchemas[sourceId]
            : ""

      try {
        const res = await DatabaseService.ExecuteQueryForDatabase(
          sourceId,
          targetDb,
          targetSchema,
          sqlToRun,
          limit,
        )
        if (res?.executionError) {
          if (targetTabId) {
            setTabErrors((prev) => ({
              ...prev,
              [targetTabId]: res.executionError || null,
            }))
            setTabResults((prev) => ({ ...prev, [targetTabId]: null }))
          }
          setQueryHistory((prev) => [
            {
              id: `hist-${Date.now()}`,
              sql: sqlToRun,
              timestamp: new Date().toLocaleTimeString(),
              durationMs: res.durationMs || Date.now() - startTime,
              rowCount: 0,
              success: false,
              error: res.executionError,
            },
            ...prev.slice(0, 49),
          ])
        } else {
          if (targetTabId) {
            setTabResults((prev) => ({ ...prev, [targetTabId]: res }))
            setTabErrors((prev) => ({ ...prev, [targetTabId]: null }))
          }
          if (res?.durationMs) setLastLatency(res.durationMs)
          setQueryHistory((prev) => [
            {
              id: `hist-${Date.now()}`,
              sql: sqlToRun,
              timestamp: new Date().toLocaleTimeString(),
              durationMs: res?.durationMs || Date.now() - startTime,
              rowCount: res?.rows ? res.rows.length : res?.rowsAffected || 0,
              success: true,
            },
            ...prev.slice(0, 49),
          ])
        }
      } catch (err: any) {
        const errMsg = err?.message || String(err)
        if (targetTabId) {
          setTabErrors((prev) => ({ ...prev, [targetTabId]: errMsg }))
          setTabResults((prev) => ({ ...prev, [targetTabId]: null }))
        }
        setQueryHistory((prev) => [
          {
            id: `hist-${Date.now()}`,
            sql: sqlToRun,
            timestamp: new Date().toLocaleTimeString(),
            durationMs: Date.now() - startTime,
            rowCount: 0,
            success: false,
            error: errMsg,
          },
          ...prev.slice(0, 49),
        ])
      } finally {
        setIsExecuting(false)
      }
    },
    [
      tabs,
      activeTabId,
      activeConnectionId,
      selectedDatabase,
      config.database,
      tabQueries,
      limit,
    ],
  )

  const resolveActiveSourceAndDb = useCallback(() => {
    const targetTab =
      tabs.find((t) => t.id === activeTabId) ||
      (tabs.length > 0 ? tabs[0] : null)
    const sourceId = targetTab?.sourceId || activeConnectionId
    if (!sourceId) return null
    const src = connectedSources[sourceId]
    const targetDb =
      targetTab?.database ||
      selectedDatabases[sourceId] ||
      src?.config?.database ||
      ""
    return { sourceId, targetDb }
  }, [tabs, activeTabId, activeConnectionId, connectedSources, selectedDatabases])

  const handleCancelQuery = useCallback(async () => {
    const ctx = resolveActiveSourceAndDb()
    if (!ctx) return
    try {
      await DatabaseService.CancelQuery(ctx.sourceId, ctx.targetDb)
    } catch {
      // ignore cancellation transport errors
    } finally {
      setIsExecuting(false)
    }
  }, [resolveActiveSourceAndDb])

  const handleTxModeChange = useCallback(
    async (mode: string) => {
      const ctx = resolveActiveSourceAndDb()
      if (!ctx) return
      try {
        await DatabaseService.SetTransactionModeForDatabase(
          ctx.sourceId,
          ctx.targetDb,
          mode,
        )
      } catch {
        // ignore if unsupported engine
      }
    },
    [resolveActiveSourceAndDb],
  )

  const handleCommitTransaction = useCallback(async () => {
    const ctx = resolveActiveSourceAndDb()
    if (!ctx) return
    try {
      await DatabaseService.CommitTransactionForDatabase(
        ctx.sourceId,
        ctx.targetDb,
      )
    } catch (err: any) {
      if (activeTabId) {
        setTabErrors((prev) => ({
          ...prev,
          [activeTabId]: err?.message || String(err),
        }))
      }
    }
  }, [resolveActiveSourceAndDb, activeTabId])

  const handleRollbackTransaction = useCallback(async () => {
    const ctx = resolveActiveSourceAndDb()
    if (!ctx) return
    try {
      await DatabaseService.RollbackTransactionForDatabase(
        ctx.sourceId,
        ctx.targetDb,
      )
    } catch (err: any) {
      if (activeTabId) {
        setTabErrors((prev) => ({
          ...prev,
          [activeTabId]: err?.message || String(err),
        }))
      }
    }
  }, [resolveActiveSourceAndDb, activeTabId])

  // Default Table Click -> Show Data List in Compact Mode
  const handleQueryTable = (
    sourceId: string,
    dbName: string,
    schemaName: string,
    tblName: string,
    engineOverride?: string,
    limit: number = 100,
    initialEdit?: boolean,
    forceRefresh: boolean = false,
    initialViewMode?: "json" | "string",
  ) => {
    setActiveConnectionId(sourceId)
    setSelectedDatabases((prev) => ({ ...prev, [sourceId]: dbName }))
    setSelectedDatabase(dbName)
    setSelectedSchemas((prev) => ({ ...prev, [sourceId]: schemaName }))
    setSelectedSchema(schemaName)
    setSelectedTable(tblName)

    const source = connectedSources[sourceId]
    const savedConn = savedConnections.find(
      (c) =>
        c.id === sourceId ||
        (source?.config?.name && c.name === source.config.name),
    )
    const connKey =
      source?.config?.id ||
      savedConn?.id ||
      source?.config?.name ||
      savedConn?.name ||
      sourceId
    saveLastAccessed(connKey, {
      database: dbName,
      schema: schemaName,
      tableName: tblName,
    })

    const activeSrc = activeConnectionId
      ? connectedSources[activeConnectionId]
      : undefined
    const rawEngine = (
      engineOverride ||
      source?.config?.engine ||
      savedConn?.engine ||
      (config?.id === sourceId ||
      (config?.name && config.name === source?.config?.name)
        ? config.engine
        : "") ||
      (activeSrc?.id === sourceId ? activeSrc?.config?.engine : "") ||
      savedConnections.find((c) => c.database === dbName && c.engine)?.engine ||
      savedConnections.find((c) => c.port === 3306)?.engine ||
      ""
    ).toLowerCase()

    const isRedis = rawEngine.includes("redis")
    const isMySQL = rawEngine.includes("mysql")

    let sql = ""
    if (isRedis) {
      sql = `GET "${tblName}"`
    } else if (isMySQL) {
      sql = schemaName
        ? `SELECT * FROM \`${schemaName}\`.\`${tblName}\` LIMIT ${limit};`
        : `SELECT * FROM \`${tblName}\` LIMIT ${limit};`
    } else {
      sql = schemaName
        ? `SELECT * FROM "${schemaName}"."${tblName}" LIMIT ${limit};`
        : `SELECT * FROM "${tblName}" LIMIT ${limit};`
    }

    const tabId = `tab-data-${sourceId}-${dbName}-${schemaName}-${tblName}`
    setTabQueries((prev) => ({ ...prev, [tabId]: sql }))

    const existingTab = tabs.find((t) => t.id === tabId)
    if (existingTab) {
      if (
        (initialEdit && !existingTab.initialEdit) ||
        (initialViewMode && existingTab.initialViewMode !== initialViewMode)
      ) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  initialEdit: initialEdit ?? t.initialEdit,
                  initialViewMode: initialViewMode ?? t.initialViewMode,
                }
              : t,
          ),
        )
      }
      setActiveTabId(existingTab.id)
    } else {
      const newTab: TabItem = {
        id: tabId,
        title: tblName,
        type: "data", // Table data mode renders compact query console
        sourceId,
        database: dbName,
        schemaName,
        tableName: tblName,
        query: sql,
        initialEdit: !!initialEdit,
        initialViewMode,
      }
      setTabs([...tabs, newTab])
      setActiveTabId(newTab.id)
    }

    // Preload table details so primary keys and metadata are immediately available
    loadTableDetails(sourceId, dbName, schemaName, tblName, forceRefresh)

    // Execute immediately for this specific tab to render data list
    return handleExecuteQuery(sourceId, sql, dbName, tabId)
  }

  // Inspect Table Structure & DDL
  const handleSelectTable = (
    sourceId: string,
    dbName: string,
    schemaName: string,
    tblName: string,
    subTab: "columns" | "keys" | "indexes" | "checks" | "ddl" = "columns",
  ) => {
    setActiveConnectionId(sourceId)
    setSelectedDatabases((prev) => ({ ...prev, [sourceId]: dbName }))
    setSelectedDatabase(dbName)
    setSelectedSchemas((prev) => ({ ...prev, [sourceId]: schemaName }))
    setSelectedSchema(schemaName)
    setSelectedTable(tblName)

    const source = connectedSources[sourceId]
    const connKey = source?.config?.id || source?.config?.name || sourceId
    saveLastAccessed(connKey, {
      database: dbName,
      schema: schemaName,
      tableName: tblName,
    })

    loadTableDetails(sourceId, dbName, schemaName, tblName)

    const tabId = `tab-struct-${sourceId}-${dbName}-${schemaName}-${tblName}`
    const existingIdx = tabs.findIndex(
      (t) =>
        t.sourceId === sourceId &&
        t.database === dbName &&
        t.tableName === tblName &&
        t.schemaName === schemaName &&
        t.type === "structure",
    )

    if (existingIdx >= 0) {
      const updatedTabs = [...tabs]
      updatedTabs[existingIdx] = {
        ...updatedTabs[existingIdx],
        initialSubTab: subTab,
      }
      setTabs(updatedTabs)
      setActiveTabId(updatedTabs[existingIdx].id)
    } else {
      const newTab: TabItem = {
        id: tabId,
        title: `${tblName} [Structure]`,
        type: "structure",
        sourceId,
        database: dbName,
        tableName: tblName,
        schemaName: schemaName,
        initialSubTab: subTab,
      }
      setTabs([...tabs, newTab])
      setActiveTabId(newTab.id)
    }
  }

  // Inspect Table Category (columns / keys / indexes / checks)
  const handleInspectTableCategory = (
    sourceId: string,
    dbName: string,
    schemaName: string,
    tblName: string,
    category: "columns" | "keys" | "indexes" | "checks",
  ) => {
    handleSelectTable(sourceId, dbName, schemaName, tblName, category)
  }

  // Connect from Modal
  const handleConnect = async () => {
    setIsConnecting(true)
    setConnectionError(null)
    try {
      const configToConnect: ConnectionConfig = {
        ...config,
        name: config.name.trim() || getEnginePlaceholder(config.engine),
      }
      const { connId, primaryDb, primarySc, targetTable, engine } =
        await connectAndRegisterSource(configToConnect)
      setIsConnectionModalOpen(false)
      await loadSavedConnections()

      // Automatically register new connection in active workspace
      if (activeWorkspace) {
        const currentIds = new Set(activeWorkspace.connectionIds || [])
        if (!currentIds.has(connId)) {
          currentIds.add(connId)
          handleUpdateWorkspaceConnections(
            activeWorkspace.id,
            Array.from(currentIds),
          )
        }
      }

      handleNewConnection()

      if (targetTable && primarySc) {
        handleQueryTable(connId, primaryDb, primarySc, targetTable, engine)
      } else if (configToConnect.engine === EngineType.EngineRedis) {
        handleExecuteQuery(connId, "INFO server", primaryDb || "0")
      } else {
        handleExecuteQuery(connId, undefined, primaryDb)
      }
    } catch (err: any) {
      setConnectionError(err?.message || String(err))
    } finally {
      setIsConnecting(false)
    }
  }

  // Quick Connect from Saved Connections (Adds to multi-datasource tree without disconnecting others!)
  const handleQuickConnect = async (targetConfig: ConnectionConfig) => {
    setConfig(targetConfig)
    setIsConnecting(true)
    setConnectionError(null)
    try {
      const { connId, primaryDb, primarySc, targetTable, engine } =
        await connectAndRegisterSource(targetConfig)
      setIsConnectionModalOpen(false)
      await loadSavedConnections()

      if (targetTable && primarySc) {
        handleQueryTable(connId, primaryDb, primarySc, targetTable, engine)
      } else if (targetConfig.engine === EngineType.EngineRedis) {
        handleExecuteQuery(connId, "INFO server", primaryDb || "0")
      } else {
        handleExecuteQuery(connId, undefined, primaryDb)
      }
    } catch (err: any) {
      setConnectionError(err?.message || String(err))
      setIsConnectionModalOpen(true)
    } finally {
      setIsConnecting(false)
    }
  }

  // Table Alterations (DDL execution, rename, drop, truncate)
  const {
    handleExecuteAlteration,
    handleRenameTable,
    handleGetTableColumns,
    handleRequestDropTable,
    handleRequestTruncateTable,
    handleRequestDropSchema,
    handleRequestDropDatabase,
  } = useTableAlterations({
    tabs,
    activeTabId,
    activeConnectionId,
    selectedDatabase,
    defaultDatabase: config.database,
    connectedSources,
    savedConnections,
    setTableDetailsCache,
    setTabs,
    loadTablesForSchema,
    loadSchemasForDatabase,
    setConnectedSources,
    handleQueryTable,
    setConfirmModalConfig,
    setConfirmDropModalConfig,
  })

  // Redis Key Context Menu Handlers & Modals
  const handleRequestEditKey = (
    sourceId: string,
    dbName: string,
    keyName: string,
  ) => {
    handleQueryTable(sourceId, dbName, dbName, keyName, "redis", 100, true)
  }

  const handleRequestSetTtl = (
    sourceId: string,
    dbName: string,
    keyName: string,
  ) => {
    setRedisTtlModalConfig({
      isOpen: true,
      sourceId,
      dbName,
      keyName,
    })
  }

  const handleApplyRedisTtl = async (seconds: number) => {
    if (!redisTtlModalConfig) return
    const { sourceId, dbName, keyName } = redisTtlModalConfig
    const cmd = buildExpireCommand(keyName, seconds)
    await DatabaseService.ExecuteQueryForDatabase(
      sourceId,
      dbName,
      dbName,
      cmd,
      10,
    )
    await loadSchemasForDatabase(sourceId, dbName)
  }

  const handleRequestRenameKey = (
    sourceId: string,
    dbName: string,
    keyName: string,
  ) => {
    setRedisRenameModalConfig({
      isOpen: true,
      sourceId,
      dbName,
      keyName,
    })
  }

  const handleApplyRedisRename = async (newKeyName: string) => {
    if (!redisRenameModalConfig) return
    const { sourceId, dbName, keyName } = redisRenameModalConfig
    const cmd = buildRenameCommand(keyName, newKeyName)
    await DatabaseService.ExecuteQueryForDatabase(
      sourceId,
      dbName,
      dbName,
      cmd,
      10,
    )
    // Synchronize open tabs with new key name
    setTabs((prev) =>
      prev.map((t) => {
        if (
          t.sourceId === sourceId &&
          t.database === dbName &&
          t.tableName === keyName
        ) {
          const newSql = `GET "${newKeyName}"`
          return {
            ...t,
            id: `tab-data-${sourceId}-${dbName}-${t.schemaName || dbName}-${newKeyName}`,
            title: newKeyName,
            tableName: newKeyName,
            query: newSql,
          }
        }
        return t
      }),
    )
    // Synchronize activeTabId if active tab was the renamed key
    setActiveTabId((prev) => {
      if (!prev) return prev
      const oldPrefix = `tab-data-${sourceId}-${dbName}-`
      if (prev.startsWith(oldPrefix) && prev.endsWith(`-${keyName}`)) {
        return prev.slice(0, prev.length - keyName.length) + newKeyName
      }
      return prev
    })
    await loadSchemasForDatabase(sourceId, dbName)
  }

  const handleRequestAddKey = (sourceId: string, dbName: string) => {
    setRedisAddKeyModalConfig({
      isOpen: true,
      sourceId,
      dbName,
    })
  }

  const handleApplyAddRedisKey = async (params: NewKeyParams) => {
    if (!redisAddKeyModalConfig) return
    const { sourceId, dbName } = redisAddKeyModalConfig
    const cmd = buildNewKeyCommand(params)
    await DatabaseService.ExecuteQueryForDatabase(
      sourceId,
      dbName,
      dbName,
      cmd,
      10,
    )
    await loadSchemasForDatabase(sourceId, dbName)
    // Automatically open the new key in the editor with value type following the created key
    const initialViewMode: "json" | "string" =
      params.type === "string" ? "string" : "json"
    handleQueryTable(
      sourceId,
      dbName,
      dbName,
      params.key.trim(),
      "redis",
      100,
      false,
      false,
      initialViewMode,
    )
  }

  const existingRedisKeys = useMemo(() => {
    if (!redisAddKeyModalConfig) return []
    const { sourceId, dbName } = redisAddKeyModalConfig
    const src = connectedSources[sourceId]
    if (!src) return []
    const dbTablesMap = src.tablesByDbAndSchema[dbName] || {}
    const tables = Object.values(dbTablesMap).flat()
    return tables.map((t) => t.name)
  }, [redisAddKeyModalConfig, connectedSources])

  const handleRequestDeleteKey = (
    sourceId: string,
    dbName: string,
    keyName: string,
  ) => {
    setConfirmDropModalConfig({
      isOpen: true,
      sourceId,
      engine: "redis",
      level: "table",
      name: keyName,
      dbName,
      onConfirm: async (cmd: string) => {
        await DatabaseService.ExecuteQueryForDatabase(
          sourceId,
          dbName,
          dbName,
          cmd,
          10,
        )
        // Close tabs matching deleted key
        setTabs((prev) =>
          prev.filter(
            (t) =>
              !(
                t.sourceId === sourceId &&
                t.database === dbName &&
                t.tableName === keyName
              ),
          ),
        )
        await loadSchemasForDatabase(sourceId, dbName)
      },
    })
  }

  // Add New Query Tab
  const handleAddNewSqlTab = (
    sourceId?: string,
    dbName?: string,
    schemaName?: string,
    defaultSql?: string,
  ) => {
    const currentTab = tabs.find((t) => t.id === activeTabId)
    const targetSourceId =
      sourceId ||
      currentTab?.sourceId ||
      activeConnectionId ||
      Object.keys(connectedSources)[0] ||
      ""
    const targetSource = connectedSources[targetSourceId]

    // Safely resolve target database:
    const validDbs = targetSource?.databases?.map((d) => d.name) || []
    let targetDb =
      dbName ||
      (currentTab?.sourceId === targetSourceId
        ? currentTab?.database
        : undefined) ||
      selectedDatabases[targetSourceId] ||
      targetSource?.config?.database

    if (
      validDbs.length > 0 &&
      targetDb &&
      !validDbs.includes(targetDb) &&
      targetDb !== targetSource?.config?.database
    ) {
      targetDb = targetSource?.config?.database || validDbs[0]
    }
    if (!targetDb) {
      targetDb =
        targetSource?.config?.database ||
        (validDbs.length > 0 ? validDbs[0] : "postgres")
    }

    // Safely resolve default schema:
    let defaultSchema: string | undefined = undefined
    if (schemaName && schemaName !== "<schema>") {
      defaultSchema = schemaName
    } else if (targetSource?.config?.engine === EngineType.EngineMySQL) {
      defaultSchema = targetDb
    } else if (
      currentTab?.sourceId === targetSourceId &&
      currentTab?.database === targetDb
    ) {
      defaultSchema = currentTab.schemaName
    } else if (selectedSchemas[targetSourceId]) {
      defaultSchema = selectedSchemas[targetSourceId]
    } else {
      defaultSchema = "public"
    }

    // Determine console tab title: console.sql, or console_1.sql / console_2.sql if console.sql is already open
    let title = "console.sql"
    if (tabs.some((t) => t.title === "console.sql")) {
      let counter = 1
      while (tabs.some((t) => t.title === `console_${counter}.sql`)) {
        counter++
      }
      title = `console_${counter}.sql`
    }

    const newTabId = `tab-console-${Date.now()}`
    const initialSql = defaultSql !== undefined ? defaultSql : ""

    const newTab: TabItem = {
      id: newTabId,
      title,
      type: "sql",
      sourceId: targetSourceId,
      database: targetDb,
      schemaName: defaultSchema,
      tableName: undefined,
      query: initialSql,
    }

    setTabQueries((prev) => {
      const next = { ...prev, [newTabId]: initialSql }
      tabQueriesRef.current = next
      if (activeWorkspaceId) {
        saveTabQueries(activeWorkspaceId, next)
      }
      return next
    })
    setTabResults((prev) => ({ ...prev, [newTabId]: null }))
    setTabErrors((prev) => ({ ...prev, [newTabId]: null }))

    setTabs([...tabs, newTab])
    setActiveTabId(newTab.id)
    setActiveConnectionId(targetSourceId)
    setSelectedDatabases((prev) => ({ ...prev, [targetSourceId]: targetDb }))
    setSelectedDatabase(targetDb)
    if (defaultSchema) {
      setSelectedSchemas((prev) => ({
        ...prev,
        [targetSourceId]: defaultSchema,
      }))
      setSelectedSchema(defaultSchema)
    }

    loadSchemasForDatabase(targetSourceId, targetDb)
    if (defaultSchema) {
      loadTablesForSchema(targetSourceId, targetDb, defaultSchema)
    }
    loadSchemaCatalog(targetSourceId, targetDb, defaultSchema)
  }

  // Close Tab
  const handleCloseTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const remaining = tabs.filter((t) => t.id !== id)
    setTabs(remaining)
    if (activeTabId === id) {
      setActiveTabId(
        remaining.length > 0 ? remaining[remaining.length - 1].id : "",
      )
    }
    setTabQueries((prev) => {
      const next = { ...prev }
      delete next[id]
      tabQueriesRef.current = next
      if (activeWorkspaceId) {
        saveTabQueries(activeWorkspaceId, next)
      }
      return next
    })
    setTabResults((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    setTabErrors((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
  }

  // Switch Database & Schema in Active Tab (DataGrip Console Context)
  const handleTabSwitchDatabase = useCallback(
    async (newDbName: string, newSchemaName?: string) => {
      const tab = tabs.find((t) => t.id === activeTabId)
      if (!tab) return
      const targetSourceId = tab.sourceId || activeConnectionId || ""
      if (!targetSourceId) return

      // If newSchemaName is '<schema>' or undefined, the user selected database-only scope (<schema> / all schemas)
      const targetSchema =
        newSchemaName && newSchemaName !== "<schema>"
          ? newSchemaName
          : undefined

      setTabs((prev) =>
        prev.map((t) =>
          t.id === tab.id
            ? {
                ...t,
                database: newDbName,
                schemaName: targetSchema,
                tableName: undefined,
              }
            : t,
        ),
      )
      setSelectedDatabases((prev) => ({ ...prev, [targetSourceId]: newDbName }))
      setSelectedDatabase(newDbName)
      if (targetSchema) {
        setSelectedSchemas((prev) => ({
          ...prev,
          [targetSourceId]: targetSchema,
        }))
        setSelectedSchema(targetSchema)
      } else {
        setSelectedSchema("")
      }
      setSelectedTable("")

      const src = connectedSources[targetSourceId]
      const existingSchemas = src?.schemasByDb?.[newDbName]
      if (!existingSchemas || existingSchemas.length === 0) {
        await loadSchemasForDatabase(targetSourceId, newDbName)
      }

      if (targetSchema) {
        const existingTables =
          src?.tablesByDbAndSchema?.[newDbName]?.[targetSchema]
        if (!existingTables || existingTables.length === 0) {
          await loadTablesForSchema(targetSourceId, newDbName, targetSchema)
        }
      }

      loadSchemaCatalog(targetSourceId, newDbName, targetSchema, true)
    },
    [
      activeTabId,
      tabs,
      activeConnectionId,
      connectedSources,
      loadSchemasForDatabase,
      loadTablesForSchema,
      loadSchemaCatalog,
    ],
  )

  // Switch Schema in Active Tab (DataGrip Console Context)
  const handleTabSwitchSchema = useCallback(
    async (newSchemaName: string) => {
      const tab = tabs.find((t) => t.id === activeTabId)
      if (!tab) return
      const targetSourceId = tab.sourceId || activeConnectionId || ""
      if (!targetSourceId) return
      const targetDb = tab.database || getSelectedDbForSource(targetSourceId)

      const targetSchema =
        newSchemaName && newSchemaName !== "<schema>"
          ? newSchemaName
          : undefined

      setTabs((prev) =>
        prev.map((t) =>
          t.id === tab.id
            ? { ...t, schemaName: targetSchema, tableName: undefined }
            : t,
        ),
      )
      if (targetSchema) {
        setSelectedSchemas((prev) => ({
          ...prev,
          [targetSourceId]: targetSchema,
        }))
        setSelectedSchema(targetSchema)
      } else {
        setSelectedSchema("")
      }
      setSelectedTable("")

      const src = connectedSources[targetSourceId]
      if (targetSchema) {
        const existingTables =
          src?.tablesByDbAndSchema?.[targetDb]?.[targetSchema]
        if (!existingTables || existingTables.length === 0) {
          await loadTablesForSchema(targetSourceId, targetDb, newSchemaName)
        }
      }

      loadSchemaCatalog(targetSourceId, targetDb, targetSchema, true)
    },
    [
      activeTabId,
      tabs,
      activeConnectionId,
      getSelectedDbForSource,
      connectedSources,
      loadTablesForSchema,
      loadSchemaCatalog,
    ],
  )

  // Switch Data Source in Active Tab (DataGrip Console Context)
  const handleTabSwitchDataSource = useCallback(
    async (newSourceId: string) => {
      const tab = tabs.find((t) => t.id === activeTabId)
      if (!tab) return
      const src = connectedSources[newSourceId]
      if (!src) return

      const validDbs = src.databases?.map((d) => d.name) || []
      const newDb =
        selectedDatabases[newSourceId] ||
        src.config.database ||
        (validDbs.length > 0 ? validDbs[0] : "postgres")

      const existingSchemas = src.schemasByDb?.[newDb]
      let newSchema = "public"
      if (src.config.engine === EngineType.EngineMySQL) {
        newSchema = newDb
      } else if (existingSchemas && existingSchemas.length > 0) {
        newSchema =
          selectedSchemas[newSourceId] ||
          existingSchemas.find((s) => s.name === "public")?.name ||
          existingSchemas[0].name
      }

      setActiveConnectionId(newSourceId)
      setSelectedDatabases((prev) => ({ ...prev, [newSourceId]: newDb }))
      setSelectedDatabase(newDb)
      setSelectedSchemas((prev) => ({ ...prev, [newSourceId]: newSchema }))
      setSelectedSchema(newSchema)
      setSelectedTable("")

      setTabs((prev) =>
        prev.map((t) =>
          t.id === tab.id
            ? {
                ...t,
                sourceId: newSourceId,
                database: newDb,
                schemaName: newSchema,
                tableName: undefined,
              }
            : t,
        ),
      )

      if (!existingSchemas || existingSchemas.length === 0) {
        await loadSchemasForDatabase(newSourceId, newDb)
      }
      loadSchemaCatalog(newSourceId, newDb, newSchema, true)
    },
    [
      activeTabId,
      tabs,
      connectedSources,
      selectedDatabases,
      selectedSchemas,
      loadSchemasForDatabase,
      loadSchemaCatalog,
    ],
  )

  // Request loaders for context dropdowns
  const handleRequestLoadDatabases = useCallback(async () => {
    const tab = tabs.find((t) => t.id === activeTabId)
    const targetSourceId = tab?.sourceId || activeConnectionId || ""
    if (!targetSourceId) return
    try {
      const rawDbList = await DatabaseService.ListDatabases(
        targetSourceId,
      ).catch(() => [])
      if (rawDbList && rawDbList.length > 0) {
        setConnectedSources((prev) => {
          const src = prev[targetSourceId]
          if (!src) return prev
          return {
            ...prev,
            [targetSourceId]: {
              ...src,
              databases: rawDbList,
            },
          }
        })
      }
    } catch {
      // ignore
    }
  }, [activeTabId, tabs, activeConnectionId])

  const handleRequestLoadSchemas = useCallback(
    async (dbNameOverride?: string) => {
      const tab = tabs.find((t) => t.id === activeTabId)
      const targetSourceId = tab?.sourceId || activeConnectionId || ""
      const src = connectedSources[targetSourceId]
      if (!src) return

      const validDbs = src.databases?.map((d) => d.name) || []
      let targetDb =
        dbNameOverride ||
        tab?.database ||
        selectedDatabases[targetSourceId] ||
        src.config?.database

      if (
        validDbs.length > 0 &&
        targetDb &&
        !validDbs.includes(targetDb) &&
        targetDb !== src.config?.database
      ) {
        targetDb = src.config?.database || validDbs[0]
      }
      if (targetSourceId && targetDb) {
        await loadSchemasForDatabase(targetSourceId, targetDb)
      }
    },
    [
      activeTabId,
      tabs,
      activeConnectionId,
      connectedSources,
      selectedDatabases,
      loadSchemasForDatabase,
    ],
  )

  // Global Keyboard Shortcuts (Cmd+Enter, Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault()
        handleExecuteQuery()
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setIsCmdPaletteOpen((prev) => !prev)
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault()
        setIsDesignSystemOpen((prev) => !prev)
      }
    }
    const handleHashChange = () => {
      if (
        window.location.hash === "#design-system" ||
        window.location.pathname === "/design-system"
      ) {
        setIsDesignSystemOpen(true)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    window.addEventListener("hashchange", handleHashChange)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("hashchange", handleHashChange)
    }
  }, [handleExecuteQuery])

  const activeTab =
    tabs.find((t) => t.id === activeTabId) || (tabs.length > 0 ? tabs[0] : null)
  const activeSourceId = activeTab?.sourceId || activeConnectionId || ""
  const activeSource = connectedSources[activeSourceId]
  const currentTabQuery = activeTab
    ? (tabQueries[activeTab.id] ?? (activeTab.query || ""))
    : ""
  const currentTabResult = activeTab ? (tabResults[activeTab.id] ?? null) : null
  const currentTabError = activeTab ? (tabErrors[activeTab.id] ?? null) : null

  // Active Context for DataGrip Dropdowns
  const currentTabDb =
    activeTab?.database || getSelectedDbForSource(activeSourceId)
  const activeTableKey =
    activeTab && activeTab.tableName
      ? `${activeSourceId}:${currentTabDb}:${activeTab.schemaName || selectedSchema}.${activeTab.tableName}`
      : ""
  const activeTableDetails = activeTableKey
    ? tableDetailsCache[activeTableKey] ||
      tableDetailsCache[
        `${activeTab?.schemaName || selectedSchema}.${activeTab?.tableName}`
      ] ||
      null
    : null
  const isMySQLSource = activeSource?.config?.engine === EngineType.EngineMySQL
  const currentTabSchema = isMySQLSource
    ? currentTabDb
    : activeTab
      ? activeTab.schemaName
      : getSelectedSchemaForSource(activeSourceId, currentTabDb)

  const activeSourceDatabases = activeSource?.databases || []
  const activeSourceSchemas =
    (activeSource?.schemasByDb && activeSource.schemasByDb[currentTabDb]) || []

  const availableDataSources = Object.values(connectedSources).map((src) => ({
    id: src.id,
    name: src.config.name || src.config.database || src.id,
    engine: src.config.engine,
  }))

  // Pre-fetch schema catalog whenever active source, tab database, or schema changes
  useEffect(() => {
    const srcId = activeTab?.sourceId || activeConnectionId
    if (srcId && currentTabDb) {
      loadSchemaCatalog(srcId, currentTabDb, currentTabSchema)
    }
  }, [
    activeTab?.sourceId,
    activeConnectionId,
    currentTabDb,
    currentTabSchema,
    loadSchemaCatalog,
  ])

  const currentSchemaCatalog = useMemo(() => {
    const srcId = activeTab?.sourceId || activeConnectionId
    if (!srcId || !currentTabDb) return undefined
    const cacheKey = `${srcId}:${currentTabDb}`
    return schemaCatalogs[cacheKey]
  }, [schemaCatalogs, activeTab?.sourceId, activeConnectionId, currentTabDb])

  return (
    <div className="flex flex-col h-screen bg-[#141413] text-[#FAF9F5] font-sans antialiased overflow-hidden select-none">
      {/* 1. Header with Window Controls */}
      <Header
        activeConnection={activeConnectionId}
        latencyMs={lastLatency}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        savedConnections={savedConnections}
        onSelectWorkspace={handleSwitchWorkspace}
        onCreateWorkspace={handleCreateWorkspace}
        onRenameWorkspace={handleRenameWorkspace}
        onDeleteWorkspace={handleDeleteWorkspace}
        onUpdateWorkspaceConnections={handleUpdateWorkspaceConnections}
        onOpenConnectionModal={() => handleOpenAddConnectionModal()}
        onDisconnect={handleDisconnect}
        onOpenCmdPalette={() => setIsCmdPaletteOpen(true)}
      />

      {/* 2. Main Workspace Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Activity Bar Rail */}
        <ActivityBar activeTab={activeNavTab} onSelectTab={setActiveNavTab} />

        {/* Multi-DataSource Database Explorer Sidebar */}
        <Sidebar
          activeTab={activeNavTab}
          activeConnection={activeConnectionId}
          databaseName={selectedDatabase || config.database}
          latencyMs={lastLatency}
          serverVersion={serverVersion}
          connectedSources={connectedSources}
          tableDetailsCache={tableDetailsCache}
          isLoadingSchemas={isLoadingSchemas}
          activeWorkspace={activeWorkspace}
          workspaces={workspaces}
          onToggleConnectionInWorkspace={handleToggleConnectionInWorkspace}
          onOpenConnectionModal={() => handleOpenAddConnectionModal()}
          onRefreshSchemas={handleRefreshCatalogs}
          onSelectTable={handleSelectTable}
          onQueryTable={handleQueryTable}
          onInspectTableCategory={handleInspectTableCategory}
          onExpandDatabase={(srcId, db) => {
            loadSchemasForDatabase(srcId, db)
          }}
          onExpandSchema={(srcId, db, sc) => {
            loadTablesForSchema(srcId, db, sc)
          }}
          onExpandTable={(srcId, db, sc, tbl) => {
            loadTableDetails(srcId, db, sc, tbl)
          }}
          selectedTable={selectedTable}
          selectedSchema={currentTabSchema || selectedSchema}
          selectedDatabase={currentTabDb || selectedDatabase}
          selectedSourceId={activeSourceId || undefined}
          onSwitchDatabase={handleSwitchDatabase}
          consoleTabs={tabs}
          activeConsoleTabId={activeTabId}
          onSelectConsoleTab={(id) => setActiveTabId(id)}
          onNewConsoleTab={handleAddNewSqlTab}
          queryHistory={queryHistory}
          onSelectHistoryQuery={(sql) => {
            if (activeTabId) {
              setTabQueries((prev) => ({ ...prev, [activeTabId]: sql }))
            } else {
              handleAddNewSqlTab(
                activeSourceId,
                currentTabDb,
                currentTabSchema,
                sql,
              )
            }
          }}
          savedConnections={savedConnections}
          onQuickConnect={handleQuickConnect}
          onEditConnection={handleEditConnection}
          onDeleteConnection={handleDeleteConnection}
          onRequestDeleteConnection={handleRequestDeleteConnection}
          onDisconnectSource={handleDisconnectSource}
          onRequestDropTable={handleRequestDropTable}
          onRequestTruncateTable={handleRequestTruncateTable}
          onRequestDropSchema={handleRequestDropSchema}
          onRequestDropDatabase={handleRequestDropDatabase}
          onRequestEditKey={handleRequestEditKey}
          onRequestSetTtl={handleRequestSetTtl}
          onRequestRenameKey={handleRequestRenameKey}
          onRequestDeleteKey={handleRequestDeleteKey}
          onRequestAddKey={handleRequestAddKey}
        />

        {/* Center Workspace (Tabs + Active View) */}
        <main className="flex-1 flex flex-col bg-[#141413] overflow-hidden">
          {/* Editor Tab Strip */}
          <div className="h-9 border-b border-[#282723] bg-[#181816] flex items-center justify-between px-2 shrink-0 select-none">
            <div className="flex items-center gap-0.5 overflow-x-auto min-w-0 flex-1">
              {tabs.map((tab) => {
                const isActive = tab.id === activeTabId
                const tabSource = connectedSources[tab.sourceId]

                return (
                  <div
                    key={tab.id}
                    onClick={() => setActiveTabId(tab.id)}
                    className={`group shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-t text-xs border-r border-[#282723] transition cursor-pointer relative ${
                      isActive
                        ? "font-medium text-[#FAF9F5] bg-[#141413] border-x border-t border-[#282723] shadow-xs"
                        : "text-[#78756D] hover:text-[#FAF9F5] hover:bg-[#1F1E1B]"
                    }`}
                  >
                    <span className="pl-0.5 shrink-0 flex items-center justify-center">
                      {tab.type === "structure" ? (
                        <span className="font-mono text-[10px] text-[#7E9F85]">
                          TBL
                        </span>
                      ) : tabSource ? (
                        getDatabaseBrandIcon(tabSource.config.engine, "w-3 h-3")
                      ) : (
                        <span className="font-mono text-[10px] text-[#4FA39C]">
                          SQL
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-[11px] whitespace-nowrap">
                      {tab.title}
                    </span>
                    {tabSource && (
                      <span className="text-[10px] text-[#78756D] font-mono shrink-0 whitespace-nowrap">
                        {tabSource.config.name}
                      </span>
                    )}
                    <button
                      onClick={(e) => handleCloseTab(tab.id, e)}
                      className="opacity-0 cursor-pointer group-hover:opacity-100 p-0.5 hover:bg-[#282723] hover:text-[#FAF9F5] rounded transition shrink-0 text-[#78756D]"
                      title="Close Tab"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )
              })}

              <button
                onClick={() =>
                  handleAddNewSqlTab(
                    activeSourceId,
                    currentTabDb,
                    currentTabSchema,
                  )
                }
                className="p-1 text-[#78756D] hover:text-[#FAF9F5] hover:bg-[#1F1E1B] rounded ml-1 transition cursor-pointer"
                title="New Query Console"
              >
                <Plus className="w-3.5 h-3.5 text-[#4FA39C]" />
              </button>
            </div>
          </div>

          {/* Active Workspace View: SQL Workbench / Data Table View OR Table Structure Inspector */}
          {activeTab ? (
            activeTab.type === "sql" ? (
              <SqlWorkspace
                query={currentTabQuery}
                setQuery={handleQueryChange}
                onExecute={(sqlToRun?: string) =>
                  handleExecuteQuery(undefined, sqlToRun)
                }
                onCancel={handleCancelQuery}
                isExecuting={isExecuting}
                queryResult={currentTabResult}
                queryError={currentTabError}
                limit={limit}
                setLimit={setLimit}
                isTableDataMode={false}
                activeDatabase={currentTabDb}
                activeSchema={currentTabSchema}
                engine={activeSource?.config?.engine}
                onTxModeChange={handleTxModeChange}
                onCommit={handleCommitTransaction}
                onRollback={handleRollbackTransaction}
                databases={activeSourceDatabases}
                schemas={activeSourceSchemas}
                schemasByDb={activeSource?.schemasByDb || {}}
                dataSourceName={
                  activeSource?.config?.name || activeSource?.config?.database
                }
                dataSources={availableDataSources}
                onSelectDataSource={handleTabSwitchDataSource}
                onSelectDatabase={handleTabSwitchDatabase}
                onSelectSchema={handleTabSwitchSchema}
                onRequestLoadDatabases={handleRequestLoadDatabases}
                onRequestLoadSchemas={handleRequestLoadSchemas}
                schemaCatalog={currentSchemaCatalog}
              />
            ) : activeTab.type === "data" ? (
              <TableView
                sourceId={activeSourceId}
                database={currentTabDb}
                schema={currentTabSchema || ""}
                table={activeTab.tableName || selectedTable || ""}
                engine={activeSource?.config?.engine}
                tableDetails={activeTableDetails}
                queryResult={currentTabResult}
                queryError={currentTabError}
                isExecuting={isExecuting}
                schemaCatalog={currentSchemaCatalog}
                initialEdit={activeTab.initialEdit}
                initialViewMode={activeTab.initialViewMode}
                isConnected={Boolean(
                  activeSource && activeSource.status === "connected",
                )}
                onConnect={async () => {
                  const conn = savedConnections.find(
                    (c) => c.id === activeSourceId,
                  )
                  if (conn) {
                    try {
                      const res = await connectAndRegisterSource(conn)
                      if (activeTab.tableName) {
                        handleQueryTable(
                          conn.id,
                          currentTabDb || res.primaryDb,
                          currentTabSchema || res.primarySc,
                          activeTab.tableName,
                          res.engine,
                        )
                      }
                    } catch (e) {
                      console.error("Failed to connect from TableView banner:", e)
                    }
                  }
                }}
                initialQuery={currentTabQuery}
                onQueryChange={handleQueryChange}
                onRefresh={(
                  queryOverride?: string,
                  dbOverride?: string,
                  schemaOverride?: string,
                  tableOverride?: string,
                ) => {
                  const db = dbOverride || currentTabDb
                  const sc =
                    schemaOverride !== undefined
                      ? schemaOverride
                      : currentTabSchema || ""
                  const tbl =
                    tableOverride || activeTab.tableName || selectedTable || ""
                  if (queryOverride) {
                    return handleExecuteQuery(
                      activeSourceId,
                      queryOverride,
                      db,
                      activeTab.id,
                    )
                  } else if (activeSourceId && tbl) {
                    return handleQueryTable(
                      activeSourceId,
                      db,
                      sc,
                      tbl,
                      activeSource?.config?.engine,
                      100,
                      false,
                      true,
                    )
                  }
                }}
                onStop={() => {}}
              />
            ) : (
              <TableStructureInspector
                tableName={activeTab.tableName || selectedTable || "table"}
                schemaName={activeTab.schemaName || selectedSchema || "public"}
                details={activeTableDetails}
                isLoading={isLoadingTableDetails}
                initialTab={activeTab.initialSubTab || "columns"}
                onExecuteAlteration={handleExecuteAlteration}
                onRenameTable={handleRenameTable}
                availableTables={
                  activeSource && currentTabDb && activeTab.schemaName
                    ? (
                        activeSource.tablesByDbAndSchema[currentTabDb]?.[
                          activeTab.schemaName
                        ] || []
                      ).map((t) => t.name)
                    : []
                }
                onGetTableColumns={handleGetTableColumns}
                engine={activeSource?.config?.engine}
              />
            )
          ) : (
            <EmptyWorkspaceScreen
              onNewQuery={() => handleAddNewSqlTab()}
              onOpenCmdPalette={() => setIsCmdPaletteOpen(true)}
              onAddConnection={() => handleOpenAddConnectionModal()}
              hasConnections={Object.keys(connectedSources).length > 0}
            />
          )}
        </main>
      </div>

      {/* 3. Status Bar (Footer) */}
      <StatusBar
        activeConnection={activeConnectionId}
        connectionName={activeSource?.config?.name}
        databaseName={currentTabDb}
        activeTable={
          activeTab &&
          (activeTab.type === "structure" || activeTab.type === "data")
            ? activeTab.tableName
            : undefined
        }
        activeTabTitle={activeTab?.title}
        serverVersion={activeSource?.serverVersion || serverVersion}
        latencyMs={lastLatency}
      />

      {/* 4. Connection Modal Dialog */}
      <ConnectionModal
        isOpen={isConnectionModalOpen}
        onClose={() => setIsConnectionModalOpen(false)}
        config={config}
        setConfig={setConfig}
        savedConnections={savedConnections}
        onSelectSavedConnection={(conn) => {
          setConfig(conn)
          setSelectedDatabase(conn.database)
          setTestResult(null)
          setConnectionError(null)
        }}
        onNewConnection={handleNewConnection}
        onTest={handleTestConnection}
        onConnect={handleConnect}
        onSaveOnly={handleSaveOnly}
        onDeleteConnection={handleDeleteConnection}
        onRequestDeleteConnection={handleRequestDeleteConnection}
        isTesting={isTesting}
        isConnecting={isConnecting}
        testResult={testResult}
        connectionError={connectionError}
      />

      {/* 5. Command Palette Modal (Cmd+K) */}
      <CommandPalette
        isOpen={isCmdPaletteOpen}
        onClose={() => setIsCmdPaletteOpen(false)}
        schemas={
          activeSource && currentTabDb
            ? activeSource.schemasByDb[currentTabDb] || []
            : []
        }
        tablesBySchema={
          activeSource && currentTabDb
            ? activeSource.tablesByDbAndSchema[currentTabDb] || {}
            : {}
        }
        tabs={tabs}
        databases={activeSource?.databases || []}
        savedConnections={savedConnections}
        onSelectTable={(sc, tbl) => {
          const srcId = activeTab?.sourceId || activeConnectionId || ""
          const engine = connectedSources[srcId]?.config?.engine
          handleQueryTable(srcId, currentTabDb, sc, tbl, engine)
        }}
        onSelectTab={(tabId) => setActiveTabId(tabId)}
        onNewQueryTab={() =>
          handleAddNewSqlTab(activeSourceId, currentTabDb, currentTabSchema)
        }
        onRefreshSchemas={() => handleRefreshCatalogs()}
        onOpenConnectionModal={() => handleOpenAddConnectionModal()}
        onSwitchDatabase={(db) => {
          const srcId = activeTab?.sourceId || activeConnectionId || ""
          handleSwitchDatabase(srcId, db)
        }}
        onQuickConnect={handleQuickConnect}
        onOpenDesignSystem={() => setIsDesignSystemOpen(true)}
      />

      {/* 6. Destructive Confirm Modal */}
      {confirmModalConfig && (
        <ConfirmModal
          isOpen={confirmModalConfig.isOpen}
          onClose={() => setConfirmModalConfig(null)}
          title={confirmModalConfig.title}
          message={confirmModalConfig.message}
          sqlPreview={confirmModalConfig.sql}
          confirmLabel={confirmModalConfig.confirmLabel || "Execute"}
          danger={true}
          onConfirm={confirmModalConfig.onConfirm}
        />
      )}

      {/* 6b. DataGrip-styled Confirm Drop Modal */}
      {confirmDropModalConfig && (
        <ConfirmDropModal
          isOpen={confirmDropModalConfig.isOpen}
          onClose={() => setConfirmDropModalConfig(null)}
          engine={confirmDropModalConfig.engine}
          level={confirmDropModalConfig.level}
          name={confirmDropModalConfig.name}
          dbName={confirmDropModalConfig.dbName}
          schemaName={confirmDropModalConfig.schemaName}
          keys={confirmDropModalConfig.keys}
          isLoadingKeys={confirmDropModalConfig.isLoadingKeys}
          onConfirm={confirmDropModalConfig.onConfirm}
          onOpenInConsole={(script) => {
            handleAddNewSqlTab(
              confirmDropModalConfig.sourceId,
              confirmDropModalConfig.dbName,
              confirmDropModalConfig.schemaName || confirmDropModalConfig.dbName,
              script,
            )
          }}
        />
      )}

      {/* 7. Redis Key Lifecycle Modals */}
      {redisTtlModalConfig && (
        <RedisTtlModal
          isOpen={redisTtlModalConfig.isOpen}
          onClose={() => setRedisTtlModalConfig(null)}
          keyName={redisTtlModalConfig.keyName}
          dbName={redisTtlModalConfig.dbName}
          currentTtl={redisTtlModalConfig.currentTtl}
          onApply={handleApplyRedisTtl}
        />
      )}

      {redisRenameModalConfig && (
        <RedisRenameModal
          isOpen={redisRenameModalConfig.isOpen}
          onClose={() => setRedisRenameModalConfig(null)}
          currentKeyName={redisRenameModalConfig.keyName}
          dbName={redisRenameModalConfig.dbName}
          onRename={handleApplyRedisRename}
        />
      )}

      {redisAddKeyModalConfig && (
        <RedisAddKeyModal
          isOpen={redisAddKeyModalConfig.isOpen}
          onClose={() => setRedisAddKeyModalConfig(null)}
          dbName={redisAddKeyModalConfig.dbName}
          existingKeys={existingRedisKeys}
          onAddKey={handleApplyAddRedisKey}
        />
      )}

      {/* 8. Design System Gallery & Tokens Visual Reference (Cmd+Shift+D or /#design-system) */}
      <DesignSystemShowcase
        isOpen={isDesignSystemOpen}
        onClose={() => setIsDesignSystemOpen(false)}
      />
    </div>
  )
}
