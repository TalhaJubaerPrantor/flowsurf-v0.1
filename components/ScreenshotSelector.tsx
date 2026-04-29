/**
 * ScreenshotSelector - lightweight selection overlay for screenshot capture.
 *
 * WHAT: Renders a full-screen overlay that lets users draw a rectangle.
 * WHY: Provides an intuitive way to choose the area that should become a screenshot node.
 * HOW: Uses pointer events so the experience works with both mouse and touch input.
 */

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'

export interface SelectionArea {
  x: number
  y: number
  width: number
  height: number
}

interface ScreenshotSelectorProps {
  onCapture: (selection: SelectionArea) => Promise<void> | void
  onCancel: () => void
}

const MIN_SELECTION_SIZE = 24

export function ScreenshotSelector({ onCapture, onCancel }: ScreenshotSelectorProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState<SelectionArea | null>(null)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const resetSelection = useCallback(() => {
    setSelection(null)
    setDragStart(null)
    setIsDragging(false)
  }, [])

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!overlayRef.current) return
    event.preventDefault()
    overlayRef.current.focus()
    const rect = overlayRef.current.getBoundingClientRect()
    const startX = event.clientX - rect.left
    const startY = event.clientY - rect.top

    setDragStart({ x: startX, y: startY })
    setSelection({ x: startX, y: startY, width: 0, height: 0 })
    setIsDragging(true)

    try {
      overlayRef.current.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is best effort; ignore unsupported browsers.
    }
  }, [])

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!isDragging || !overlayRef.current || !dragStart) {
        return
      }
      event.preventDefault()

      const rect = overlayRef.current.getBoundingClientRect()
      const currentX = event.clientX - rect.left
      const currentY = event.clientY - rect.top

      const x = Math.min(dragStart.x, currentX)
      const y = Math.min(dragStart.y, currentY)
      const width = Math.abs(currentX - dragStart.x)
      const height = Math.abs(currentY - dragStart.y)

      setSelection({ x, y, width, height })
    },
    [dragStart, isDragging]
  )

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!overlayRef.current) return
      if (overlayRef.current.hasPointerCapture(event.pointerId)) {
        overlayRef.current.releasePointerCapture(event.pointerId)
      }

      setIsDragging(false)
      if (selection && selection.width >= MIN_SELECTION_SIZE && selection.height >= MIN_SELECTION_SIZE) {
        onCapture(selection)
      } else {
        onCancel()
      }
      resetSelection()
    },
    [onCancel, onCapture, resetSelection, selection]
  )

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        resetSelection()
        onCancel()
      }
    },
    [onCancel, resetSelection]
  )

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        resetSelection()
        onCancel()
      }
    }
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [onCancel, resetSelection])

  const hint = useMemo(() => {
    if (!selection) return 'Drag to select the area you want to capture.'
    const width = Math.round(selection.width)
    const height = Math.round(selection.height)
    return `${width}px × ${height}px`
  }, [selection])

  return (
    <div
      ref={overlayRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[2000] cursor-crosshair select-none bg-slate-900/60 text-white"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        onClick={() => {
          resetSelection()
          onCancel()
        }}
        className="absolute right-6 top-6 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/20 text-white shadow-lg transition hover:bg-white/40 focus:outline-none focus:ring-2 focus:ring-white/60"
        aria-label="Cancel screenshot"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="absolute left-1/2 top-10 -translate-x-1/2 rounded-full border border-white/20 bg-black/40 px-3 py-1 text-xs font-medium tracking-wide text-white/90 shadow-lg backdrop-blur">
        {hint}
      </div>

      {selection && selection.width > 0 && selection.height > 0 ? (
        <div
          className="absolute border border-white/80 bg-white/5 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)] transition-transform"
          style={{
            left: selection.x,
            top: selection.y,
            width: selection.width,
            height: selection.height,
          }}
        >
          <div className="absolute inset-0 border border-white/40" />
          <div className="absolute -top-1 -left-1 h-2 w-2 rounded-full border border-white/60 bg-white/90" />
          <div className="absolute -top-1 -right-1 h-2 w-2 rounded-full border border-white/60 bg-white/90" />
          <div className="absolute -bottom-1 -left-1 h-2 w-2 rounded-full border border-white/60 bg-white/90" />
          <div className="absolute -bottom-1 -right-1 h-2 w-2 rounded-full border border-white/60 bg-white/90" />
        </div>
      ) : null}
    </div>
  )
}

export default ScreenshotSelector
