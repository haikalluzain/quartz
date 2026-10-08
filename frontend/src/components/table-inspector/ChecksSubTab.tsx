import React from "react"
import { CheckCircle2, Trash2 } from "lucide-react"
import { ConstraintInfo } from "../../../bindings/quartz/internal/domain/models"

interface ChecksSubTabProps {
  checkConstraints: ConstraintInfo[]
  isLoading?: boolean
  onExecuteAlteration?: (sql: string) => Promise<void>
  onDropConstraint: (constraintName: string, constraintType: string) => void
}

export const ChecksSubTab: React.FC<ChecksSubTabProps> = ({
  checkConstraints,
  isLoading,
  onExecuteAlteration,
  onDropConstraint,
}) => {
  return (
    <div className="flex-1 overflow-auto p-4 space-y-2 text-xs font-mono">
      {checkConstraints.length > 0 ? (
        checkConstraints.map((chk, i) => (
          <div
            key={chk.name || i}
            className="p-3 rounded bg-surface border border-border-base group"
          >
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-status-success" />
                <span className="text-primary font-medium">
                  {chk.name}
                </span>
              </div>
              {onExecuteAlteration && (
                <button
                  onClick={() => onDropConstraint(chk.name, "CHECK")}
                  className="opacity-0 group-hover:opacity-100 p-1 text-muted hover:text-status-danger hover:bg-hover rounded transition cursor-pointer"
                  title={`Drop constraint ${chk.name}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="text-status-success text-[11px] pl-5">
              CHECK ({chk.checkClause})
            </div>
          </div>
        ))
      ) : (
        <div className="text-center py-8 text-muted text-xs font-mono">
          {isLoading
            ? "Loading check constraints..."
            : "No check constraints defined on this table"}
        </div>
      )}
    </div>
  )
}
