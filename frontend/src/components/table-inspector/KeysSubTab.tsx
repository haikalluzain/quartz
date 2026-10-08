import React from "react"
import { Trash2 } from "lucide-react"
import { ConstraintInfo } from "../../../bindings/quartz/internal/domain/models"

interface KeysSubTabProps {
  keyConstraints: ConstraintInfo[]
  isLoading?: boolean
  onExecuteAlteration?: (sql: string) => Promise<void>
  onDropConstraint: (constraintName: string, constraintType: string) => void
}

export const KeysSubTab: React.FC<KeysSubTabProps> = ({
  keyConstraints,
  isLoading,
  onExecuteAlteration,
  onDropConstraint,
}) => {
  return (
    <div className="flex-1 overflow-auto p-4 space-y-3">
      {keyConstraints.length > 0 ? (
        keyConstraints.map((con, idx) => (
          <div
            key={con.name || idx}
            className="p-3.5 rounded bg-surface border border-border-base group"
          >
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <span
                  className={
                    con.type === "PRIMARY KEY"
                      ? "text-status-warning"
                      : "text-status-info"
                  }
                >
                  {con.type === "PRIMARY KEY" ? "🔑" : "🗝️"}
                </span>
                <span className="font-mono font-medium text-xs text-primary">
                  {con.name}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded font-mono border ${
                    con.type === "PRIMARY KEY"
                      ? "bg-base text-status-warning border-[#C4A470]/30"
                      : "bg-base text-status-info border-[#7A9BB8]/30"
                  }`}
                >
                  {con.type}
                </span>
                {onExecuteAlteration && (
                  <button
                    onClick={() => onDropConstraint(con.name, con.type)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-muted hover:text-status-danger hover:bg-hover rounded transition cursor-pointer"
                    title={`Drop constraint ${con.name}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs font-mono text-muted">
              Column:{" "}
              <span className="text-primary">{con.columnName}</span>
              {con.type === "FOREIGN KEY" && con.foreignTable && (
                <span>
                  {" "}
                  → References:{" "}
                  <span className="text-accent">
                    {con.foreignSchema ? `${con.foreignSchema}.` : ""}
                    {con.foreignTable}({con.foreignColumn})
                  </span>
                </span>
              )}
            </p>
          </div>
        ))
      ) : (
        <div className="text-center py-8 text-muted text-xs font-mono">
          {isLoading
            ? "Loading key constraints..."
            : "No key constraints defined on this table"}
        </div>
      )}
    </div>
  )
}
