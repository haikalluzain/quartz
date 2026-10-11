import React, { useState, useEffect, useMemo } from "react"
import { Clock, ShieldAlert } from "lucide-react"
import { Modal } from "../ui/Modal"
import { Button } from "../ui/Button"
import { buildExpireCommand } from "../../utils/redisCommands"

export interface RedisTtlModalProps {
  isOpen: boolean
  onClose: () => void
  keyName: string
  dbName: string
  currentTtl?: number
  onApply: (ttlSeconds: number) => Promise<void>
}

const PRESETS = [
  { label: "1 min", seconds: 60 },
  { label: "5 mins", seconds: 300 },
  { label: "1 hour", seconds: 3600 },
  { label: "1 day", seconds: 86400 },
  { label: "7 days", seconds: 604800 },
  { label: "Persist (No Expiry)", seconds: -1 },
]

export const RedisTtlModal: React.FC<RedisTtlModalProps> = ({
  isOpen,
  onClose,
  keyName,
  dbName,
  currentTtl,
  onApply,
}) => {
  const [ttlInput, setTtlInput] = useState<string>("")
  const [isPersist, setIsPersist] = useState<boolean>(false)
  const [isExecuting, setIsExecuting] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) {
      setError(null)
      setIsExecuting(false)
      if (currentTtl !== undefined && currentTtl > 0) {
        setTtlInput(String(currentTtl))
        setIsPersist(false)
      } else if (currentTtl === -1) {
        setTtlInput("")
        setIsPersist(true)
      } else {
        setTtlInput("3600")
        setIsPersist(false)
      }
    }
  }, [isOpen, currentTtl])

  const parsedSeconds = useMemo(() => {
    if (isPersist) return -1
    const n = parseInt(ttlInput.trim(), 10)
    return isNaN(n) ? 0 : n
  }, [ttlInput, isPersist])

  const previewCmd = useMemo(() => {
    return buildExpireCommand(keyName, parsedSeconds)
  }, [keyName, parsedSeconds])

  const isValid = isPersist || parsedSeconds > 0

  const handleApply = async () => {
    if (!isValid || isExecuting) return
    setIsExecuting(true)
    setError(null)
    try {
      await onApply(parsedSeconds)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
    } finally {
      setIsExecuting(false)
    }
  }

  const handlePresetSelect = (seconds: number) => {
    if (seconds === -1) {
      setIsPersist(true)
      setTtlInput("")
    } else {
      setIsPersist(false)
      setTtlInput(String(seconds))
    }
  }

  if (!isOpen) return null

  const footer = (
    <>
      <Button variant="ghost" size="sm" onClick={onClose} disabled={isExecuting}>
        Cancel
      </Button>
      <Button
        variant="primary"
        size="sm"
        onClick={handleApply}
        disabled={!isValid || isExecuting}
        isLoading={isExecuting}
      >
        {isPersist ? "Remove Expiration (PERSIST)" : "Set TTL"}
      </Button>
    </>
  )

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Set Key Expiration (TTL)"
      description={`Database ${dbName} • Key: ${keyName}`}
      icon={<Clock className="w-4 h-4 text-accent" />}
      maxWidth="max-w-md"
      className="font-ui"
      footer={footer}
    >
      <div className="space-y-4">
        {/* Key Badge */}
        <div className="p-2.5 rounded bg-base border border-border-base flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-medium text-muted uppercase tracking-wider">
              Target Key
            </span>
          </div>
          <span className="font-mono text-xs text-primary truncate max-w-[260px]">
            {keyName}
          </span>
        </div>

        {/* Quick Presets */}
        <div>
          <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
            Quick Presets
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {PRESETS.map((preset) => {
              const selected =
                preset.seconds === -1
                  ? isPersist
                  : !isPersist && parsedSeconds === preset.seconds
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handlePresetSelect(preset.seconds)}
                  className={`px-2.5 py-1.5 rounded text-xs font-mono transition text-center cursor-pointer border ${
                    selected
                      ? "bg-accent/15 border-accent text-accent font-semibold"
                      : "bg-elevated hover:bg-hover border-border-base text-secondary"
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Custom Seconds Input */}
        <div>
          <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
            TTL Duration (seconds)
          </label>
          <div className="relative">
            <input
              type="number"
              min="1"
              step="1"
              value={isPersist ? "" : ttlInput}
              disabled={isPersist}
              placeholder={isPersist ? "Key will persist indefinitely (no TTL)" : "e.g. 3600"}
              onChange={(e) => {
                setIsPersist(false)
                setTtlInput(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isValid) {
                  void handleApply()
                }
              }}
              className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted disabled:opacity-50 disabled:bg-elevated"
            />
          </div>
        </div>

        {/* Command Preview */}
        <div>
          <div className="text-[10px] font-mono text-muted uppercase tracking-wider mb-1">
            Generated Redis Command
          </div>
          <pre className="p-2 rounded bg-[#141413] border border-border-base text-[#FAF9F5] font-mono text-xs whitespace-pre-wrap select-all">
            {previewCmd}
          </pre>
        </div>

        {/* Error message */}
        {error && (
          <div className="p-2.5 rounded bg-status-danger-bg border border-status-danger/30 text-status-danger text-xs font-mono flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  )
}
