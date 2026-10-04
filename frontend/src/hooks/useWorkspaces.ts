import { useState, useEffect } from "react"
import { Workspace } from "../types/workspace"
import { ConnectionConfig } from "../../bindings/quartz/internal/domain/models"
import { ConnectedDataSource } from "../types/database"
import {
  TabItem,
  saveWorkspaceTabs,
  getWorkspaceTabs,
  saveTabQueries,
  getTabQueries,
  saveSidebarState,
  getSidebarState,
} from "../utils/workspacePersistence"

export interface UseWorkspacesOptions {
  savedConnections: ConnectionConfig[]
  tabs: TabItem[]
  activeTabId: string
  tabQueriesRef: React.MutableRefObject<Record<string, string>>
  saveTabQueriesTimeoutRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>
  activeConnectionId: string | null
  selectedDatabase: string
  selectedSchema: string
  selectedTable: string
  selectedDatabases: Record<string, string>
  selectedSchemas: Record<string, string>
  connectedSources: Record<string, ConnectedDataSource>
  setTabs: React.Dispatch<React.SetStateAction<TabItem[]>>
  setActiveTabId: React.Dispatch<React.SetStateAction<string>>
  setTabQueries: React.Dispatch<React.SetStateAction<Record<string, string>>>
  setActiveConnectionId: React.Dispatch<React.SetStateAction<string | null>>
  setSelectedDatabase: React.Dispatch<React.SetStateAction<string>>
  setSelectedSchema: React.Dispatch<React.SetStateAction<string>>
  setSelectedTable: React.Dispatch<React.SetStateAction<string>>
  setSelectedDatabases: React.Dispatch<React.SetStateAction<Record<string, string>>>
  setSelectedSchemas: React.Dispatch<React.SetStateAction<Record<string, string>>>
  handleDisconnectSource: (sourceId: string) => Promise<void>
  connectAndRegisterSource: (config: ConnectionConfig) => Promise<any>
  autoConnectedMapRef: React.MutableRefObject<Record<string, boolean>>
}

export function useWorkspaces(options: UseWorkspacesOptions) {
  const {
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
  } = options

  // DataGrip-style Workspace Management State
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => {
    try {
      const saved = localStorage.getItem("quartz_workspaces")
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) return parsed
      }
    } catch {
      // ignore
    }
    return [
      {
        id: "default",
        name: "Default",
        connectionIds: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]
  })

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("quartz_active_workspace_id")
      if (saved) return saved
    } catch {
      // ignore
    }
    return "default"
  })

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ||
    workspaces[0] || {
      id: "default",
      name: "Default",
      connectionIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

  // Auto-sync default workspace connections on first load if empty
  useEffect(() => {
    if (savedConnections.length > 0) {
      setWorkspaces((prev) => {
        if (
          prev.length === 1 &&
          prev[0].id === "default" &&
          (!prev[0].connectionIds || prev[0].connectionIds.length === 0)
        ) {
          const updated = [
            {
              ...prev[0],
              connectionIds: savedConnections.map((c) => c.id),
            },
          ]
          localStorage.setItem("quartz_workspaces", JSON.stringify(updated))
          return updated
        }
        return prev
      })
    }
  }, [savedConnections])

  // Persist workspace tabs and active tab to storage
  useEffect(() => {
    if (activeWorkspaceId) {
      saveWorkspaceTabs(activeWorkspaceId, tabs, activeTabId)
    }
  }, [tabs, activeTabId, activeWorkspaceId])

  // Persist sidebar state (last active connection, DB, schema, table)
  useEffect(() => {
    if (activeWorkspaceId) {
      saveSidebarState(activeWorkspaceId, {
        activeConnectionId,
        selectedDatabase,
        selectedSchema,
        selectedTable,
        selectedDatabases,
        selectedSchemas,
      })
    }
  }, [
    activeWorkspaceId,
    activeConnectionId,
    selectedDatabase,
    selectedSchema,
    selectedTable,
    selectedDatabases,
    selectedSchemas,
  ])

  const handleCreateWorkspace = (name: string, connectionIds: string[]) => {
    const newWs: Workspace = {
      id: `ws-${Date.now()}`,
      name,
      connectionIds,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const updated = [...workspaces, newWs]
    setWorkspaces(updated)
    localStorage.setItem("quartz_workspaces", JSON.stringify(updated))
    handleSwitchWorkspace(newWs.id, updated)
  }

  const handleRenameWorkspace = (workspaceId: string, newName: string) => {
    const updated = workspaces.map((w) =>
      w.id === workspaceId
        ? { ...w, name: newName, updatedAt: new Date().toISOString() }
        : w,
    )
    setWorkspaces(updated)
    localStorage.setItem("quartz_workspaces", JSON.stringify(updated))
  }

  const handleDeleteWorkspace = (workspaceId: string) => {
    if (workspaces.length <= 1) return
    const updated = workspaces.filter((w) => w.id !== workspaceId)
    setWorkspaces(updated)
    localStorage.setItem("quartz_workspaces", JSON.stringify(updated))
    if (activeWorkspaceId === workspaceId) {
      handleSwitchWorkspace(updated[0].id, updated)
    }
  }

  const handleUpdateWorkspaceConnections = (
    workspaceId: string,
    connectionIds: string[],
  ) => {
    const updated = workspaces.map((w) =>
      w.id === workspaceId
        ? { ...w, connectionIds, updatedAt: new Date().toISOString() }
        : w,
    )
    setWorkspaces(updated)
    localStorage.setItem("quartz_workspaces", JSON.stringify(updated))
  }

  const handleToggleConnectionInWorkspace = (
    workspaceId: string,
    connectionId: string,
  ) => {
    const target = workspaces.find((w) => w.id === workspaceId)
    if (!target) return
    const set = new Set(target.connectionIds || [])
    if (set.has(connectionId)) {
      set.delete(connectionId)
    } else {
      set.add(connectionId)
    }
    handleUpdateWorkspaceConnections(workspaceId, Array.from(set))
  }

  const handleSwitchWorkspace = async (
    targetWorkspaceId: string,
    wsList = workspaces,
  ) => {
    if (targetWorkspaceId === activeWorkspaceId) return

    const targetWs = wsList.find((w) => w.id === targetWorkspaceId)
    if (!targetWs) return

    // 1. Save current workspace's tabs, tab queries, and sidebar state
    saveWorkspaceTabs(activeWorkspaceId, tabs, activeTabId)
    if (saveTabQueriesTimeoutRef.current) {
      clearTimeout(saveTabQueriesTimeoutRef.current)
    }
    saveTabQueries(activeWorkspaceId, tabQueriesRef.current)
    saveSidebarState(activeWorkspaceId, {
      activeConnectionId,
      selectedDatabase,
      selectedSchema,
      selectedTable,
      selectedDatabases,
      selectedSchemas,
    })

    // 2. Disconnect sources from current workspace that are NOT in target workspace
    const targetConnSet = new Set(targetWs.connectionIds || [])
    const sourcesToDisconnect = Object.keys(connectedSources).filter(
      (sourceId) => !targetConnSet.has(sourceId),
    )

    for (const sourceId of sourcesToDisconnect) {
      await handleDisconnectSource(sourceId)
    }

    // 3. Switch active workspace ID
    setActiveWorkspaceId(targetWorkspaceId)
    localStorage.setItem("quartz_active_workspace_id", targetWorkspaceId)

    // 4. Restore target workspace's tabs, queries, and sidebar state
    const restoredTabsState = getWorkspaceTabs(targetWorkspaceId)
    if (restoredTabsState && restoredTabsState.tabs.length > 0) {
      setTabs(restoredTabsState.tabs)
      setActiveTabId(restoredTabsState.activeTabId || restoredTabsState.tabs[0].id)
    } else {
      setTabs([])
      setActiveTabId("")
    }

    const restoredQueries = getTabQueries(targetWorkspaceId)
    setTabQueries(restoredQueries)
    tabQueriesRef.current = restoredQueries

    const restoredSidebar = getSidebarState(targetWorkspaceId)
    if (restoredSidebar) {
      if (restoredSidebar.activeConnectionId !== undefined) {
        setActiveConnectionId(restoredSidebar.activeConnectionId)
      }
      if (restoredSidebar.selectedDatabase) {
        setSelectedDatabase(restoredSidebar.selectedDatabase)
      }
      if (restoredSidebar.selectedSchema) {
        setSelectedSchema(restoredSidebar.selectedSchema)
      }
      if (restoredSidebar.selectedTable !== undefined) {
        setSelectedTable(restoredSidebar.selectedTable)
      }
      if (restoredSidebar.selectedDatabases) {
        setSelectedDatabases(restoredSidebar.selectedDatabases)
      }
      if (restoredSidebar.selectedSchemas) {
        setSelectedSchemas(restoredSidebar.selectedSchemas)
      }
    }

    // 5. Connect all connections belonging to target workspace
    const targetConnsToConnect = savedConnections.filter(
      (c) =>
        (targetWs.connectionIds.length === 0 || targetConnSet.has(c.id)) &&
        !connectedSources[c.id],
    )
    for (const conn of targetConnsToConnect) {
      autoConnectedMapRef.current[conn.id] = true
      try {
        await connectAndRegisterSource(conn)
      } catch (err) {
        console.error(`Auto-connect error for ${conn.name}:`, err)
      }
    }

    if (targetWs.connectionIds && targetWs.connectionIds.length > 0) {
      const activeInTarget = targetWs.connectionIds.find(
        (id) =>
          connectedSources[id] || targetConnsToConnect.some((c) => c.id === id),
      )
      setActiveConnectionId(activeInTarget || targetWs.connectionIds[0])
    } else {
      setActiveConnectionId(null)
    }
  }

  return {
    workspaces,
    setWorkspaces,
    activeWorkspaceId,
    setActiveWorkspaceId,
    activeWorkspace,
    handleCreateWorkspace,
    handleRenameWorkspace,
    handleDeleteWorkspace,
    handleUpdateWorkspaceConnections,
    handleToggleConnectionInWorkspace,
    handleSwitchWorkspace,
  }
}
