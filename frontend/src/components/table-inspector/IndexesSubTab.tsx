import React from "react"
import { Trash2 } from "lucide-react"
import { IndexInfo } from "../../../bindings/quartz/internal/domain/models"

interface IndexesSubTabProps {
  indexes: IndexInfo[]
  isLoading?: boolean
  onExecuteAlteration?: (sql: string) => Promise<void>
  onDropIndex: (indexName: string) => void
}

export const IndexesSubTab: React.FC<IndexesSubTabProps> = ({
  indexes,
  isLoading,
  onExecuteAlteration,
  onDropIndex,
}) => {
  return (
    <div className="flex-1 overflow-auto p-4 space-y-2 text-xs font-mono">
      {indexes.length > 0 ? (
        indexes.map((idx, i) => (
          <div
            key={idx.name || i}
            className="p-3 rounded bg-surface border border-border-base flex items-center justify-between group"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="text-accent">⚡</span>
                <span className="text-primary font-medium">
                  {idx.name}
                </span>
                {idx.isUnique && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-status-warning/10 text-status-warning border border-[#C4A470]/30">
                    UNIQUE
                  </span>
                )}
                {idx.isPrimary && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-status-success/10 text-status-success border border-[#7E9F85]/30">
                    PRIMARY
                  </span>
                )}
              </div>
              <div className="text-muted text-[11px] mt-1 pl-5">
                {idx.definition ||
                  `${idx.type} (${idx.columns?.join(", ") || ""})`}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-muted uppercase">
                {idx.type}
              </span>
              {onExecuteAlteration && !idx.isPrimary && (
                <button
                  onClick={() => onDropIndex(idx.name)}
                  className="opacity-0 group-hover:opacity-100 p-1 text-muted hover:text-status-danger hover:bg-hover rounded transition cursor-pointer"
                  title={`Drop index ${idx.name}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        ))
      ) : (
        <div className="text-center py-8 text-muted text-xs font-mono">
          {isLoading
            ? "Loading indexes..."
            : "No indexes defined on this table"}
        </div>
      )}
    </div>
  )
}
