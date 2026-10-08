import React from "react"
import { Pencil, Trash2 } from "lucide-react"
import { ColumnInfo } from "../../../bindings/quartz/internal/domain/models"
import { isAutoIncrementColumn } from "../../utils/columnTypeHelper"

interface ColumnsSubTabProps {
  columns: ColumnInfo[]
  isLoading?: boolean
  onExecuteAlteration?: (sql: string) => Promise<void>
  onEditColumn: (column: ColumnInfo) => void
  onDropColumn: (columnName: string) => void
}

export const ColumnsSubTab: React.FC<ColumnsSubTabProps> = ({
  columns,
  isLoading,
  onExecuteAlteration,
  onEditColumn,
  onDropColumn,
}) => {
  return (
    <div className="flex-1 overflow-auto bg-base relative">
      <table className="min-w-full text-left border-collapse text-xs font-mono">
        <thead className="sticky top-0 bg-surface border-b border-border-base text-muted select-none z-10">
          <tr>
            <th className="w-9 px-1 py-1.5 text-center text-faint border-r border-border-base whitespace-nowrap">
              #
            </th>
            <th className="px-3.5 py-1.5 border-r border-border-base whitespace-nowrap">
              Column Name
            </th>
            <th className="px-3.5 py-1.5 border-r border-border-base whitespace-nowrap">
              Data Type
            </th>
            <th className="px-3.5 py-1.5 border-r border-border-base whitespace-nowrap">
              Nullable
            </th>
            <th className="px-3.5 py-1.5 border-r border-border-base whitespace-nowrap">
              Default
            </th>
            <th className="px-3.5 py-1.5 border-r border-border-base whitespace-nowrap">
              Key / Reference
            </th>
            {onExecuteAlteration && (
              <th className="w-14 min-w-[56px] max-w-[56px] px-2 py-1.5 text-center whitespace-nowrap">
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#201F1C]">
          {columns.length > 0 ? (
            columns.map((col, idx) => (
              <tr
                key={col.name || idx}
                onDoubleClick={() =>
                  onExecuteAlteration && onEditColumn(col)
                }
                className="hover:bg-elevated/60 transition group"
              >
                <td className="w-9 px-1 py-1 text-center text-faint border-r border-border-subtle whitespace-nowrap">
                  {onExecuteAlteration ? (
                    <div className="relative w-6 h-5 mx-auto flex items-center justify-center">
                      <span className="absolute inset-0 flex items-center justify-center group-hover:opacity-0 pointer-events-none select-none font-mono text-faint transition-opacity">
                        {col.ordinalPosition || idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onEditColumn(col)
                        }}
                        className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto text-muted hover:text-accent rounded transition cursor-pointer"
                        title={`Edit column ${col.name}`}
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <span className="font-mono">
                      {col.ordinalPosition || idx + 1}
                    </span>
                  )}
                </td>
                <td className="px-3.5 py-1.5 text-primary font-medium border-r border-border-subtle whitespace-nowrap">
                  {col.isPrimaryKey && (
                    <span
                      className="text-status-warning mr-1.5"
                      title="Primary Key"
                    >
                      🔑
                    </span>
                  )}
                  {col.isForeignKey && (
                    <span
                      className="text-status-info mr-1.5"
                      title="Foreign Key"
                    >
                      🗝️
                    </span>
                  )}
                  <span>{col.name}</span>
                </td>
                <td className="px-3.5 py-1.5 text-accent font-mono text-xs border-r border-border-subtle whitespace-nowrap">
                  {col.dataType}
                </td>
                <td
                  className={`px-3.5 py-1.5 border-r border-border-subtle whitespace-nowrap ${col.isNullable ? "text-muted" : "text-status-danger"}`}
                >
                  {col.isNullable ? "YES" : "NO"}
                </td>
                <td className="px-3.5 py-1.5 text-secondary border-r border-border-subtle whitespace-nowrap">
                  {col.defaultValue ? (
                    col.defaultValue
                  ) : (
                    <span className="text-faint">NULL</span>
                  )}
                </td>
                <td className="px-3.5 py-1.5 border-r border-border-subtle whitespace-nowrap">
                  {col.isPrimaryKey && (
                    <span
                      className="text-[10px] px-1.5 py-0.2 rounded bg-status-warning/10 text-status-warning border border-[#C4A470]/25 mr-1.5"
                      title="Primary Key"
                    >
                      PK
                    </span>
                  )}
                  {isAutoIncrementColumn(col) && (
                    <span
                      className="text-[10px] px-1.5 py-0.2 rounded bg-accent/10 text-accent border border-[#4FA39C]/25 mr-1.5"
                      title="Auto Increment"
                    >
                      AUTO
                    </span>
                  )}
                  {col.isForeignKey && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#7A9BB8]/10 text-status-info border border-[#7A9BB8]/25">
                      FK →{" "}
                      {col.foreignTable
                        ? `${col.foreignTable}(${col.foreignColumn})`
                        : "Ref"}
                    </span>
                  )}
                  {!col.isPrimaryKey &&
                    !col.isForeignKey &&
                    !isAutoIncrementColumn(col) && (
                      <span className="text-faint">—</span>
                    )}
                </td>
                {onExecuteAlteration && (
                  <td className="w-14 min-w-[56px] max-w-[56px] px-2 py-1 text-center whitespace-nowrap">
                    <div className="flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onDropColumn(col.name)
                        }}
                        className="w-6 h-5 flex items-center justify-center text-muted hover:text-status-danger hover:bg-hover rounded transition cursor-pointer"
                        title={`Drop column ${col.name}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))
          ) : (
            <tr>
              <td
                colSpan={onExecuteAlteration ? 7 : 6}
                className="text-center py-8 text-muted whitespace-nowrap"
              >
                {isLoading
                  ? "Loading table columns..."
                  : "No columns found"}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
