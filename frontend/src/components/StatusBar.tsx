import React from "react"

interface StatusBarProps {
  activeConnection: string | null
  connectionName?: string
  databaseName: string
  activeTable?: string
  activeTabTitle?: string
  serverVersion?: string
  latencyMs?: number
}

export const StatusBar: React.FC<StatusBarProps> = ({
  activeConnection,
  connectionName,
  databaseName,
  activeTable,
  activeTabTitle,
  serverVersion,
  latencyMs,
}) => {
  // Determine if activeTabTitle is redundant with activeTable
  const hasDistinctTabTitle = Boolean(
    activeTabTitle &&
      activeTabTitle !== activeTable &&
      !activeTabTitle.startsWith(`${activeTable} [`) &&
      !activeTabTitle.startsWith(`${activeTable} (`)
  )

  const displayName =
    connectionName || (activeConnection ? "connected" : "disconnected")

  return (
    <footer className="h-7 border-t border-border-base bg-surface flex items-center justify-between px-5 text-[11px] text-muted select-none shrink-0 font-mono">
      {/* Left: Connection Breadcrumbs */}
      <div className="flex items-center gap-2 overflow-hidden whitespace-nowrap min-w-0">
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            activeConnection ? "bg-status-success" : "bg-muted"
          }`}
        />
        <span className="text-primary truncate shrink-0">
          {displayName}
        </span>
        {activeConnection && (
          <>
            {databaseName && (
              <>
                <span className="text-border-hover shrink-0">›</span>
                <span className="text-accent truncate shrink-0">{databaseName}</span>
              </>
            )}
            {activeTable && (
              <>
                <span className="text-border-hover shrink-0">›</span>
                <span className="text-secondary truncate shrink-0">{activeTable}</span>
              </>
            )}
            {hasDistinctTabTitle && (
              <>
                <span className="text-border-hover shrink-0">›</span>
                <span className="text-muted truncate shrink-0">{activeTabTitle}</span>
              </>
            )}
          </>
        )}
      </div>

      {/* Right: Telemetry & File Properties */}
      <div className="flex items-center gap-3 shrink-0">
        {latencyMs !== undefined && (
          <>
            <span className="text-status-success">{latencyMs.toFixed(1)}ms</span>
            <span className="text-border-hover">|</span>
          </>
        )}
        <span>
          {serverVersion
            ? serverVersion.split(" ")[0] +
              " " +
              (serverVersion.split(" ")[1] || "")
            : "Connected"}
        </span>
        <span className="text-border-hover">|</span>
        <span>UTF-8</span>
        <span className="text-border-hover">|</span>
        <span>LF</span>
        <span className="text-border-hover">|</span>
        <span>4 Spaces</span>
        <span className="text-border-hover">|</span>
        <span className="text-accent">Tupled IPC</span>
      </div>
    </footer>
  )
}
