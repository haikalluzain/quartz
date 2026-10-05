import React, { useState, useRef, useCallback } from "react"

export interface ResizableSplitterOptions {
  initialSize: number
  minSize: number
  maxSize: number
  direction?: "horizontal" | "vertical"
  storageKey?: string
}

/**
 * Reusable hook managing mouse drag resizing for horizontal or vertical splitters.
 * Handles bounds clamping, window listener attachment, and optional localStorage persistence.
 */
export function useResizableSplitter({
  initialSize,
  minSize,
  maxSize,
  direction = "horizontal",
  storageKey,
}: ResizableSplitterOptions) {
  const [size, setSize] = useState<number>(() => {
    if (storageKey && typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = parseInt(saved, 10)
        if (!isNaN(parsed)) {
          return Math.max(minSize, Math.min(maxSize, parsed))
        }
      }
    }
    return initialSize
  })

  const isDraggingRef = useRef(false)
  const startPosRef = useRef(0)
  const startSizeRef = useRef(size)

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      isDraggingRef.current = true
      startPosRef.current = direction === "horizontal" ? e.clientX : e.clientY
      startSizeRef.current = size

      const handleMouseMove = (moveEvent: MouseEvent) => {
        if (!isDraggingRef.current) return
        const currentPos =
          direction === "horizontal" ? moveEvent.clientX : moveEvent.clientY
        const delta = currentPos - startPosRef.current
        const newSize = Math.max(
          minSize,
          Math.min(maxSize, startSizeRef.current + delta),
        )
        setSize(newSize)
        if (storageKey && typeof localStorage !== "undefined") {
          localStorage.setItem(storageKey, String(newSize))
        }
      }

      const handleMouseUp = () => {
        isDraggingRef.current = false
        window.removeEventListener("mousemove", handleMouseMove)
        window.removeEventListener("mouseup", handleMouseUp)
      }

      window.addEventListener("mousemove", handleMouseMove)
      window.addEventListener("mouseup", handleMouseUp)
    },
    [direction, minSize, maxSize, size, storageKey],
  )

  return {
    size,
    setSize,
    handleMouseDown,
  }
}
