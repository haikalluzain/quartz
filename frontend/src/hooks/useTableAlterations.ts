import type React from "react"
import * as DatabaseService from "../../bindings/quartz/internal/transport/wails/databaseservice"
import { TableDetails, ConnectionConfig } from "../../bindings/quartz/internal/domain/models"
import { ConnectedDataSource } from "../types/database"
import { TabItem } from "../utils/workspacePersistence"
import { parseSqlStatements } from "../utils/sqlStatementParser"

export interface ConfirmModalConfig {
  isOpen: boolean
  title: string
  message: string
  sql: string
  confirmLabel?: string
  onConfirm: () => Promise<void>
}

export interface ConfirmDropModalConfig {
  isOpen: boolean
  sourceId: string
  engine: string
  level: "table" | "schema" | "database"
  name: string
  dbName?: string
  schemaName?: string
  keys?: string[]
  isLoadingKeys?: boolean
  onConfirm: (sqlOrScript: string) => Promise<void>
}

export interface UseTableAlterationsOptions {
  tabs: TabItem[]
  activeTabId: string
  activeConnectionId: string | null
  selectedDatabase: string
  defaultDatabase: string
  connectedSources: Record<string, ConnectedDataSource>
  savedConnections: ConnectionConfig[]
  setTableDetailsCache: React.Dispatch<React.SetStateAction<Record<string, TableDetails>>>
  setTabs: React.Dispatch<React.SetStateAction<TabItem[]>>
  loadTablesForSchema: (sourceId: string, dbName: string, schema: string) => Promise<any>
  loadSchemasForDatabase: (sourceId: string, dbName: string) => Promise<any>
  setConnectedSources: React.Dispatch<React.SetStateAction<Record<string, ConnectedDataSource>>>
  handleQueryTable: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
    engine?: string,
  ) => void
  setConfirmModalConfig: React.Dispatch<React.SetStateAction<ConfirmModalConfig | null>>
  setConfirmDropModalConfig?: React.Dispatch<React.SetStateAction<ConfirmDropModalConfig | null>>
}

export function useTableAlterations(options: UseTableAlterationsOptions) {
  const {
    tabs,
    activeTabId,
    activeConnectionId,
    selectedDatabase,
    defaultDatabase,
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
  } = options

  // Execute DDL Alteration from TableStructureInspector
  const handleExecuteAlteration = async (sql: string) => {
    const activeTab =
      tabs.find((t) => t.id === activeTabId) ||
      (tabs.length > 0 ? tabs[0] : null)
    if (!activeTab) return
    const sourceId = activeTab.sourceId || activeConnectionId
    const targetDb = activeTab.database || selectedDatabase || defaultDatabase
    if (!sourceId) return

    const targetSchema = activeTab.schemaName || ""

    // If multi-statement DDL, execute via atomic batch
    const parsed = parseSqlStatements(sql)
    if (parsed.length > 1) {
      const stmts = parsed.map((p) => p.trimmedText).filter((t) => t.length > 0)
      const batchRes = await DatabaseService.ExecuteBatchForDatabase(
        sourceId,
        targetDb,
        targetSchema,
        stmts,
      )
      if (batchRes && !batchRes.success) {
        throw new Error(
          batchRes.error ||
            `Failed executing statement #${batchRes.failedIndex + 1}: ${batchRes.failedStatement}`,
        )
      }
    } else {
      await DatabaseService.ExecuteQueryForDatabase(
        sourceId,
        targetDb,
        targetSchema,
        sql,
        1000,
      )
    }

    // Refresh details cache for this table
    if (activeTab.schemaName && activeTab.tableName) {
      const key = `${sourceId}:${targetDb}:${activeTab.schemaName}.${activeTab.tableName}`
      const fresh = await DatabaseService.GetTableDetailsForDatabase(
        sourceId,
        targetDb,
        activeTab.schemaName,
        activeTab.tableName,
      )
      if (fresh) {
        setTableDetailsCache((prev) => ({ ...prev, [key]: fresh }))
      }
      loadTablesForSchema(sourceId, targetDb, activeTab.schemaName)
    }
  }

  // Rename Table handler from TableStructureInspector
  const handleRenameTable = async (sql: string, newTableName: string) => {
    const activeTab =
      tabs.find((t) => t.id === activeTabId) ||
      (tabs.length > 0 ? tabs[0] : null)
    if (!activeTab) return
    const sourceId = activeTab.sourceId || activeConnectionId
    const targetDb = activeTab.database || selectedDatabase || defaultDatabase
    if (!sourceId) return

    const targetSchema = activeTab.schemaName || ""
    await DatabaseService.ExecuteQueryForDatabase(
      sourceId,
      targetDb,
      targetSchema,
      sql,
      1000,
    )

    const oldKey = `${sourceId}:${targetDb}:${activeTab.schemaName}.${activeTab.tableName}`
    const newKey = `${sourceId}:${targetDb}:${activeTab.schemaName}.${newTableName}`

    const fresh = await DatabaseService.GetTableDetailsForDatabase(
      sourceId,
      targetDb,
      activeTab.schemaName || "",
      newTableName,
    )

    setTableDetailsCache((prev) => {
      const next = { ...prev }
      delete next[oldKey]
      if (fresh) next[newKey] = fresh
      return next
    })

    // Update active tab with new table name and title
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, tableName: newTableName, title: newTableName }
          : t,
      ),
    )

    if (activeTab.schemaName) {
      loadTablesForSchema(sourceId, targetDb, activeTab.schemaName)
    }
  }

  // Fetch column list for a foreign table (used by AddForeignKeyModal)
  const handleGetTableColumns = async (
    targetTable: string,
    targetSc?: string,
  ) => {
    const activeTab =
      tabs.find((t) => t.id === activeTabId) ||
      (tabs.length > 0 ? tabs[0] : null)
    const sourceId = activeTab?.sourceId || activeConnectionId
    const targetDb = activeTab?.database || selectedDatabase || defaultDatabase
    if (!sourceId) return []
    const sc = targetSc || activeTab?.schemaName || ""
    const details = await DatabaseService.GetTableDetailsForDatabase(
      sourceId,
      targetDb,
      sc,
      targetTable,
    )
    return details?.columns || []
  }

  // Context Menu Destructive Action Handlers
  const handleRequestDropTable = (
    sourceId: string,
    dbName: string,
    schema: string,
    table: string,
  ) => {
    const source = connectedSources[sourceId]
    const rawEngine = (
      source?.config?.engine ||
      savedConnections.find((c) => c.id === sourceId)?.engine ||
      (source?.config?.port === 3306 ? "mysql" : "") ||
      ""
    ).toLowerCase()
    if (setConfirmDropModalConfig) {
      setConfirmDropModalConfig({
        isOpen: true,
        sourceId,
        engine: rawEngine,
        level: "table",
        name: table,
        dbName,
        schemaName: schema,
        onConfirm: async (sqlOrScript: string) => {
          await DatabaseService.ExecuteQueryForDatabase(
            sourceId,
            dbName,
            schema,
            sqlOrScript,
            100,
          )
          loadTablesForSchema(sourceId, dbName, schema)
          setTabs((prev) =>
            prev.filter(
              (t) =>
                !(
                  t.tableName === table &&
                  t.schemaName === schema &&
                  t.database === dbName
                ),
            ),
          )
        },
      })
      return
    }

    const isMySQL = rawEngine.includes("mysql")
    const sql = isMySQL
      ? `DROP TABLE \`${schema}\`.\`${table}\`;`
      : `DROP TABLE "${schema}"."${table}" CASCADE;`

    setConfirmModalConfig({
      isOpen: true,
      title: "Drop Table",
      message: `Are you sure you want to drop table "${schema}.${table}" from database "${dbName}"? All data and dependent objects will be permanently deleted.`,
      sql,
      onConfirm: async () => {
        await DatabaseService.ExecuteQueryForDatabase(
          sourceId,
          dbName,
          schema,
          sql,
          100,
        )
        loadTablesForSchema(sourceId, dbName, schema)
        setTabs((prev) =>
          prev.filter(
            (t) =>
              !(
                t.tableName === table &&
                t.schemaName === schema &&
                t.database === dbName
              ),
          ),
        )
      },
    })
  }

  const handleRequestTruncateTable = (
    sourceId: string,
    dbName: string,
    schema: string,
    table: string,
  ) => {
    const source = connectedSources[sourceId]
    const rawEngine = (
      source?.config?.engine ||
      savedConnections.find((c) => c.id === sourceId)?.engine ||
      (source?.config?.port === 3306 ? "mysql" : "") ||
      ""
    ).toLowerCase()
    const isMySQL = rawEngine.includes("mysql")
    const sql = isMySQL
      ? `TRUNCATE TABLE \`${schema}\`.\`${table}\`;`
      : `TRUNCATE TABLE "${schema}"."${table}";`

    setConfirmModalConfig({
      isOpen: true,
      title: "Truncate Table",
      message: `Are you sure you want to truncate table "${schema}.${table}"? All records will be wiped out.`,
      sql,
      onConfirm: async () => {
        await DatabaseService.ExecuteQueryForDatabase(
          sourceId,
          dbName,
          schema,
          sql,
          100,
        )
        handleQueryTable(
          sourceId,
          dbName,
          schema,
          table,
          source?.config?.engine,
        )
      },
    })
  }

  const handleRequestDropSchema = (
    sourceId: string,
    dbName: string,
    schema: string,
  ) => {
    const source = connectedSources[sourceId]
    const rawEngine = (
      source?.config?.engine ||
      savedConnections.find((c) => c.id === sourceId)?.engine ||
      ""
    ).toLowerCase()

    if (setConfirmDropModalConfig) {
      setConfirmDropModalConfig({
        isOpen: true,
        sourceId,
        engine: rawEngine,
        level: "schema",
        name: schema,
        dbName,
        schemaName: schema,
        onConfirm: async (sqlOrScript: string) => {
          await DatabaseService.ExecuteQueryForDatabase(
            sourceId,
            dbName,
            schema,
            sqlOrScript,
            100,
          )
          loadSchemasForDatabase(sourceId, dbName)
          setTabs((prev) =>
            prev.filter(
              (t) =>
                !(
                  t.sourceId === sourceId &&
                  t.database === dbName &&
                  t.schemaName === schema
                ),
            ),
          )
        },
      })
      return
    }

    const sql = `DROP SCHEMA "${schema}" CASCADE;`
    setConfirmModalConfig({
      isOpen: true,
      title: "Drop Schema",
      message: `Are you sure you want to drop schema "${schema}" from database "${dbName}"? All contained tables and views will be destroyed.`,
      sql,
      onConfirm: async () => {
        await DatabaseService.ExecuteQueryForDatabase(
          sourceId,
          dbName,
          schema,
          sql,
          100,
        )
        loadSchemasForDatabase(sourceId, dbName)
      },
    })
  }

  const handleRequestDropDatabase = (sourceId: string, dbName: string) => {
    const source = connectedSources[sourceId]
    const rawEngine = (
      source?.config?.engine ||
      savedConnections.find((c) => c.id === sourceId)?.engine ||
      ""
    ).toLowerCase()
    const isRedis = rawEngine.includes("redis")
    const isPostgres = !isRedis && !rawEngine.includes("mysql") && !rawEngine.includes("mariadb") && !rawEngine.includes("sqlite")
    const isSQLite = rawEngine.includes("sqlite")

    if (setConfirmDropModalConfig) {
      let keys: string[] = []
      if (isRedis) {
        const dbTables = source?.tablesByDbAndSchema?.[dbName] || {}
        const flattenedSchema = source?.schemasByDb?.[dbName]?.[0]?.name || dbName
        const cachedTbls = dbTables[flattenedSchema] ?? dbTables[dbName] ?? dbTables[""] ?? Object.values(dbTables)[0]
        if (cachedTbls) {
          keys = cachedTbls.map((t) => t.name)
        }
      } else if (isSQLite) {
        const dbTables = source?.tablesByDbAndSchema?.[dbName] || {}
        const tbls = Object.values(dbTables).flat()
        keys = tbls.map((t) => t.name)
      }

      setConfirmDropModalConfig({
        isOpen: true,
        sourceId,
        engine: rawEngine,
        level: "database",
        name: dbName,
        dbName,
        keys,
        onConfirm: async (sqlOrScript: string) => {
          const execDb = isPostgres ? "postgres" : dbName
          await DatabaseService.ExecuteQueryForDatabase(
            sourceId,
            execDb,
            "",
            sqlOrScript,
            1000,
          )
          if (!isRedis && !isSQLite) {
            const dbList = await DatabaseService.ListDatabases(sourceId).catch(
              () => [],
            )
            setConnectedSources((prev) => {
              const src = prev[sourceId]
              if (!src) return prev
              return { ...prev, [sourceId]: { ...src, databases: dbList || [] } }
            })
          }
          await loadSchemasForDatabase(sourceId, dbName)
          // Close tabs matching deleted database
          setTabs((prev) =>
            prev.filter(
              (t) => !(t.sourceId === sourceId && t.database === dbName),
            ),
          )
        },
      })

      // If Redis and keys not cached yet, fetch asynchronously
      if (isRedis && keys.length === 0) {
        DatabaseService.ListTablesForDatabase(sourceId, dbName, dbName)
          .then((tbls) => {
            if (tbls && tbls.length > 0) {
              setConfirmDropModalConfig((prev) =>
                prev ? { ...prev, keys: tbls.map((t) => t.name) } : null,
              )
            }
          })
          .catch(() => {})
      }
      return
    }

    const sql = `DROP DATABASE "${dbName}";`
    setConfirmModalConfig({
      isOpen: true,
      title: "Drop Database",
      message: `Are you sure you want to drop database "${dbName}"? All data in this database will be permanently removed.`,
      sql,
      onConfirm: async () => {
        await DatabaseService.ExecuteQueryForDatabase(
          sourceId,
          "postgres",
          "",
          sql,
          100,
        )
        const dbList = await DatabaseService.ListDatabases(sourceId).catch(
          () => [],
        )
        setConnectedSources((prev) => {
          const src = prev[sourceId]
          if (!src) return prev
          return { ...prev, [sourceId]: { ...src, databases: dbList || [] } }
        })
      },
    })
  }

  return {
    handleExecuteAlteration,
    handleRenameTable,
    handleGetTableColumns,
    handleRequestDropTable,
    handleRequestTruncateTable,
    handleRequestDropSchema,
    handleRequestDropDatabase,
  }
}
