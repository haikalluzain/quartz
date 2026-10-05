import React from "react"
import { FileCode } from "lucide-react"

export const ProjectFilesView: React.FC = () => {
  return (
    <div className="flex-1 overflow-y-auto p-3 text-xs text-muted">
      <div className="font-mono text-[11px] uppercase mb-2">
        Project Scripts
      </div>
      <div className="space-y-1">
        <div className="flex items-center gap-2 p-1.5 rounded hover:bg-hover cursor-pointer text-primary">
          <FileCode className="w-3.5 h-3.5 text-accent" />
          <span>migrations/001_init.sql</span>
        </div>
        <div className="flex items-center gap-2 p-1.5 rounded hover:bg-hover cursor-pointer text-primary">
          <FileCode className="w-3.5 h-3.5 text-accent" />
          <span>queries/offering_sync.sql</span>
        </div>
      </div>
    </div>
  )
}
