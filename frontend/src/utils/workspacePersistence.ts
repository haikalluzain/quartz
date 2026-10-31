import type {
  DatabaseInfo,
  SchemaInfo,
  TableInfo,
} from "../../bindings/quartz/internal/domain/models"

export interface TabItem {
  id: string
  title: string
  type: "sql" | "structure" | "data"
  sourceId: string
  database: string
  tableName?: string
  schemaName?: string
  initialSubTab?: "columns" | "keys" | "indexes" | "checks" | "ddl"
  initialEdit?: boolean
  initialViewMode?: "json" | "string"
  query?: string
}

export interface CachedSourceTree {
  databases: DatabaseInfo[]
  schemasByDb: Record<string, SchemaInfo[]>
  tablesByDbAndSchema: Record<string, Record<string, TableInfo[]>>
  serverVersion?: string
  lastUpdated: string
}

export interface SidebarPersistentState {
  activeConnectionId: string | null
  selectedDatabase: string
  selectedSchema: string
  selectedTable: string
  selectedDatabases: Record<string, string>
  selectedSchemas: Record<string, string>
}

export interface LastAccessedState {
  database: string
  schema?: string
  tableName?: string
}

const PREFIX = "quartz"

// --- Cached Source Tree ---
export function saveCachedSourceTree(
  connId: string,
  tree: Partial<CachedSourceTree>,
): void {
  if (!connId) return
  try {
    const prev = getCachedSourceTree(connId) || {
      databases: [],
      schemasByDb: {},
      tablesByDbAndSchema: {},
      lastUpdated: new Date().toISOString(),
    }
    // Deep merge schemasByDb
    const mergedSchemas: Record<string, SchemaInfo[]> = {
      ...prev.schemasByDb,
      ...(tree.schemasByDb || {}),
    }

    // Deep merge tablesByDbAndSchema so schemas within the same database are not overwritten
    const mergedTables: Record<string, Record<string, TableInfo[]>> = {}
    for (const [db, schemas] of Object.entries(prev.tablesByDbAndSchema || {})) {
      mergedTables[db] = { ...schemas }
    }
    if (tree.tablesByDbAndSchema) {
      for (const [db, schemas] of Object.entries(tree.tablesByDbAndSchema)) {
        mergedTables[db] = {
          ...(mergedTables[db] || {}),
          ...schemas,
        }
      }
    }

    const next: CachedSourceTree = {
      databases: tree.databases !== undefined ? tree.databases : prev.databases,
      schemasByDb: mergedSchemas,
      tablesByDbAndSchema: mergedTables,
      serverVersion: tree.serverVersion || prev.serverVersion,
      lastUpdated: new Date().toISOString(),
    }
    localStorage.setItem(`${PREFIX}_source_tree_${connId}`, JSON.stringify(next))
  } catch (err) {
    console.error("Failed to save cached source tree:", err)
  }
}

export function getCachedSourceTree(connId: string): CachedSourceTree | null {
  if (!connId) return null
  try {
    const raw = localStorage.getItem(`${PREFIX}_source_tree_${connId}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && Array.isArray(parsed.databases)) {
        return parsed
      }
    }
  } catch (err) {
    console.error("Failed to parse cached source tree:", err)
  }
  return null
}

// --- Sidebar State (Last active connection, last DB, schema, table) ---
export function saveSidebarState(
  workspaceId: string,
  state: Partial<SidebarPersistentState>,
): void {
  if (!workspaceId) return
  try {
    const prev = getSidebarState(workspaceId) || {
      activeConnectionId: null,
      selectedDatabase: "postgres",
      selectedSchema: "public",
      selectedTable: "",
      selectedDatabases: {},
      selectedSchemas: {},
    }
    const next: SidebarPersistentState = {
      ...prev,
      ...state,
    }
    localStorage.setItem(`${PREFIX}_sidebar_state_${workspaceId}`, JSON.stringify(next))
  } catch (err) {
    console.error("Failed to save sidebar state:", err)
  }
}

export function getSidebarState(workspaceId: string): SidebarPersistentState | null {
  if (!workspaceId) return null
  try {
    const raw = localStorage.getItem(`${PREFIX}_sidebar_state_${workspaceId}`)
    if (raw) {
      return JSON.parse(raw)
    }
  } catch (err) {
    console.error("Failed to parse sidebar state:", err)
  }
  return null
}

// --- Workspace Tabs ---
export function saveWorkspaceTabs(
  workspaceId: string,
  tabs: TabItem[],
  activeTabId: string,
): void {
  if (!workspaceId) return
  try {
    localStorage.setItem(`${PREFIX}_tabs_${workspaceId}`, JSON.stringify(tabs))
    if (activeTabId) {
      localStorage.setItem(`${PREFIX}_active_tab_${workspaceId}`, activeTabId)
    }
  } catch (err) {
    console.error("Failed to save workspace tabs:", err)
  }
}

export function getWorkspaceTabs(
  workspaceId: string,
): { tabs: TabItem[]; activeTabId: string } | null {
  if (!workspaceId) return null
  try {
    const tabsRaw = localStorage.getItem(`${PREFIX}_tabs_${workspaceId}`)
    const activeTabId = localStorage.getItem(`${PREFIX}_active_tab_${workspaceId}`) || ""
    if (tabsRaw) {
      const parsed = JSON.parse(tabsRaw)
      if (Array.isArray(parsed)) {
        return {
          tabs: parsed,
          activeTabId: activeTabId || (parsed.length > 0 ? parsed[0].id : ""),
        }
      }
    }
  } catch (err) {
    console.error("Failed to parse workspace tabs:", err)
  }
  return null
}

// --- Tab Queries (SQL Console file query state) ---
export function saveTabQueries(
  workspaceId: string,
  queries: Record<string, string>,
): void {
  if (!workspaceId) return
  try {
    localStorage.setItem(`${PREFIX}_tab_queries_${workspaceId}`, JSON.stringify(queries))
  } catch (err) {
    console.error("Failed to save tab queries:", err)
  }
}

export function getTabQueries(workspaceId: string): Record<string, string> {
  if (!workspaceId) return {}
  try {
    const raw = localStorage.getItem(`${PREFIX}_tab_queries_${workspaceId}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === "object") {
        return parsed
      }
    }
  } catch (err) {
    console.error("Failed to parse tab queries:", err)
  }
  return {}
}

// --- Table View Console Query (Auto-saved query for inline drawer in Table View) ---
export function saveTableViewQuery(tableKey: string, query: string): void {
  if (!tableKey) return
  try {
    localStorage.setItem(`${PREFIX}_table_query_${tableKey}`, query)
  } catch (err) {
    console.error("Failed to save table view query:", err)
  }
}

export function getTableViewQuery(tableKey: string): string | null {
  if (!tableKey) return null
  try {
    return localStorage.getItem(`${PREFIX}_table_query_${tableKey}`)
  } catch {
    return null
  }
}

// --- Last Accessed Connection State ---
export function getLastAccessed(connKey: string): LastAccessedState | null {
  if (!connKey) return null
  try {
    const raw = localStorage.getItem(`${PREFIX}_last_accessed_${connKey}`)
    if (raw) return JSON.parse(raw)
  } catch {
    // ignore
  }
  return null
}

export function saveLastAccessed(
  connKey: string,
  data: Partial<LastAccessedState>,
): void {
  if (!connKey) return
  try {
    const prev = getLastAccessed(connKey) || { database: "" }
    const next = { ...prev, ...data }
    localStorage.setItem(`${PREFIX}_last_accessed_${connKey}`, JSON.stringify(next))
  } catch {
    // ignore
  }
}
