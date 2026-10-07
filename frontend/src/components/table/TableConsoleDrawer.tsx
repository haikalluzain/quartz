import React from "react"
import { SqlEditor } from "../SqlEditor"
import { renderHighlightedSql } from "../../utils/sqlHighlighter"

export interface TableConsoleDrawerProps {
  isGridMaximized: boolean
  isConsoleOpen: boolean
  consoleHeight: number
  editorQuery: string
  displaySql: string
  engine?: string
  effectiveSchema: Record<string, Record<string, string[]>>
  schema: string
  database: string
  onOpenConsole: () => void
  onEditorQueryChange: (val: string) => void
  onRun: (sqlToRun?: string) => void
  onMouseDownSplitter: (e: React.MouseEvent) => void
}

export const TableConsoleDrawer: React.FC<TableConsoleDrawerProps> = ({
  isGridMaximized,
  isConsoleOpen,
  consoleHeight,
  editorQuery,
  displaySql,
  engine,
  effectiveSchema,
  schema,
  database,
  onOpenConsole,
  onEditorQueryChange,
  onRun,
  onMouseDownSplitter,
}) => {
  if (isGridMaximized) return null

  if (!isConsoleOpen) {
    return (
      <div
        onClick={onOpenConsole}
        className="h-8 border-b border-border-base bg-[#161615] px-3.5 flex items-center justify-between text-xs shrink-0 cursor-pointer hover:bg-[#181817] transition group"
        title="Click to edit query in console"
      >
        <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-elevated text-muted border border-border-base shrink-0 font-medium group-hover:text-accent group-hover:border-[#4FA39C]/30 transition">
            Query
          </span>
          <div className="font-mono text-xs truncate select-text flex items-center gap-0.5">
            {renderHighlightedSql(editorQuery || displaySql)}
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <div
        style={{ height: `${consoleHeight}px` }}
        className="w-full border-b border-border-base bg-base relative shrink-0 overflow-hidden flex flex-col"
      >
        <SqlEditor
          value={editorQuery}
          onChange={onEditorQueryChange}
          onExecute={(sqlToRun?: string) =>
            onRun(sqlToRun || editorQuery)
          }
          engine={engine}
          schema={effectiveSchema}
          activeSchema={schema || "public"}
          activeDatabase={database}
          showRunGutter={false}
          placeholder="Write SQL query here... e.g. SELECT * FROM users LIMIT 10;"
          className="flex-1 w-full h-full"
        />
      </div>

      {/* Draggable Splitter Handle to Resize/Extend Console */}
      <div
        onMouseDown={onMouseDownSplitter}
        className="h-1.5 bg-elevated hover:bg-accent transition-colors cursor-row-resize flex items-center justify-center group shrink-0 border-b border-border-base"
        title="Drag to resize SQL editor console"
      >
        <div className="w-8 h-[2px] rounded bg-[#383631] group-hover:bg-base transition" />
      </div>
    </>
  )
}
