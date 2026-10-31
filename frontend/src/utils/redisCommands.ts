/**
 * Utilities and command builders for Redis key operations.
 */

/**
 * Escapes characters for double-quoted Redis CLI command arguments.
 * Handles backslashes and double quotes.
 */
export function escapeRedisArg(val: string): string {
  return val.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
}

/**
 * Builds an EXPIRE or PERSIST command for a key.
 * TTL of -1 or negative instructs Redis to PERSIST (remove expiry).
 */
export function buildExpireCommand(key: string, seconds: number): string {
  const escapedKey = escapeRedisArg(key)
  if (seconds < 0) {
    return `PERSIST "${escapedKey}"`
  }
  return `EXPIRE "${escapedKey}" ${seconds}`
}

/**
 * Builds a RENAME command to atomically rename a key.
 */
export function buildRenameCommand(oldKey: string, newKey: string): string {
  return `RENAME "${escapeRedisArg(oldKey)}" "${escapeRedisArg(newKey)}"`
}

/**
 * Builds a DEL command to remove a key.
 */
export function buildDeleteKeyCommand(key: string): string {
  return `DEL "${escapeRedisArg(key)}"`
}

/**
 * Builds a SET command to update or create a string key.
 */
export function buildSetStringCommand(key: string, value: string): string {
  return `SET "${escapeRedisArg(key)}" "${escapeRedisArg(value)}"`
}

/**
 * Validates Redis content prior to saving.
 * In JSON mode, ensures valid JSON syntax. In string mode, permits any string.
 */
export function validateRedisContent(
  content: string,
  mode: "json" | "string",
): { isValid: boolean; error: string | null } {
  if (mode === "json") {
    try {
      JSON.parse(content)
      return { isValid: true, error: null }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      return { isValid: false, error: msg }
    }
  }
  return { isValid: true, error: null }
}

/**
 * Resolves safe initial edit content.
 * If rawString is not genuine JSON (object or array), always returns
 * rawString with mode 'string' to prevent saving internal wrapper envelopes.
 */
export function resolveInitialEditContent(
  rawString: string,
  jsonString: string,
  currentMode: "json" | "string",
): { content: string; mode: "json" | "string" } {
  const trimmed = (rawString || "").trim()
  const isGenuineJson =
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))

  if (isGenuineJson) {
    try {
      JSON.parse(trimmed)
      return {
        content: currentMode === "json" ? jsonString : rawString,
        mode: currentMode,
      }
    } catch {
      // Fall through if not valid JSON
    }
  }

  return {
    content: rawString || "",
    mode: "string",
  }
}

/**
 * Calculates clamped coordinates for the "Read-Only" click tooltip inside the editor.
 * Positions above cursor normally, or below when clicked near the top edge.
 */
export function computeReadOnlyTooltipCoordinates(
  clickX: number,
  clickY: number,
  containerRect: { width: number; height: number }
): { x: number; y: number } {
  const x = Math.max(30, Math.min(containerRect.width - 30, clickX))
  const y = clickY < 36 ? clickY + 16 : clickY - 24
  return { x, y }
}

/**
 * Resolves the state for Redis editor header actions (Edit vs Save/Cancel).
 */
export function getRedisEditorActionState(params: {
  isEditing: boolean
  isDirty: boolean
  isSaving: boolean
  keyType: string
}): {
  showEdit: boolean
  showSaveCancel: boolean
  canSave: boolean
} {
  const isString = (params.keyType || "").toUpperCase() === "STRING"
  return {
    showEdit: !params.isEditing && isString,
    showSaveCancel: params.isEditing,
    canSave: params.isEditing && params.isDirty && !params.isSaving,
  }
}

/**
 * Determines whether a keyboard event corresponds to an attempt to type or modify
 * the editor content (character keys, backspace, delete, enter, paste, cut).
 * Filters out navigation keys (arrows, home, end) and safe copy actions (⌘C, ⌘A).
 */
export function isTypingOrMutationKey(event: {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
}): boolean {
  if (["Shift", "Control", "Alt", "Meta", "CapsLock", "Escape", "Tab"].includes(event.key)) {
    return false
  }

  // Navigation keys
  if ([
    "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown",
    "Home", "End", "PageUp", "PageDown",
  ].includes(event.key)) {
    return false
  }

  // Safe non-mutation shortcuts: Copy (⌘C) and Select-All (⌘A)
  if ((event.metaKey || event.ctrlKey) && ["c", "C", "a", "A"].includes(event.key)) {
    return false
  }

  // Cut or Paste shortcuts are mutation attempts
  if ((event.metaKey || event.ctrlKey) && ["v", "V", "x", "X"].includes(event.key)) {
    return true
  }

  // Other meta/ctrl combos (like ⌘P, ⌘S, ⌘R) are application commands
  if (event.metaKey || event.ctrlKey) {
    return false
  }

  // Common mutation keys
  if (["Backspace", "Delete", "Enter"].includes(event.key)) {
    return true
  }

  // Any single printable character (letters, numbers, symbols, whitespace)
  if (event.key.length === 1) {
    return true
  }

  return false
}

export type RedisKeyType = "string" | "hash" | "list" | "set" | "zset"

export interface NewKeyParams {
  key: string
  type: RedisKeyType
  value: string
  field?: string
  score?: number
  ttl?: number
}

/**
 * Builds the atomic Redis command payload for creating a new key of any core data structure,
 * appending EXPIRE command when TTL > 0.
 */
export function buildNewKeyCommand(params: NewKeyParams): string {
  const escapedKey = escapeRedisArg(params.key.trim())
  let cmd = ""

  switch (params.type) {
    case "string":
      cmd = `SET "${escapedKey}" "${escapeRedisArg(params.value ?? "")}"`
      break
    case "hash": {
      const field = escapeRedisArg(params.field?.trim() || "field1")
      cmd = `HSET "${escapedKey}" "${field}" "${escapeRedisArg(params.value ?? "")}"`
      break
    }
    case "list":
      cmd = `RPUSH "${escapedKey}" "${escapeRedisArg(params.value ?? "")}"`
      break
    case "set":
      cmd = `SADD "${escapedKey}" "${escapeRedisArg(params.value ?? "")}"`
      break
    case "zset": {
      const score =
        params.score !== undefined && !isNaN(params.score) ? params.score : 0
      cmd = `ZADD "${escapedKey}" ${score} "${escapeRedisArg(params.value ?? "")}"`
      break
    }
    default:
      cmd = `SET "${escapedKey}" "${escapeRedisArg(params.value ?? "")}"`
      break
  }

  if (params.ttl && params.ttl > 0) {
    cmd += `\nEXPIRE "${escapedKey}" ${params.ttl}`
  }

  return cmd
}

/**
 * Validates new Redis key creation parameters.
 */
export function validateNewKeyParams(params: NewKeyParams): {
  isValid: boolean
  error: string | null
} {
  const key = (params.key || "").trim()
  if (!key) {
    return { isValid: false, error: "Key name cannot be empty" }
  }

  if (params.type === "hash") {
    const field = (params.field || "").trim()
    if (!field) {
      return { isValid: false, error: "Hash field name cannot be empty" }
    }
  }

  if (params.type === "zset") {
    if (params.score === undefined || isNaN(params.score)) {
      return { isValid: false, error: "Sorted set member score must be a valid number" }
    }
  }

  return { isValid: true, error: null }
}

