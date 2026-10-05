import React from "react"
import { Terminal, Plus } from "lucide-react"

interface ConsoleTabItem {
  id: string
  title: string
  type: string
}

interface ScratchesViewProps {
  consoleTabs?: ConsoleTabItem[]
  activeConsoleTabId?: string
  onSelectConsoleTab?: (tabId: string) => void
  onNewConsoleTab?: (
    sourceId?: string,
    dbName?: string,
    schemaName?: string,
    defaultSql?: string,
  ) => void
  selectedSourceId?: string
  selectedDatabase?: string
  selectedSchema?: string
}

export const ScratchesView: React.FC<ScratchesViewProps> = ({
  consoleTabs = [],
  activeConsoleTabId,
  onSelectConsoleTab,
  onNewConsoleTab,
  selectedSourceId,
  selectedDatabase,
  selectedSchema,
}) => {
  return (
    <div className="flex-1 overflow-y-auto p-3 text-xs space-y-2">
      <div className="flex items-center justify-between text-muted font-mono text-[11px] mb-2 uppercase">
        <span>
          Query Consoles
          {consoleTabs.length > 0 ? ` (${consoleTabs.length})` : ""}
        </span>
        {onNewConsoleTab && (
          <button
            onClick={() =>
              onNewConsoleTab(
                selectedSourceId,
                selectedDatabase,
                selectedSchema,
                "",
              )
            }
            className="p-1 hover:text-primary hover:bg-hover rounded cursor-pointer transition"
            title="New Query Console"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {consoleTabs.map((c) => (
        <div
          key={c.id}
          onClick={() => onSelectConsoleTab && onSelectConsoleTab(c.id)}
          className={`flex items-center gap-2 p-2 rounded cursor-pointer transition select-none outline-none ${
            activeConsoleTabId === c.id
              ? "bg-elevated text-primary font-medium"
              : "hover:bg-hover text-[#9B9A93]"
          }`}
        >
          <Terminal className="w-3.5 h-3.5 text-accent" />
          <span className="font-mono text-xs">{c.title}</span>
        </div>
      ))}
    </div>
  )
}
