'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import { MessageSquare } from 'lucide-react'
import { createBookmark } from '@/lib/actions/bookmarks'
import { useBookmarkStore } from '@/lib/stores/bookmark-store'
import type { TextSelectionMetadata } from '@/lib/types/bookmarks'

interface BookmarkSelectionMenuProps {
  canvasId: string
}

interface SelectionPosition {
  top: number
  left: number
  width: number
  height: number
}

interface SelectionInfo {
  text: string
  html: string | null
  nodeId: string
  nodeType: string
  nodeLabel: string | null
  canvasId?: string
  position: SelectionPosition
}

const MINIMUM_SELECTION_LENGTH = 2

const deriveTitle = (text: string, nodeLabel?: string | null) => {
  const trimmed = text.trim()
  if (!trimmed) return nodeLabel ?? 'Bookmark'
  const firstLine = trimmed.split('\n').map((line) => line.trim()).filter(Boolean)[0] ?? trimmed
  const max = 80
  const labelPrefix = nodeLabel ? `${nodeLabel}: ` : ''
  const base = `${labelPrefix}${firstLine}`
  return base.length > max ? `${base.slice(0, max - 1)}…` : base
}

const buildMetadata = (selection: SelectionInfo): TextSelectionMetadata => ({
  kind: 'text-selection',
  html: selection.html,
  nodeLabel: selection.nodeLabel,
  nodeType: selection.nodeType,
  extractedAt: new Date().toISOString(),
})

const isTextInputElement = (element: Element | null) => {
  if (!element) return false
  const tag = element.tagName
  return tag === 'TEXTAREA' || (tag === 'INPUT' && (element as HTMLInputElement).type === 'text')
}

export default function BookmarkSelectionMenu({ canvasId }: BookmarkSelectionMenuProps) {
  const [selectionInfo, setSelectionInfo] = useState<SelectionInfo | null>(null)
  const selectionRef = useRef<SelectionInfo | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [, startTransition] = useTransition()
  const addBookmark = useBookmarkStore((state) => state.addBookmark)
  const setSidebarOpen = useBookmarkStore((state) => state.setSidebarOpen)
  const [isSaving, setIsSaving] = useState(false)

  const clearSelection = useCallback((collapseSelection = false) => {
    setSelectionInfo(null)
    if (collapseSelection) {
      const selection = window.getSelection()
      selection?.removeAllRanges()
    }
  }, [])

  const evaluateSelection = useCallback((): SelectionInfo | null => {
    const browserSelection = window.getSelection()
    if (!browserSelection || browserSelection.isCollapsed) {
      return null
    }

    const rawText = browserSelection.toString()
    if (!rawText || rawText.trim().length < MINIMUM_SELECTION_LENGTH) {
      return null
    }

    if (isTextInputElement(document.activeElement)) {
      return null
    }

    if (browserSelection.rangeCount === 0) {
      return null
    }

    const range = browserSelection.getRangeAt(0)
    if (!range) return null

    const rect = range.getBoundingClientRect()
    if ((rect.width === 0 && rect.height === 0) || Number.isNaN(rect.top)) {
      return null
    }

    const anchorNode = range.commonAncestorContainer
    const anchorElement =
      anchorNode instanceof Element ? anchorNode : anchorNode.parentElement
    if (!anchorElement) {
      return null
    }

    const nodeElement = anchorElement.closest<HTMLElement>('[data-bookmark-selectable="true"]')
    if (!nodeElement) {
      return null
    }

    const nodeCanvasId = nodeElement.getAttribute('data-canvas-id') ?? undefined
    if (nodeCanvasId && nodeCanvasId !== canvasId) {
      return null
    }

    const nodeId = nodeElement.getAttribute('data-node-id')
    const nodeType = nodeElement.getAttribute('data-node-type') ?? 'unknown'
    const nodeLabel = nodeElement.getAttribute('data-node-label')

    if (!nodeId) {
      return null
    }

    const container = document.createElement('div')
    container.appendChild(range.cloneContents())
    const html = container.innerHTML || null

    return {
      text: rawText.trim(),
      html,
      nodeId,
      nodeType,
      nodeLabel,
      canvasId: nodeCanvasId,
      position: {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      },
    }
  }, [canvasId])

  useEffect(() => {
    selectionRef.current = selectionInfo
  }, [selectionInfo])

  useEffect(() => {
    let rafId: number | null = null

    const updateSelection = () => {
      if (rafId) {
        cancelAnimationFrame(rafId)
      }
      rafId = requestAnimationFrame(() => {
        const info = evaluateSelection()
        if (info) {
          console.log('🔖 BookmarkSelectionMenu: Selection detected', info);
        }
        setSelectionInfo(info)
      })
    }

    const handleMouseDown = (event: MouseEvent) => {
      const current = selectionRef.current
      if (!current) return
      const target = event.target as Node | null
      if (!target) return
      if (menuRef.current && menuRef.current.contains(target)) {
        return
      }
      const withinSelectable = (target as HTMLElement | null)?.closest('[data-bookmark-selectable="true"]')
      if (!withinSelectable) {
        clearSelection(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clearSelection(true)
      }
    }

    const handleScroll = () => {
      clearSelection(false)
    }

    document.addEventListener('selectionchange', updateSelection)
    document.addEventListener('mouseup', updateSelection)
    document.addEventListener('keyup', updateSelection)
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('scroll', handleScroll, true)

    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId)
      }
      document.removeEventListener('selectionchange', updateSelection)
      document.removeEventListener('mouseup', updateSelection)
      document.removeEventListener('keyup', updateSelection)
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('scroll', handleScroll, true)
    }
  }, [clearSelection, evaluateSelection])

  const handleBookmark = useCallback(() => {
    if (!selectionInfo) return

    setIsSaving(true)
    startTransition(() => {
      void (async () => {
        try {
          const created = await createBookmark({
            canvas_id: canvasId,
            node_id: selectionInfo.nodeId,
            node_type: selectionInfo.nodeType,
            content: selectionInfo.text,
            title: deriveTitle(selectionInfo.text, selectionInfo.nodeLabel),
            metadata: buildMetadata(selectionInfo),
          })
          addBookmark(created)
          alert('Bookmark saved!')
          setSidebarOpen(true)
          clearSelection(true)
        } catch (error) {
          console.error('Failed to create bookmark:', error)
          alert('Failed to create bookmark. Please try again.')
        } finally {
          setIsSaving(false)
        }
      })()
    })
  }, [addBookmark, canvasId, clearSelection, selectionInfo, setSidebarOpen, startTransition])

  const bookmarkDisabled = useMemo(() => {
    return !selectionInfo || isSaving
  }, [isSaving, selectionInfo])

  if (typeof document === 'undefined' || !selectionInfo) {
    return null
  }

  const position = selectionInfo.position
  const top = position.top - 12
  const left = position.left + position.width / 2

  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-[9999]"
      style={{
        top,
        left,
        transform: 'translate(-50%, -100%)',
      }}
    >
      <div className="rounded-full bg-black/90 text-white shadow-2xl border border-white/20 px-3 py-1 flex items-center gap-1">

        <button
          type="button"
          onClick={handleBookmark}
          disabled={bookmarkDisabled}
          className={`px-3 py-1 text-xs font-semibold rounded-full transition-colors ${bookmarkDisabled
            ? 'bg-white/20 text-white/60 cursor-not-allowed'
            : 'bg-purple-500 hover:bg-purple-400 text-white'
            }`}
        >
          {isSaving ? 'Saving…' : 'Bookmark'}
        </button>

        {['file', 'chat', 'prompt', 'note'].includes(selectionInfo.nodeType) && (
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('createChatFromSelection', {
                detail: {
                  nodeId: selectionInfo.nodeId,
                  text: selectionInfo.text
                }
              }))
              clearSelection(true)
            }}
            className="ml-1 p-1.5 bg-blue-500 hover:bg-blue-400 text-white rounded-full transition-colors"
            title="Create chat with selection"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>,
    document.body
  )
}
