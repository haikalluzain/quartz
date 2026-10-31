import React, { useState, useEffect, useMemo, useRef } from "react"
import { Plus, ShieldAlert, Clock, Code2 } from "lucide-react"
import { Modal } from "../ui/Modal"
import { Button } from "../ui/Button"
import {
  type RedisKeyType,
  type NewKeyParams,
  buildNewKeyCommand,
  validateNewKeyParams,
} from "../../utils/redisCommands"

export interface RedisAddKeyModalProps {
  isOpen: boolean
  onClose: () => void
  dbName: string
  existingKeys?: string[]
  onAddKey: (params: NewKeyParams) => Promise<void>
}

const TYPE_OPTIONS: { id: RedisKeyType; label: string; desc: string }[] = [
  { id: "string", label: "String", desc: "Text, JSON, numbers" },
  { id: "hash", label: "Hash", desc: "Field-value pairs" },
  { id: "list", label: "List", desc: "Ordered string items" },
  { id: "set", label: "Set", desc: "Unordered unique members" },
  { id: "zset", label: "ZSet", desc: "Scored ordered members" },
]

const TTL_PRESETS = [
  { label: "No Expiry", seconds: -1 },
  { label: "1 min", seconds: 60 },
  { label: "1 hour", seconds: 3600 },
  { label: "1 day", seconds: 86400 },
]

export const RedisAddKeyModal: React.FC<RedisAddKeyModalProps> = ({
  isOpen,
  onClose,
  dbName,
  existingKeys = [],
  onAddKey,
}) => {
  const [keyName, setKeyName] = useState<string>("")
  const [keyType, setKeyType] = useState<RedisKeyType>("string")
  const [value, setValue] = useState<string>("")
  const [field, setField] = useState<string>("field1")
  const [score, setScore] = useState<string>("0")
  const [ttlInput, setTtlInput] = useState<string>("")
  const [isExecuting, setIsExecuting] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const keyInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isOpen) {
      setKeyName("")
      setKeyType("string")
      setValue("")
      setField("field1")
      setScore("0")
      setTtlInput("")
      setError(null)
      setIsExecuting(false)
      setTimeout(() => {
        keyInputRef.current?.focus()
      }, 50)
    }
  }, [isOpen])

  const parsedTtl = useMemo(() => {
    const trimmed = ttlInput.trim()
    if (!trimmed || trimmed === "-1") return -1
    const n = parseInt(trimmed, 10)
    return isNaN(n) ? -1 : n
  }, [ttlInput])

  const parsedScore = useMemo(() => {
    const n = parseFloat(score.trim())
    return isNaN(n) ? 0 : n
  }, [score])

  const keyParams: NewKeyParams = useMemo(() => {
    return {
      key: keyName.trim(),
      type: keyType,
      value: value,
      field: keyType === "hash" ? field.trim() : undefined,
      score: keyType === "zset" ? parsedScore : undefined,
      ttl: parsedTtl > 0 ? parsedTtl : undefined,
    }
  }, [keyName, keyType, value, field, parsedScore, parsedTtl])

  const validation = useMemo(() => {
    return validateNewKeyParams(keyParams)
  }, [keyParams])

  const previewCmd = useMemo(() => {
    if (!keyParams.key) return ""
    return buildNewKeyCommand(keyParams)
  }, [keyParams])

  const isCollision = useMemo(() => {
    if (!keyName.trim()) return false
    return existingKeys.includes(keyName.trim())
  }, [keyName, existingKeys])

  const handleCreate = async () => {
    if (!validation.isValid || isExecuting) return
    setIsExecuting(true)
    setError(null)
    try {
      await onAddKey(keyParams)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
    } finally {
      setIsExecuting(false)
    }
  }

  if (!isOpen) return null

  const formattedDbTitle = dbName.startsWith("db") ? dbName : `db${dbName}`

  const footer = (
    <>
      <Button variant="ghost" size="sm" onClick={onClose} disabled={isExecuting}>
        Cancel
      </Button>
      <Button
        variant="primary"
        size="sm"
        onClick={handleCreate}
        disabled={!validation.isValid || isExecuting}
        isLoading={isExecuting}
      >
        Create Key
      </Button>
    </>
  )

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="New Redis Key"
      description={`Database ${formattedDbTitle}`}
      icon={<Plus className="w-4 h-4 text-status-success" />}
      maxWidth="max-w-lg"
      className="font-ui"
      footer={footer}
    >
      <div className="space-y-4">
        {/* Error Banner */}
        {error && (
          <div className="p-2.5 rounded bg-status-danger-bg border border-status-danger/30 text-status-danger text-xs flex items-center justify-between">
            <span className="truncate">{error}</span>
          </div>
        )}

        {/* Key Name Input */}
        <div>
          <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
            Key Name *
          </label>
          <div className="relative">
            <input
              ref={keyInputRef}
              type="text"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && validation.isValid) {
                  void handleCreate()
                }
              }}
              placeholder="e.g. user:profile:1001 or cache:stats"
              className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
            />
          </div>

          {/* Key Collision Notice */}
          {isCollision && (
            <div className="mt-1.5 px-2 py-1 bg-[#E6B450]/10 border border-[#E6B450]/20 rounded flex items-center gap-1.5 text-[11px] text-status-warning font-sans">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>
                Key already exists in {formattedDbTitle}. Creating will update or overwrite it.
              </span>
            </div>
          )}
        </div>

        {/* Data Type Selection */}
        <div>
          <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
            Data Type
          </label>
          <div className="grid grid-cols-5 gap-1.5 bg-base p-1 border border-border-base rounded-md">
            {TYPE_OPTIONS.map((type) => {
              const isSelected = keyType === type.id
              return (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => setKeyType(type.id)}
                  className={`px-2 py-1.5 rounded text-xs font-mono transition text-center cursor-pointer ${
                    isSelected
                      ? "bg-accent/20 text-accent font-semibold border border-accent/40 shadow-xs"
                      : "text-secondary hover:text-primary hover:bg-elevated border border-transparent"
                  }`}
                  title={type.desc}
                >
                  {type.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Type-Specific Value Fields */}
        {keyType === "string" && (
          <div>
            <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
              Value (String / JSON)
            </label>
            <textarea
              rows={4}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder='Enter string value or JSON (e.g. {"name": "Alice"})'
              className="w-full px-3 py-2 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted resize-y min-h-[72px]"
            />
          </div>
        )}

        {keyType === "hash" && (
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
                Initial Field *
              </label>
              <input
                type="text"
                value={field}
                onChange={(e) => setField(e.target.value)}
                placeholder="Field name (e.g. username)"
                className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
                Initial Value
              </label>
              <input
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Field value (e.g. alice_wonderland)"
                className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
              />
            </div>
          </div>
        )}

        {keyType === "list" && (
          <div>
            <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
              Initial List Element
            </label>
            <input
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="e.g. first_item"
              className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
            />
          </div>
        )}

        {keyType === "set" && (
          <div>
            <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
              Initial Set Member
            </label>
            <input
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="e.g. member_alpha"
              className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
            />
          </div>
        )}

        {keyType === "zset" && (
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
                Score *
              </label>
              <input
                type="number"
                step="any"
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5">
                Member *
              </label>
              <input
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="e.g. member_1"
                className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
              />
            </div>
          </div>
        )}

        {/* TTL Configuration */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[11px] font-medium text-muted uppercase tracking-wider flex items-center gap-1">
              <Clock className="w-3 h-3 text-muted" />
              <span>TTL / Expiration (Seconds, Optional)</span>
            </label>
            <div className="flex items-center gap-1">
              {TTL_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setTtlInput(preset.seconds === -1 ? "" : String(preset.seconds))
                  }
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono text-muted hover:text-primary hover:bg-elevated transition cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <input
            type="number"
            min={1}
            value={ttlInput}
            onChange={(e) => setTtlInput(e.target.value)}
            placeholder="Persist (no expiry) or enter seconds (e.g. 3600)"
            className="w-full px-3 py-1.5 text-xs font-mono bg-base border border-border-base rounded focus:outline-hidden focus:border-accent text-primary placeholder:text-muted"
          />
        </div>

        {/* Command Preview */}
        {previewCmd && (
          <div>
            <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5 flex items-center gap-1">
              <Code2 className="w-3 h-3 text-accent" />
              <span>CLI Preview</span>
            </label>
            <pre className="p-2.5 rounded bg-base border border-border-base font-mono text-[11px] text-accent/90 whitespace-pre-wrap break-all max-h-24 overflow-y-auto">
              {previewCmd}
            </pre>
          </div>
        )}
      </div>
    </Modal>
  )
}
