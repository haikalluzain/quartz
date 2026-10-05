import React from "react"
import { QueryHistoryItem } from "../../types/database"

interface QueryHistoryViewProps {
  queryHistory?: QueryHistoryItem[]
  onSelectHistoryQuery?: (sql: string) => void
}

export const QueryHistoryView: React.FC<QueryHistoryViewProps> = ({
  queryHistory = [],
  onSelectHistoryQuery,
}) => {
  return (
    <div className="flex-1 overflow-y-auto p-2 text-xs space-y-1.5">
      <div className="px-1 text-[11px] font-mono text-muted uppercase">
        Recent Executions
        {queryHistory.length > 0 ? ` (${queryHistory.length})` : ""}
      </div>
      {queryHistory.length === 0 ? (
        <div className="p-4 text-center text-muted">
          No query history yet
        </div>
      ) : (
        queryHistory.map((h) => (
          <div
            key={h.id}
            onClick={() =>
              onSelectHistoryQuery && onSelectHistoryQuery(h.sql)
            }
            className="p-2 rounded bg-base hover:bg-elevated border border-border-base cursor-pointer space-y-1 transition"
          >
            <div className="flex items-center justify-between text-[10px] font-mono text-muted">
              <span
                className={h.success ? "text-status-success" : "text-status-danger"}
              >
                {h.success ? "Success" : "Error"}
              </span>
              <span>{h.durationMs.toFixed(1)}ms</span>
            </div>
            <div className="font-mono text-[11px] text-primary line-clamp-2 select-text">
              {h.sql}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
