import { Clipboard } from "@wailsio/runtime"

/**
 * Copies text to system clipboard across Wails desktop WKWebView,
 * modern browser navigator.clipboard, and document.execCommand fallback.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  const content = typeof text === "string" ? text : String(text ?? "")

  // 1. Try native Wails v3 IPC Clipboard (bypasses WKWebView sandbox on macOS/Windows/Linux)
  try {
    if (Clipboard && typeof Clipboard.SetText === "function") {
      await Clipboard.SetText(content)
      return true
    }
  } catch {
    // Proceed to browser fallbacks
  }

  // 2. Try modern Clipboard API
  if (typeof navigator !== "undefined" && navigator?.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content)
      return true
    } catch {
      // Permission denied or insecure context, proceed to execCommand
    }
  }

  // 3. Fallback to synchronous execCommand within user gesture
  if (typeof document !== "undefined") {
    try {
      const textArea = document.createElement("textarea")
      textArea.value = content
      textArea.setAttribute("readonly", "")
      textArea.style.position = "fixed"
      textArea.style.top = "0"
      textArea.style.left = "0"
      textArea.style.width = "2em"
      textArea.style.height = "2em"
      textArea.style.padding = "0"
      textArea.style.border = "none"
      textArea.style.outline = "none"
      textArea.style.boxShadow = "none"
      textArea.style.background = "transparent"
      textArea.style.opacity = "0"
      document.body.appendChild(textArea)
      textArea.focus()
      textArea.select()
      const successful = document.execCommand("copy")
      document.body.removeChild(textArea)
      if (successful) {
        return true
      }
    } catch {
      // execCommand failed
    }
  }

  return false
}
