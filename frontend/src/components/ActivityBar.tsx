import React from "react"
import { Database, Terminal, Folder, Clock, Layers } from "lucide-react"

export type ActiveNavTab = "explorer" | "scratches" | "files" | "history"

interface ActivityBarProps {
  activeTab: ActiveNavTab
  onSelectTab: (tab: ActiveNavTab) => void
}

export const ActivityBar: React.FC<ActivityBarProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <aside className="w-11 border-r border-border-base bg-surface flex flex-col items-center py-3 justify-between shrink-0 select-none">
      {/* Top Action Tabs */}
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={() => onSelectTab("explorer")}
          className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer outline-none ${
            activeTab === "explorer"
              ? "text-accent bg-accent-subtle border border-accent/30"
              : "text-muted hover:text-primary hover:bg-hover"
          }`}
          title="Database Explorer (Cmd+1)"
        >
          <Database className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("scratches")}
          className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer outline-none ${
            activeTab === "scratches"
              ? "text-accent bg-accent-subtle border border-accent/30"
              : "text-muted hover:text-primary hover:bg-hover"
          }`}
          title="Scratches & Consoles (Cmd+2)"
        >
          <Terminal className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("files")}
          className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer outline-none ${
            activeTab === "files"
              ? "text-accent bg-accent-subtle border border-accent/30"
              : "text-muted hover:text-primary hover:bg-hover"
          }`}
          title="Local SQL Files (Cmd+3)"
        >
          <Folder className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("history")}
          className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer outline-none ${
            activeTab === "history"
              ? "text-accent bg-accent-subtle border border-accent/30"
              : "text-muted hover:text-primary hover:bg-hover"
          }`}
          title="Query History"
        >
          <Clock className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Visualizer / ERD Icon */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className="w-8 h-8 rounded flex items-center justify-center text-muted hover:text-primary hover:bg-hover transition-colors cursor-pointer outline-none"
          title="ERD / Schema Visualizer (Coming Soon)"
        >
          <Layers className="w-4 h-4" />
        </button>
      </div>
    </aside>
  )
}
