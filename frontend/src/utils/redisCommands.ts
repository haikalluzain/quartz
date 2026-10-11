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
