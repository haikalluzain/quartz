import React, { useState, useRef, useEffect } from "react"
import {
  Folder,
  ChevronDown,
  Plus,
  Check,
  Trash2,
  Edit2,
  Database,
  Layers,
  X,
} from "lucide-react"
import { Workspace } from "../types/workspace"
import { Button } from "./ui/Button"
import { Badge } from "./ui/Badge"

interface WorkspaceSelectorProps {
  workspaces: Workspace[]
  activeWorkspaceId: string
  savedConnections: Array<{
    id: string
    name: string
    engine: string
    database?: string
  }>
  onSelectWorkspace: (workspaceId: string) => void
  onCreateWorkspace: (name: string, connectionIds: string[]) => void
  onRenameWorkspace: (workspaceId: string, newName: string) => void
  onDeleteWorkspace: (workspaceId: string) => void
  onUpdateWorkspaceConnections: (
    workspaceId: string,
    connectionIds: string[],
  ) => void
}

export const WorkspaceSelector: React.FC<WorkspaceSelectorProps> = ({
  workspaces,
  activeWorkspaceId,
  savedConnections,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onUpdateWorkspaceConnections,
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [newWorkspaceName, setNewWorkspaceName] = useState("")
  const [editingWorkspaceId, setEditingWorkspaceId] = useState<string | null>(
    null,
  )
  const [editingName, setEditingName] = useState("")
  const [managingWorkspaceId, setManagingWorkspaceId] = useState<string | null>(
    null,
  )

  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ||
    workspaces[0] || {
      id: "default",
      name: "Default",
      connectionIds: [],
    }

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false)
        setIsCreating(false)
        setEditingWorkspaceId(null)
        setManagingWorkspaceId(null)
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside)
    }
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [isOpen])

  // Focus input when creating
  useEffect(() => {
    if (isCreating && inputRef.current) {
      inputRef.current.focus()
    }
  }, [isCreating])

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newWorkspaceName.trim()
    if (!trimmed) return
    const defaultConnectionIds = savedConnections.map((c) => c.id)
    onCreateWorkspace(trimmed, defaultConnectionIds)
    setNewWorkspaceName("")
    setIsCreating(false)
  }

  const handleRenameSubmit = (workspaceId: string) => {
    const trimmed = editingName.trim()
    if (trimmed) {
      onRenameWorkspace(workspaceId, trimmed)
    }
    setEditingWorkspaceId(null)
  }

  const managingWorkspace = workspaces.find((w) => w.id === managingWorkspaceId)

  const toggleConnectionInWorkspace = (
    workspaceId: string,
    connectionId: string,
  ) => {
    const targetWs = workspaces.find((w) => w.id === workspaceId)
    if (!targetWs) return
    const currentIds = new Set(targetWs.connectionIds)
    if (currentIds.has(connectionId)) {
      currentIds.delete(connectionId)
    } else {
      currentIds.add(connectionId)
    }
    onUpdateWorkspaceConnections(workspaceId, Array.from(currentIds))
  }

  return (
    <div className="relative inline-block font-ui" ref={dropdownRef}>
      {/* Top Header Pill */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-2.5 py-1 h-7 rounded border border-border-base bg-elevated text-xs font-normal text-primary hover:border-border-hover hover:bg-hover transition-colors cursor-pointer select-none"
        title="Switch or Manage Workspace (DataGrip style)"
      >
        <Folder className="w-3.5 h-3.5 text-status-warning" />
        <span className="font-sans font-medium text-xs tracking-tight text-[#FAF9F5] max-w-[140px] truncate">
          {activeWorkspace.name}
        </span>
        <Badge size="micro" variant="neutral">
          {activeWorkspace.connectionIds?.length ?? 0}
        </Badge>
        <ChevronDown className="w-3 h-3 text-muted" />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 mt-1.5 w-72 rounded-md bg-surface border border-border-base shadow-2xl z-50 py-1 text-xs text-primary animate-in fade-in duration-100">
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-border-subtle text-[11px] font-mono text-muted">
            <span>WORKSPACES ({workspaces.length})</span>
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="flex items-center gap-1 text-accent hover:text-accent-hover transition-colors cursor-pointer"
              title="New Workspace"
            >
              <Plus className="w-3 h-3" />
              <span>New</span>
            </button>
          </div>

          {/* Inline Create Input */}
          {isCreating && (
            <form
              onSubmit={handleCreateSubmit}
              className="p-2 border-b border-border-subtle bg-elevated"
            >
              <div className="text-[11px] text-muted mb-1 font-mono">
                Workspace Name
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  ref={inputRef}
                  type="text"
                  value={newWorkspaceName}
                  onChange={(e) => setNewWorkspaceName(e.target.value)}
                  placeholder="e.g. analytics, dev, prod"
                  className="flex-1 bg-base border border-border-base rounded px-2 py-1 text-xs text-primary focus:outline-none focus:border-accent font-sans"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="xs"
                  disabled={!newWorkspaceName.trim()}
                >
                  Create
                </Button>
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="p-1 text-muted hover:text-primary transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}

          {/* Manage Connections Subview Modal */}
          {managingWorkspaceId && managingWorkspace ? (
            <div className="p-2.5 max-h-80 overflow-y-auto">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-border-subtle">
                <div>
                  <div className="font-medium text-primary flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-accent" />
                    <span>Assign Data Sources</span>
                  </div>
                  <div className="text-[11px] text-muted font-sans">
                    Workspace: {managingWorkspace.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setManagingWorkspaceId(null)}
                  className="p-1 text-muted hover:text-primary rounded transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {savedConnections.length === 0 ? (
                <div className="text-muted text-center py-4 text-xs font-mono">
                  No saved connections yet.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {savedConnections.map((conn) => {
                    const isChecked = managingWorkspace.connectionIds.includes(
                      conn.id,
                    )
                    return (
                      <label
                        key={conn.id}
                        className="flex items-center justify-between p-1.5 rounded hover:bg-elevated cursor-pointer transition-colors border border-transparent hover:border-border-base"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              toggleConnectionInWorkspace(
                                managingWorkspace.id,
                                conn.id,
                              )
                            }
                            className="rounded border-border-hover bg-base text-accent focus:ring-0 cursor-pointer"
                          />
                          <div className="truncate">
                            <span className="font-mono text-xs text-primary">
                              {conn.name}
                            </span>
                            <span className="text-[10px] text-muted ml-1.5 font-mono">
                              ({conn.engine})
                            </span>
                          </div>
                        </div>
                      </label>
                    )
                  })}
                </div>
              )}

              <div className="pt-2 mt-2 border-t border-border-subtle flex justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => setManagingWorkspaceId(null)}
                >
                  Done
                </Button>
              </div>
            </div>
          ) : (
            /* Workspaces List */
            <div className="max-h-72 overflow-y-auto py-1">
              {workspaces.map((ws) => {
                const isActive = ws.id === activeWorkspaceId
                const isEditing = ws.id === editingWorkspaceId

                return (
                  <div
                    key={ws.id}
                    className={`group flex items-center justify-between px-3 py-1.5 transition-colors ${
                      isActive
                        ? "bg-elevated text-primary"
                        : "hover:bg-hover text-secondary hover:text-primary"
                    }`}
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-1.5 flex-1 pr-2">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenameSubmit(ws.id)
                            if (e.key === "Escape") setEditingWorkspaceId(null)
                          }}
                          autoFocus
                          className="flex-1 bg-base border border-border-base rounded px-1.5 py-0.5 text-xs text-primary font-sans focus:outline-none focus:border-accent"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSubmit(ws.id)}
                          className="p-1 text-accent hover:text-accent-hover transition-colors cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingWorkspaceId(null)}
                          className="p-1 text-muted hover:text-primary transition-colors cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div
                        onClick={() => {
                          onSelectWorkspace(ws.id)
                          setIsOpen(false)
                        }}
                        className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer"
                      >
                        <Folder
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? "text-status-warning" : "text-muted"
                          }`}
                        />
                        <span className="font-sans text-xs truncate">
                          {ws.name}
                        </span>
                        <Badge size="micro" variant="neutral">
                          {ws.connectionIds?.length ?? 0}
                        </Badge>
                        {isActive && (
                          <Check className="w-3 h-3 text-status-success ml-auto shrink-0" />
                        )}
                      </div>
                    )}

                    {/* Quick action buttons */}
                    {!isEditing && (
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setManagingWorkspaceId(ws.id)
                          }}
                          className="p-1 text-muted hover:text-accent rounded transition-colors cursor-pointer"
                          title="Assign Data Sources"
                        >
                          <Database className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setEditingWorkspaceId(ws.id)
                            setEditingName(ws.name)
                          }}
                          className="p-1 text-muted hover:text-primary rounded transition-colors cursor-pointer"
                          title="Rename Workspace"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        {workspaces.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              if (
                                confirm(
                                  `Delete workspace "${ws.name}"? (Data sources remain safe)`,
                                )
                              ) {
                                onDeleteWorkspace(ws.id)
                              }
                            }}
                            className="p-1 text-muted hover:text-status-danger rounded transition-colors cursor-pointer"
                            title="Delete Workspace"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Footer note */}
          <div className="px-3 py-1 border-t border-border-subtle text-[10px] text-muted font-mono flex items-center justify-between">
            <span>DataGrip Workspace Mode</span>
            <span>v0.1.0</span>
          </div>
        </div>
      )}
    </div>
  )
}
