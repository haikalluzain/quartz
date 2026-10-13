import React from "react"
import {
  Play,
  Square,
  Plus,
  Minus,
  Undo2,
  ArrowUpFromLine,
  Download,
  Maximize2,
  Minimize2,
  RefreshCw,
  Code2,
  ChevronUp,
  ChevronDown,
  Loader2,
  Check,
  Pencil,
  X,
} from "lucide-react"

export interface TableToolbarProps {
  isQueryRunning: boolean
  isRefreshing: boolean
  refreshRotation: number
  hasPrimaryKey: boolean
  selectedRowKeysCount: number
  pendingChangeCount: number
  isCommitting: boolean
  filteredRowCount: number
  gridFilter: string
  isConsoleOpen: boolean
  isGridMaximized: boolean
  isRedis?: boolean
  isEditingRedis?: boolean
  isRedisDirty?: boolean
  isSavingRedis?: boolean
  redisSaveSuccess?: boolean
  isRedisReadOnly?: boolean
  onStartEditRedis?: () => void
  onCancelEditRedis?: () => void
  onRevertRedis?: () => void
  onSaveRedis?: () => void
  onRun: () => void
  onRefreshClick: () => void
  onStop?: () => void
  onAddRow: () => void
  onDeleteRow: () => void
  onRevert: () => void
  onCommit: () => void
  onExportCsv: () => void
  onGridFilterChange: (val: string) => void
  onToggleConsole: () => void
  onToggleMaximizeGrid: () => void
}

export const TableToolbar: React.FC<TableToolbarProps> = ({
  isQueryRunning,
  isRefreshing,
  refreshRotation,
  hasPrimaryKey,
  selectedRowKeysCount,
  pendingChangeCount,
  isCommitting,
  filteredRowCount,
  gridFilter,
  isConsoleOpen,
  isGridMaximized,
  isRedis = false,
  isEditingRedis = false,
  isRedisDirty = false,
  isSavingRedis = false,
  redisSaveSuccess = false,
  isRedisReadOnly = false,
  onStartEditRedis,
  onCancelEditRedis,
  onRevertRedis,
  onSaveRedis,
  onRun,
  onRefreshClick,
  onStop,
  onAddRow,
  onDeleteRow,
  onRevert,
  onCommit,
  onExportCsv,
  onGridFilterChange,
  onToggleConsole,
  onToggleMaximizeGrid,
}) => {
  return (
    <div className="h-10 border-b border-border-base bg-surface flex items-center justify-between px-3 shrink-0 gap-2">
      {/* Left Toolbar Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {/* Run Button (omitted for Redis key viewer) */}
        {!isRedis && (
          <button
            type="button"
            onClick={onRun}
            disabled={isQueryRunning}
            title="Run Query (⌘↵)"
            className={`w-16 h-6 flex items-center justify-center gap-1.5 rounded bg-accent text-[#141413] font-medium text-xs transition-colors duration-150 cursor-pointer active:scale-95 shrink-0 ${
              isQueryRunning
                ? "bg-[#3d857f] shadow-inner ring-1 ring-[#4FA39C]/40 cursor-wait"
                : "hover:bg-[#45928C]"
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Run</span>
          </button>
        )}

        {/* Refresh icon - borderless */}
        <button
          type="button"
          onClick={onRefreshClick}
          className={`w-6 h-6 rounded transition-colors flex items-center justify-center shrink-0 ${
            isRefreshing
              ? "text-accent hover:bg-elevated cursor-default"
              : "text-muted hover:text-accent hover:bg-elevated cursor-pointer"
          }`}
          title={isRedis ? "Refresh Key Data" : "Refresh Table Data"}
        >
          <span
            style={{
              transform: `rotate(${refreshRotation}deg)`,
              transformOrigin: "center",
              transition:
                refreshRotation > 0
                  ? "transform 1000ms cubic-bezier(0.4, 0, 0.2, 1)"
                  : "none",
            }}
            className="w-3.5 h-3.5 flex items-center justify-center shrink-0 pointer-events-none will-change-transform [transform-style:preserve-3d]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </span>
        </button>

        {/* Cancel / Stop Button - borderless */}
        <button
          type="button"
          onClick={onStop}
          disabled={!isQueryRunning}
          className="w-6 h-6 text-muted hover:text-status-danger hover:bg-elevated rounded transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shrink-0"
          title="Cancel Execution"
        >
          <Square className="w-2.5 h-2.5 fill-current" />
        </button>

        <div className="h-4 w-px bg-[#282723] mx-1"></div>

        {/* Relational Row Actions (omitted for Redis) */}
        {!isRedis && (
          <>
            {/* Add Row Button (+) - borderless matching refresh/stop */}
            <button
              type="button"
              onClick={onAddRow}
              disabled={!hasPrimaryKey || isQueryRunning}
              className="p-1.5 text-muted hover:text-status-success hover:bg-elevated rounded transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center"
              title={
                hasPrimaryKey
                  ? "Add New Row (+)"
                  : "Cannot add rows: table has no primary key"
              }
            >
              <Plus className="w-3.5 h-3.5 text-status-success" />
            </button>

            {/* Delete Row Button (−) - borderless matching refresh/stop */}
            <button
              type="button"
              onClick={onDeleteRow}
              disabled={
                !hasPrimaryKey || selectedRowKeysCount === 0 || isQueryRunning
              }
              className="p-1.5 text-muted hover:text-status-danger hover:bg-elevated rounded transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center"
              title={
                hasPrimaryKey
                  ? selectedRowKeysCount > 0
                    ? `Delete ${selectedRowKeysCount} selected row(s)`
                    : "Select rows to delete"
                  : "Cannot delete rows: table has no primary key"
              }
            >
              <Minus className="w-3.5 h-3.5 text-status-danger" />
            </button>

            {/* Undo / Revert Button - borderless matching refresh/stop */}
            <button
              type="button"
              onClick={onRevert}
              disabled={pendingChangeCount === 0 || isCommitting}
              className="p-1.5 text-muted hover:text-primary hover:bg-elevated rounded transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center"
              title={`Revert all uncommitted changes (${pendingChangeCount})`}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>

            {/* Commit Button - borderless matching refresh/stop with badge */}
            <button
              type="button"
              onClick={onCommit}
              disabled={
                pendingChangeCount === 0 || isCommitting || !hasPrimaryKey
              }
              className={`relative p-1.5 rounded transition cursor-pointer flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed ${
                pendingChangeCount > 0 && hasPrimaryKey
                  ? "text-status-success hover:bg-elevated"
                  : "text-muted hover:text-primary hover:bg-elevated"
              }`}
              title={`Commit ${pendingChangeCount} pending change(s) in a single atomic transaction`}
            >
              <ArrowUpFromLine className="w-3.5 h-3.5" />
              {pendingChangeCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 px-1 min-w-[13px] h-[13px] flex items-center justify-center rounded-full bg-status-success text-[#141413] text-[9px] font-bold leading-none">
                  {pendingChangeCount}
                </span>
              )}
            </button>

            <div className="h-4 w-px bg-[#282723] mx-1"></div>
          </>
        )}

        {/* Redis Key Actions: Undo, Commit, Edit/Cancel */}
        {isRedis && (
          <>
            {/* Undo / Revert Button */}
            <button
              type="button"
              onClick={onRevertRedis}
              disabled={!isEditingRedis || !isRedisDirty || isSavingRedis}
              className="w-6 h-6 text-muted hover:text-primary hover:bg-elevated rounded transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shrink-0"
              title="Revert unsaved changes"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>

            {/* Commit / Save Button */}
            <button
              type="button"
              onClick={onSaveRedis}
              disabled={!isEditingRedis || !isRedisDirty || isSavingRedis}
              className={`w-6 h-6 rounded transition-colors cursor-pointer flex items-center justify-center shrink-0 disabled:opacity-30 disabled:cursor-not-allowed ${
                isRedisDirty
                  ? "text-status-success hover:bg-elevated"
                  : "text-muted hover:text-primary hover:bg-elevated"
              }`}
              title="Commit changes to Redis (⌘S)"
            >
              {isSavingRedis ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : redisSaveSuccess ? (
                <Check className="w-3.5 h-3.5 text-status-success" />
              ) : (
                <ArrowUpFromLine className="w-3.5 h-3.5" />
              )}
            </button>

            {/* Edit / Cancel Button */}
            {isRedisReadOnly ? (
              <span
                className="px-1 text-muted text-[11px] font-mono shrink-0"
                title="Complex collections (Hash, List, Set, ZSet) are read-only in this viewer"
              >
                Read-only collection
              </span>
            ) : !isEditingRedis ? (
              <button
                type="button"
                onClick={onStartEditRedis}
                className="w-6 h-6 text-muted hover:text-accent hover:bg-elevated rounded transition-colors cursor-pointer flex items-center justify-center shrink-0"
                title="Edit key value (E)"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onCancelEditRedis}
                disabled={isSavingRedis}
                className="w-6 h-6 flex items-center justify-center rounded bg-status-danger/15 hover:bg-status-danger/25 text-status-danger transition-colors cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                title="Exit edit mode (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <div className="h-4 w-px bg-[#282723] mx-1"></div>
          </>
        )}

        {/* CSV Export */}
        <button
          type="button"
          onClick={onExportCsv}
          disabled={filteredRowCount === 0}
          className="w-6 h-6 text-muted hover:text-primary hover:bg-elevated rounded transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shrink-0"
          title={isRedis ? "Export Key Data" : "Export to CSV"}
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right Toolbar Metadata & Actions */}
      <div className="flex items-center gap-2">
        {/* Row count */}
        <span className="text-[11px] font-mono text-muted">
          {isRedis
            ? filteredRowCount === 1
              ? "1 key"
              : `${filteredRowCount} keys`
            : `${filteredRowCount} rows`}
        </span>

        {/* Fast Row Filter */}
        <div className="relative">
          <input
            type="text"
            value={gridFilter}
            onChange={(e) => onGridFilterChange(e.target.value)}
            placeholder={isRedis ? "Filter content..." : "Filter rows..."}
            className="bg-base border border-border-base text-primary text-xs rounded px-2 py-1 outline-none w-36 focus:border-accent placeholder-[#78756D] font-mono"
          />
        </div>

        {/* Console Toggle Button in top navigation/option bar (SQL only) */}
        {!isRedis && (
          <button
            type="button"
            onClick={onToggleConsole}
            className={`flex items-center gap-1 px-2 py-1 rounded border text-xs transition cursor-pointer ${
              isConsoleOpen
                ? "bg-elevated border-border-hover text-primary"
                : "bg-base border-border-base hover:border-border-hover text-muted"
            }`}
            title={
              isConsoleOpen
                ? "Collapse query console"
                : "Expand query console"
            }
          >
            <Code2 className="w-3.5 h-3.5 text-accent" />
            <span>SQL</span>
            {isConsoleOpen ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>
        )}

        {/* Maximize Grid */}
        <button
          type="button"
          onClick={onToggleMaximizeGrid}
          className="p-1 text-muted hover:text-primary rounded hover:bg-elevated transition cursor-pointer"
          title={isGridMaximized ? "Restore View" : "Maximize Grid"}
        >
          {isGridMaximized ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    </div>
  )
}
