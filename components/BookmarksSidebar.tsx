'use client'

import { useEffect, useMemo, useState, useTransition, useCallback, type DragEvent } from 'react'
import { getBookmarks, deleteBookmark } from '@/lib/actions/bookmarks'
import { useBookmarkStore } from '@/lib/stores/bookmark-store'
import type { CanvasBookmark } from '@/lib/types/database'
import {
  determineBookmarkCategory,
  getBookmarkCategories,
  getBookmarkCategoryLabel,
} from '@/lib/utils/bookmarks'
import { parseBookmarkMetadata } from '@/lib/types/bookmarks'
import type { BookmarkCategory, BookmarkMetadata } from '@/lib/types/bookmarks'
import NodePreview from './NodePreview'

const CATEGORY_BADGE_CLASSES: Record<BookmarkCategory, string> = {
  all: 'bg-gray-100 text-gray-600 border border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700',
  chat: 'bg-sky-100 text-sky-700 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60',
  prompt: 'bg-purple-100 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60',
  research: 'bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
  pdf: 'bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
  image: 'bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  note: 'bg-yellow-100 text-yellow-700 border border-yellow-200 dark:bg-yellow-950/40 dark:text-yellow-300 dark:border-yellow-800/60',
  text: 'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-900/60 dark:text-slate-200 dark:border-slate-700',
}

const CATEGORY_ICONS: Record<BookmarkCategory, string> = {
  all: '✨',
  chat: '💬',
  prompt: '🧠',
  research: '🔍',
  pdf: '📄',
  image: '🖼️',
  note: '📝',
  text: '✏️',
}

const formatTimestamp = (isoString: string) => {
  try {
    return new Date(isoString).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  } catch {
    return isoString
  }
}

const safeString = (value: unknown): string =>
  typeof value === 'string' ? value : ''

const truncateText = (value: string | null | undefined, limit = 160) => {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return ''
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

const derivePreviewText = (
  bookmark: CanvasBookmark,
  metadata: BookmarkMetadata | null
) => {
  if (!metadata) {
    return truncateText(bookmark.content, 160)
  }

  if (metadata.kind === 'text-selection') {
    return truncateText(bookmark.content, 160)
  }

  const snapshot = metadata.nodeSnapshot
  const nodeData =
    (snapshot?.data && typeof snapshot.data === 'object'
      ? snapshot.data
      : {}) as Record<string, unknown>
  const type = (snapshot?.nodeType ?? bookmark.node_type ?? 'node')
    .toString()
    .toLowerCase()

  if (type === 'chat') {
    const messages = Array.isArray(nodeData.messages)
      ? (nodeData.messages as Array<{ content?: unknown }>)
      : []
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const content = safeString(messages[index]?.content)
      if (content) {
        return truncateText(content, 180)
      }
    }
  }

  if (type === 'prompt') {
    const response = safeString(nodeData.response)
    const promptText = safeString(nodeData.promptText)
    const instructions = safeString(nodeData.instructions)
    return truncateText(response || promptText || instructions || bookmark.content, 180)
  }

  if (type === 'note' || type === 'text') {
    const notePlain = safeString(nodeData.notePlainText)
    const content = safeString(nodeData.content)
    return truncateText(notePlain || content || bookmark.content, 180)
  }

  if (type === 'file' || type === 'pdf') {
    const fileName = safeString(nodeData.fileName)
    const summary = safeString(nodeData.processingMessage)
    return truncateText(fileName || summary || bookmark.content, 160)
  }

  if (type === 'screenshot' || type === 'image') {
    const label = safeString(nodeData.label)
    const fileName = safeString(nodeData.fileName)
    return truncateText(label || fileName || 'Screenshot snapshot', 140)
  }

  if (type === 'research') {
    const summary = safeString(nodeData.summary)
    const question = safeString(nodeData.question)
    return truncateText(summary || question || bookmark.content, 180)
  }

  return truncateText(bookmark.content, 160)
}

const getBookmarkKindLabel = (metadata: BookmarkMetadata | null) => {
  if (!metadata) return 'Bookmark'
  return metadata.kind === 'node' ? 'Node snapshot' : 'Text selection'
}

const buildPlaintextForDrag = (
  bookmark: CanvasBookmark,
  metadata: BookmarkMetadata | null
) => {
  if (!metadata || metadata.kind === 'text-selection') {
    return bookmark.content
  }
  const snapshot = metadata.nodeSnapshot
  const nodeData =
    (snapshot?.data && typeof snapshot.data === 'object'
      ? snapshot.data
      : {}) as Record<string, unknown>
  const type = (snapshot?.nodeType ?? bookmark.node_type ?? 'node')
    .toString()
    .toLowerCase()

  if (type === 'chat') {
    const messages = Array.isArray(nodeData.messages)
      ? (nodeData.messages as Array<{ content?: unknown }>)
      : []
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const content = safeString(messages[index]?.content)
      if (content) {
        return content
      }
    }
  }

  if (type === 'prompt') {
    const response = safeString(nodeData.response)
    const promptText = safeString(nodeData.promptText)
    return response || promptText || bookmark.content
  }

  if (type === 'note' || type === 'text') {
    const notePlain = safeString(nodeData.notePlainText)
    return notePlain || bookmark.content
  }

  if (type === 'file' || type === 'pdf') {
    const fileName = safeString(nodeData.fileName)
    return fileName || bookmark.title || bookmark.content
  }

  if (type === 'screenshot' || type === 'image') {
    const label = safeString(nodeData.label)
    const fileName = safeString(nodeData.fileName)
    return label || fileName || bookmark.title || bookmark.content
  }

  return bookmark.content
}

interface BookmarksSidebarProps {
  canvasId: string
}

export default function BookmarksSidebar({ canvasId }: BookmarksSidebarProps) {
  const rawBookmarks = useBookmarkStore((state) => state.bookmarks)
  const bookmarks = useMemo(
    () => (Array.isArray(rawBookmarks) ? rawBookmarks : []),
    [rawBookmarks]
  )
  const isLoading = useBookmarkStore((state) => state.isLoading)
  const error = useBookmarkStore((state) => state.error)
  const sidebarOpen = useBookmarkStore((state) => state.sidebarOpen)
  const activeCanvasId = useBookmarkStore((state) => state.activeCanvasId)
  const setBookmarks = useBookmarkStore((state) => state.setBookmarks)
  const setLoading = useBookmarkStore((state) => state.setLoading)
  const setError = useBookmarkStore((state) => state.setError)
  const setSidebarOpen = useBookmarkStore((state) => state.setSidebarOpen)
  const removeBookmark = useBookmarkStore((state) => state.removeBookmark)
  const activeCategory = useBookmarkStore((state) => state.activeCategory)
  const setActiveCategory = useBookmarkStore((state) => state.setActiveCategory)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const hasBookmarks = bookmarks.length > 0
  const categoryCounts = useMemo(() => {
    const counts: Record<BookmarkCategory, number> = {
      all: bookmarks.length,
      chat: 0,
      prompt: 0,
      research: 0,
      pdf: 0,
      image: 0,
      note: 0,
      text: 0,
    }
    for (const bookmark of bookmarks) {
      const category = determineBookmarkCategory(bookmark)
      counts[category] = (counts[category] ?? 0) + 1
    }
    return counts
  }, [bookmarks])
  const categories = useMemo(() => getBookmarkCategories(), [])
  const filteredBookmarks = useMemo(() => {
    if (activeCategory === 'all') return bookmarks
    return bookmarks.filter(
      (bookmark) => determineBookmarkCategory(bookmark) === activeCategory
    )
  }, [activeCategory, bookmarks])
  const filteredCount = filteredBookmarks.length

  useEffect(() => {
    if (!sidebarOpen) return
    let cancelled = false

    const fetchBookmarks = async () => {
      setLoading(true)
      try {
        const loaded = await getBookmarks({ canvasId })
        if (!cancelled) {
          setBookmarks(loaded, canvasId)
          setError(null)
        }
      } catch (err) {
        console.error('Failed to load bookmarks:', err)
        if (!cancelled) {
          setError('Failed to load bookmarks')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    if (activeCanvasId !== canvasId || !hasBookmarks) {
      void fetchBookmarks()
    }

    return () => {
      cancelled = true
    }
  }, [activeCanvasId, canvasId, hasBookmarks, setBookmarks, setError, setLoading, sidebarOpen])

  const bookmarkCountLabel = useMemo(() => {
    if (!hasBookmarks) return 'No saved bookmarks yet'
    if (filteredCount === 0) {
      const label = getBookmarkCategoryLabel(activeCategory).toLowerCase()
      return `No ${label} bookmarks yet`
    }
    if (filteredCount === 1) return '1 bookmark'
    return `${filteredCount} bookmarks`
  }, [activeCategory, filteredCount, hasBookmarks])

  const handleClose = () => setSidebarOpen(false)

  const handleDragStart = useCallback(
    (event: DragEvent<HTMLElement>, bookmark: typeof bookmarks[0]) => {
      event.dataTransfer.effectAllowed = 'copy'
      const metadata = parseBookmarkMetadata(bookmark)
      const category = determineBookmarkCategory(bookmark)

      try {
        const payload = {
          id: bookmark.id,
          title: bookmark.title,
          content: bookmark.content,
          nodeId: bookmark.node_id,
          nodeType: bookmark.node_type,
          category,
          metadata,
          createdAt: bookmark.created_at,
          updatedAt: bookmark.updated_at,
        }
        event.dataTransfer.setData(
          'application/x-bookmark',
          JSON.stringify(payload)
        )

        const plaintext = buildPlaintextForDrag(bookmark, metadata)
        if (plaintext) {
          event.dataTransfer.setData('text/plain', plaintext)
        }
      } catch (error) {
        console.error('Failed to serialise bookmark drag payload', error)
      }

      // Close the sidebar when drag starts to remove blur overlay
      setSidebarOpen(false)
    },
    [setSidebarOpen]
  )

  const handleDelete = (bookmarkId: string) => {
    setPendingDeleteId(bookmarkId)
    startTransition(async () => {
      try {
        await deleteBookmark(bookmarkId)
        removeBookmark(bookmarkId)
        setError(null)
      } catch (err) {
        console.error('Failed to delete bookmark:', err)
        setError('Failed to delete bookmark')
      } finally {
        setPendingDeleteId((current) => (current === bookmarkId ? null : current))
      }
    })
  }

  return (
    <>
      {/* Overlay */}
      <div
        className={`fixed inset-0 z-2200 bg-black/30 transition-opacity duration-300 ${
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={handleClose}
      />
      <aside
        className={`
          fixed top-0 right-0 z-2300 h-full w-[360px] max-w-full
          bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700
          shadow-2xl transition-transform duration-300 ease-out
          flex flex-col
          ${sidebarOpen ? 'translate-x-0' : 'translate-x-full'}
        `}
      >
        <header className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Bookmarks</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">{bookmarkCountLabel}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="w-8 h-8 rounded-full border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label="Close bookmarks sidebar"
          >
            ×
          </button>
        </header>
        <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-700">
          <div className="flex gap-2 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {categories.map((category) => {
              const isActive = category === activeCategory
              const count = categoryCounts[category] ?? 0
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setActiveCategory(category)}
                  className={`
                    flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors
                    ${isActive
                      ? 'bg-purple-600 text-white shadow-md hover:bg-purple-500'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'}
                    ${count === 0 && category !== 'all' ? 'opacity-60' : ''}
                  `}
                >
                  <span>{CATEGORY_ICONS[category]}</span>
                  {getBookmarkCategoryLabel(category)}
                  <span className="ml-1 text-[10px] font-normal opacity-80">{count}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isLoading && (
            <div className="flex items-center justify-center py-16 text-sm text-gray-500 dark:text-gray-400">
              Loading bookmarks…
            </div>
          )}
          {!isLoading && error && (
            <div className="rounded-lg border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-xs">
              {error}
            </div>
          )}
          {!isLoading && !error && !hasBookmarks && (
            <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-6 py-8 text-center text-xs text-gray-500 dark:text-gray-400">
              Save text selections or entire nodes as bookmarks.
              Drag any bookmark into the canvas to recreate it with its saved state.
            </div>
          )}
          {!isLoading && !error && hasBookmarks && filteredBookmarks.length === 0 && (
            <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-6 py-8 text-center text-xs text-gray-500 dark:text-gray-400 space-y-2">
              <p>No bookmarks in the {getBookmarkCategoryLabel(activeCategory).toLowerCase()} category yet.</p>
              <p>Try switching filters or add a new bookmark from the canvas.</p>
            </div>
          )}
          {!isLoading && !error && filteredBookmarks.length > 0 && (
            <div className="space-y-4 pb-6">
              {filteredBookmarks.map((bookmark) => {
                const metadata = parseBookmarkMetadata(bookmark)
                const category = determineBookmarkCategory(bookmark)
                const categoryLabel = getBookmarkCategoryLabel(category)
                const previewText = derivePreviewText(bookmark, metadata)
                const kindLabel = getBookmarkKindLabel(metadata)
                const createdAtLabel = formatTimestamp(bookmark.created_at)
                const isDeletingBookmark = pendingDeleteId === bookmark.id

                return (
                  <article
                    key={bookmark.id}
                    draggable
                    onDragStart={(event) => handleDragStart(event, bookmark)}
                    className="group/card relative overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm hover:shadow-lg transition-transform"
                  >
                    <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-purple-400/70 via-purple-500/60 to-purple-300/50 dark:from-purple-600/60 dark:via-purple-500/50 dark:to-purple-400/40" />
                    <div className="flex items-start justify-between gap-3 px-4 pt-4">
                      <div className="flex flex-col gap-2">
                        <span
                          className={`inline-flex items-center gap-2 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider rounded-full ${CATEGORY_BADGE_CLASSES[category]}`}
                        >
                          <span>{CATEGORY_ICONS[category]}</span>
                          {categoryLabel}
                        </span>
                        <div className="flex flex-col gap-1">
                          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                            {bookmark.title ?? 'Bookmark'}
                          </h3>
                          <span className="text-[11px] text-gray-400 dark:text-gray-500">
                            {kindLabel}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          handleDelete(bookmark.id)
                        }}
                        disabled={isDeletingBookmark}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-400 hover:text-red-500 hover:border-red-300 dark:hover:text-red-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        aria-label="Delete bookmark"
                        title="Delete bookmark"
                      >
                        {isDeletingBookmark ? (
                          <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v2a6 6 0 100 12v2a8 8 0 01-8-8z"></path>
                          </svg>
                        ) : (
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        )}
                      </button>
                    </div>
                    {/* Node Preview */}
                    {metadata && metadata.kind === 'node' ? (
                      <div className="bg-gray-50 dark:bg-gray-800/50 border-y border-gray-100 dark:border-gray-700/50">
                        <div className="w-full h-64 flex items-center justify-center overflow-hidden relative">
                          <div className="absolute inset-0 flex items-center justify-center">
                            <NodePreview metadata={metadata} scale={1} baseWidth={320} baseHeight={256} />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="px-4 py-3 text-xs text-gray-600 dark:text-gray-300 leading-5">
                        {previewText ? (
                          <p className="max-h-24 overflow-hidden whitespace-pre-wrap">
                            {previewText}
                          </p>
                        ) : (
                          <p className="italic text-gray-400 dark:text-gray-500">
                            Drag to canvas to restore this bookmark.
                          </p>
                        )}
                      </div>
                    )}
                    <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 dark:border-gray-800 text-[11px] text-gray-400 dark:text-gray-500 bg-gray-50/80 dark:bg-gray-900/40">
                      <span>{createdAtLabel}</span>
                      <span className="flex items-center gap-1 text-purple-500 dark:text-purple-300">
                        <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor">
                          <path d="M9 3a1 1 0 012 0v6h6a1 1 0 010 2h-6v6a1 1 0 01-2 0v-6H3a1 1 0 010-2h6V3z" />
                        </svg>
                        Drag to canvas
                      </span>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
