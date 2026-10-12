import React, { useState, useMemo, useEffect } from "react"
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react"
import { Button } from "./ui/Button"
import { buildDropCommand } from "../utils/dropCommands"
import { highlightSql } from "../utils/sqlHighlighter"

export interface ConfirmDropModalProps {
  isOpen: boolean
  onClose: () => void
  engine?: string
  level: "table" | "schema" | "database"
  name: string
  dbName?: string
  schemaName?: string
  keys?: string[]
  isLoadingKeys?: boolean
  onConfirm: (sqlOrScript: string) => Promise<void>
  onOpenInConsole?: (sqlOrScript: string) => void
}

export const ConfirmDropModal: React.FC<ConfirmDropModalProps> = ({
  isOpen,
  onClose,
  engine = "postgres",
  level,
  name,
  dbName,
  schemaName,
  keys = [],
  isLoadingKeys = false,
  onConfirm,
  onOpenInConsole,
}) => {
  const rawEngine = (engine || "").toLowerCase()
  const isRedis = rawEngine.includes("redis")
  const isPostgres = !isRedis && !rawEngine.includes("mysql") && !rawEngine.includes("mariadb") && !rawEngine.includes("sqlite")

  // Form options matching DataGrip
  const [qualify, setQualify] = useState<"auto" | "always" | "never">("auto")
  const [cascade, setCascade] = useState<boolean>(level === "schema" && isPostgres)
  const [reformat, setReformat] = useState<boolean>(true)
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(true)
  const [isExecuting, setIsExecuting] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) {
      setError(null)
      setIsExecuting(false)
      setCascade(level === "schema" && isPostgres)
      setQualify("auto")
      setReformat(true)
    }
  }, [isOpen, level, isPostgres])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isExecuting) {
        onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, isExecuting, onClose])

  const generatedScript = useMemo(() => {
    if (isLoadingKeys) {
      return "-- Loading keys from database..."
    }
    return buildDropCommand({
      engine,
      level,
      name,
      dbName,
      schemaName,
      keys,
      qualify,
      cascade,
      reformat,
    })
  }, [engine, level, name, dbName, schemaName, keys, qualify, cascade, reformat, isLoadingKeys])

  const highlightedSegments = useMemo(() => {
    if (isRedis) {
      const lines = generatedScript.split("\n")
      return lines.map((line, idx) => {
        if (line.startsWith("--")) {
          return (
            <div key={idx} className="text-[#78756D] italic">
              {line}
            </div>
          )
        }
        if (line.startsWith("DEL ")) {
          const keyPart = line.slice(4)
          return (
            <div key={idx} className="leading-relaxed">
              <span className="text-[#C678DD] font-medium mr-2">DEL</span>
              <span className="text-[#E5C07B]">{keyPart}</span>
            </div>
          )
        }
        return (
          <div key={idx} className="text-[#FAF9F5] leading-relaxed">
            {line}
          </div>
        )
      })
    }

    const segments = highlightSql(generatedScript, rawEngine.includes("mysql"))
    return (
      <div className="leading-relaxed whitespace-pre-wrap select-all">
        {segments.map((seg, i) => (
          <span key={i} className={seg.className}>
            {seg.text}
          </span>
        ))}
      </div>
    )
  }, [generatedScript, isRedis, rawEngine])

  if (!isOpen) return null

  const handleExecute = async () => {
    setIsExecuting(true)
    setError(null)
    try {
      await onConfirm(generatedScript)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
    } finally {
      setIsExecuting(false)
    }
  }

  const handlePopOut = () => {
    if (onOpenInConsole) {
      onOpenInConsole(generatedScript)
      onClose()
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4 select-none wails-no-drag font-ui"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isExecuting) {
          onClose()
        }
      }}
    >
      <div
        className="bg-[#1E1F22] border border-[#2B2D30] rounded-lg shadow-2xl flex flex-col w-full max-w-md max-h-[90vh] overflow-hidden text-primary"
        role="dialog"
        aria-modal="true"
      >
        {/* DataGrip Title Bar with Traffic Lights */}
        <div className="relative flex items-center justify-between px-3.5 py-2.5 bg-[#2B2D30]/60 border-b border-[#2B2D30]">
          {/* macOS Traffic Lights */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isExecuting}
              aria-label="Close"
              className="w-3 h-3 rounded-full bg-[#ED6A5E] hover:opacity-80 transition cursor-pointer"
            />
            <div className="w-3 h-3 rounded-full bg-[#F5BF4F]" />
            <div className="w-3 h-3 rounded-full bg-[#62C554]" />
          </div>

          <span className="absolute inset-x-0 text-center text-xs font-medium text-[#DFE1E5] pointer-events-none">
            Confirm Drop
          </span>

          <div className="w-12" />
        </div>

        {/* Modal Body */}
        <div className="p-4 space-y-3.5 text-xs text-[#BCBEC4]">
          {/* Qualify objects dropdown */}
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs text-[#BCBEC4] select-none">
              Qualify objects with schema names:
            </label>
            <div className="relative">
              <select
                value={qualify}
                onChange={(e) => setQualify(e.target.value as "auto" | "always" | "never")}
                disabled={isExecuting || isRedis}
                className="appearance-none bg-[#2B2D30] border border-[#393B40] text-[#DFE1E5] text-xs rounded px-2.5 py-1 pr-6 focus:outline-hidden focus:border-[#3574F0] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="auto">Auto</option>
                <option value="always">Always</option>
                <option value="never">Never</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#868A91] absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Use DROP CASCADE syntax checkbox */}
          <label className="flex items-center gap-2 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={cascade}
              onChange={(e) => setCascade(e.target.checked)}
              disabled={isExecuting || isRedis}
              className="w-3.5 h-3.5 rounded border-[#393B40] bg-[#2B2D30] text-[#3574F0] focus:ring-0 cursor-pointer disabled:opacity-50"
            />
            <span className={isRedis ? "opacity-50" : ""}>Use DROP CASCADE syntax</span>
          </label>

          {/* Reformat generated code checkbox */}
          <label className="flex items-center gap-2 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={reformat}
              onChange={(e) => setReformat(e.target.checked)}
              disabled={isExecuting}
              className="w-3.5 h-3.5 rounded border-[#393B40] bg-[#2B2D30] text-[#3574F0] focus:ring-0 cursor-pointer"
            />
            <span>Reformat generated code</span>
          </label>

          {/* Collapsible Preview Section */}
          <div className="pt-2">
            <div className="flex items-center justify-between pb-1.5">
              <button
                type="button"
                onClick={() => setIsPreviewOpen(!isPreviewOpen)}
                className="flex items-center gap-1 text-xs text-[#BCBEC4] hover:text-[#DFE1E5] transition cursor-pointer select-none"
              >
                {isPreviewOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#868A91]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[#868A91]" />
                )}
                <span>Preview</span>
              </button>

              {onOpenInConsole && (
                <button
                  type="button"
                  onClick={handlePopOut}
                  title="Open script in query console"
                  className="p-1 text-[#868A91] hover:text-[#DFE1E5] transition rounded hover:bg-[#2B2D30] cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isPreviewOpen && (
              <div className="bg-[#141416] border border-[#2B2D30] rounded p-2.5 font-mono text-[11px] max-h-48 overflow-y-auto overflow-x-auto select-text scrollbar-thin">
                {highlightedSegments}
              </div>
            )}
          </div>

          {/* Error Message */}
          {error && (
            <div className="p-2.5 rounded bg-status-danger-bg border border-status-danger/30 text-status-danger text-xs font-mono">
              {error}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 bg-[#2B2D30]/30 border-t border-[#2B2D30]">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={isExecuting}
            className="text-xs px-3 py-1 bg-[#2B2D30] hover:bg-[#393B40] text-[#DFE1E5] border border-[#393B40]"
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleExecute}
            disabled={isExecuting || isLoadingKeys}
            isLoading={isExecuting}
            className="text-xs px-4 py-1 bg-[#3574F0] hover:bg-[#3068D9] text-white font-medium shadow-xs"
          >
            OK
          </Button>
        </div>
      </div>
    </div>
  )
}
