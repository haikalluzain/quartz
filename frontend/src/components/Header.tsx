import React from "react"
import { Search, Sliders, Settings, Plus, LogOut } from "lucide-react"
import { Window } from "@wailsio/runtime"
import { WorkspaceSelector } from "./WorkspaceSelector"
import { Workspace } from "../types/workspace"
import { Button } from "./ui/Button"

interface HeaderProps {
  activeConnection: string | null
  latencyMs?: number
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
  onOpenConnectionModal: () => void
  onDisconnect: () => void
  onOpenCmdPalette: () => void
}

export const Header: React.FC<HeaderProps> = ({
  activeConnection,
  latencyMs,
  workspaces,
  activeWorkspaceId,
  savedConnections,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onUpdateWorkspaceConnections,
  onOpenConnectionModal,
  onDisconnect,
  onOpenCmdPalette,
}) => {
  return (
    <header
      className="h-[40px] border-b border-border-base bg-surface flex items-center justify-between pr-4 pl-0 shrink-0 select-none wails-drag font-ui"
      style={
        {
          WebkitAppRegion: "drag",
          "--wails-draggable": "drag",
        } as React.CSSProperties
      }
      onDoubleClick={() => {
        try {
          Window.ToggleMaximise()
        } catch {}
      }}
    >
      {/* Left: Native macOS Traffic Light Reservation & Workspace Selector */}
      <div
        className="flex items-center wails-no-drag"
        style={
          {
            WebkitAppRegion: "no-drag",
            "--wails-draggable": "no-drag",
          } as React.CSSProperties
        }
      >
        {/* Space reserved for macOS native AppKit traffic lights */}
        <div
          className="w-[96px] h-full shrink-0 pointer-events-none"
          aria-hidden="true"
        />

        {/* DataGrip-style Workspace Selector */}
        <WorkspaceSelector
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          savedConnections={savedConnections}
          onSelectWorkspace={onSelectWorkspace}
          onCreateWorkspace={onCreateWorkspace}
          onRenameWorkspace={onRenameWorkspace}
          onDeleteWorkspace={onDeleteWorkspace}
          onUpdateWorkspaceConnections={onUpdateWorkspaceConnections}
        />
      </div>

      {/* Center: Global Command Palette Search (Quiet, unhurried) */}
      <div
        className="flex-1 max-w-md mx-4 wails-no-drag"
        style={
          {
            WebkitAppRegion: "no-drag",
            "--wails-draggable": "no-drag",
          } as React.CSSProperties
        }
      >
        <div
          className="relative group cursor-pointer"
          onClick={onOpenCmdPalette}
        >
          <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-muted group-hover:text-secondary transition-colors">
            <Search className="w-3.5 h-3.5" />
          </div>
          <div className="w-full bg-base border border-border-base group-hover:border-border-hover text-muted text-xs rounded pl-8 pr-3 h-7 flex items-center justify-between transition-colors">
            <span className="truncate">
              Search schemas, tables, scratches...
            </span>
            <kbd className="px-1.5 py-0.5 bg-elevated border border-border-base rounded text-[10px] text-muted font-mono shrink-0">
              ⌘K
            </kbd>
          </div>
        </div>
      </div>

      {/* Right: Quick Status, Disconnect & Action Icons */}
      <div
        className="flex items-center gap-2 text-xs wails-no-drag"
        style={
          {
            WebkitAppRegion: "no-drag",
            "--wails-draggable": "no-drag",
          } as React.CSSProperties
        }
      >
        {activeConnection ? (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDisconnect}
            title="Disconnect Database"
            className="hover:text-status-danger"
          >
            <LogOut className="w-3.5 h-3.5" />
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="xs"
            onClick={onOpenConnectionModal}
            leftIcon={<Plus className="w-3 h-3" />}
          >
            Connect DB
          </Button>
        )}

        <div className="h-3.5 w-[1px] bg-border-base mx-0.5"></div>

        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onOpenConnectionModal}
          title="Connection Settings"
        >
          <Sliders className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          title="App Settings"
        >
          <Settings className="w-3.5 h-3.5" />
        </Button>
      </div>
    </header>
  )
}
