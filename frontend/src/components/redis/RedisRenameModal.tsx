import React, { useState, useEffect, useMemo, useRef } from "react"
import { Pencil, ShieldAlert } from "lucide-react"
import { Modal } from "../ui/Modal"
import { Button } from "../ui/Button"
import { buildRenameCommand } from "../../utils/redisCommands"

export interface RedisRenameModalProps {
  isOpen: boolean
  onClose: () => void
  currentKeyName: string
  dbName: string
  onRename: (newKeyName: string) => Promise<void>
}

export const RedisRenameModal: React.FC<RedisRenameModalProps> = ({
  isOpen,
  onClose,
  currentKeyName,
  dbName,
  onRename,
}) => {
  const [newKeyName, setNewKeyName] = useState<string>("")
  const [isExecuting, setIsExecuting] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isOpen) {
      setNewKeyName(currentKeyName)
      setError(null)
      setIsExecuting(false)
      setTimeout(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      }, 50)
    }
  }, [isOpen, currentKeyName])

  const trimmedNewKey = newKeyName.trim()
  const isChanged = trimmedNewKey !== "" && trimmedNewKey !== currentKeyName
  const isValid = trimmedNewKey.length > 0 && isChanged

  const previewCmd = useMemo(() => {
    return buildRenameCommand(currentKeyName, trimmedNewKey || currentKeyName)
  }, [currentKeyName, trimmedNewKey])

  const handleRename = async () => {
    if (!isValid || isExecuting) return
    setIsExecuting(true)
    setError(null)
    try {
      await onRename(trimmedNewKey)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
    } finally {
      setIsExecuting(false)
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
        onClick={handleRename}
        disabled={!isValid || isExecuting}
        isLoading={isExecuting}
      >
        Rename
      </Button>
    </>
  )

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Rename Redis Key"
      description={`Database ${dbName}`}
      icon={<Pencil className="w-4 h-4 text-accent" />}
      maxWidth="max-w-md"
      className="font-ui"
      footer={footer}
    >
      <div className="space-y-4">
        {/* Current Key Name */}
        <div>
          <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
            Current Key
          </label>
          <div className="p-2.5 rounded bg-base border border-border-base font-mono text-xs text-secondary truncate">
            {currentKeyName}
          </div>
        </div>

        {/* New Key Name */}
        <div>
          <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
            New Key Name
          </label>
          <input
            ref={inputRef}
            type="text"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && isValid) {
                void handleRename()
              }
            }}
            placeholder="Enter new key name"
            className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
          />
          {trimmedNewKey === currentKeyName && (
            <p className="text-[11px] text-muted mt-1">
              New key name must be different from current key name.
            </p>
          )}
        </div>

        {/* Preview Command */}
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
