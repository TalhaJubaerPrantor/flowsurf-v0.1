'use client'

import { useState, useMemo, useEffect, useTransition } from 'react'
import { getBookmarks, deleteBookmark } from '@/lib/actions/bookmarks'
import { useBookmarkStore } from '@/lib/stores/bookmark-store'
import type { CanvasBookmark } from '@/lib/types/database'
import {
  determineBookmarkCategory,
  getBookmarkCategories,
  getBookmarkCategoryLabel,
} from '@/lib/utils/bookmarks'
import { parseBookmarkMetadata } from '@/lib/types/bookmarks'
import type { BookmarkCategory } from '@/lib/types/bookmarks'
import { 
  BarChart3, 
  Send, 
  FileText, 
  Type, 
  Image as ImageIcon,
  X 
} from 'lucide-react'
import NodePreview from './NodePreview'

interface LibraryModalProps {
  isOpen: boolean
  onClose: () => void
  canvasId: string
  onRestoreBookmark?: (bookmark: CanvasBookmark, position: { x: number; y: number }) => void
}

const CATEGORY_CONFIG: Record<BookmarkCategory, { label: string; icon: typeof BarChart3 }> = {
  all: { label: 'All', icon: BarChart3 },
  chat: { label: 'Chat', icon: Send },
  prompt: { label: 'Prompt', icon: FileText },
  research: { label: 'Research', icon: FileText },
  pdf: { label: 'PDF', icon: FileText },
  image: { label: 'Image', icon: ImageIcon },
  note: { label: 'Notes', icon: FileText },
  text: { label: 'Text', icon: Type },
}

export default function LibraryModal({ isOpen, onClose, canvasId, onRestoreBookmark }: LibraryModalProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<BookmarkCategory>('all')
  const [selectedBookmarkIds, setSelectedBookmarkIds] = useState<Set<string>>(new Set())
  const [, startTransition] = useTransition()
  
  const rawBookmarks = useBookmarkStore((state) => state.bookmarks)
  const bookmarks = useMemo(
    () => (Array.isArray(rawBookmarks) ? rawBookmarks : []),
    [rawBookmarks]
  )
  const isLoading = useBookmarkStore((state) => state.isLoading)
  const setBookmarks = useBookmarkStore((state) => state.setBookmarks)
  const setLoading = useBookmarkStore((state) => state.setLoading)
  const setError = useBookmarkStore((state) => state.setError)
  const removeBookmark = useBookmarkStore((state) => state.removeBookmark)

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('')
      setActiveCategory('all')
      setSelectedBookmarkIds(new Set())
    }
  }, [isOpen])

  useEffect(() => {
    if (isOpen) {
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
      void fetchBookmarks()
      return () => {
        cancelled = true
      }
    }
  }, [isOpen, canvasId, setBookmarks, setError, setLoading])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.shiftKey && e.key === 'S') && isOpen) {
        e.preventDefault()
        const searchInput = document.getElementById('library-search')
        searchInput?.focus()
      }
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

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
    bookmarks.forEach((bookmark) => {
      const category = determineBookmarkCategory(bookmark)
      if (category !== 'all') {
        counts[category] = (counts[category] || 0) + 1
      }
    })
    return counts
  }, [bookmarks])

  const filteredBookmarks = useMemo(() => {
    let filtered = bookmarks

    // Filter by category
    if (activeCategory !== 'all') {
      filtered = filtered.filter((bookmark) => determineBookmarkCategory(bookmark) === activeCategory)
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter((bookmark) => {
        const title = bookmark.title || ''
        const content = bookmark.content || ''
        const nodeType = bookmark.node_type || ''
        return (
          title.toLowerCase().includes(query) ||
          content.toLowerCase().includes(query) ||
          nodeType.toLowerCase().includes(query)
        )
      })
    }

    return filtered
  }, [bookmarks, activeCategory, searchQuery])

  const toggleBookmarkSelection = (bookmarkId: string) => {
    setSelectedBookmarkIds((prev) => {
      const next = new Set(prev)
      if (next.has(bookmarkId)) {
        next.delete(bookmarkId)
      } else {
        next.add(bookmarkId)
      }
      return next
    })
  }

  const handleDeleteBookmark = (bookmarkId: string) => {
    startTransition(async () => {
      try {
        await deleteBookmark(bookmarkId)
        removeBookmark(bookmarkId)
        setError(null)
        // Remove from selection if selected
        setSelectedBookmarkIds((prev) => {
          const next = new Set(prev)
          next.delete(bookmarkId)
          return next
        })
      } catch (err) {
        console.error('Failed to delete bookmark:', err)
        setError('Failed to delete bookmark')
      }
    })
  }

  const handleAddToCanvas = () => {
    if (selectedBookmarkIds.size > 0 && onRestoreBookmark) {
      const selectedBookmarks = bookmarks.filter((b) => selectedBookmarkIds.has(b.id))
      // Restore each bookmark to the center of the viewport
      const centerX = window.innerWidth / 2
      const centerY = window.innerHeight / 2
      
      selectedBookmarks.forEach((bookmark, index) => {
        // Stagger positions slightly
        const position = {
          x: centerX + (index % 3) * 100 - 100,
          y: centerY + Math.floor(index / 3) * 100 - 100,
        }
        onRestoreBookmark(bookmark, position)
      })
      
      setSelectedBookmarkIds(new Set())
      onClose()
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/5 backdrop-blur-[2px] p-4">
      <div className="relative w-full max-w-4xl h-[600px] bg-white dark:bg-gray-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
          <div>
            <h1 className="text-xl font-serif text-gray-900 dark:text-gray-100">Library</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Your bookmarked items</p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 transition-colors"
            aria-label="Close library"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Area */}
        <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50">
          <div className="flex items-center gap-3">
            <input
              id="library-search"
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 px-3 py-1.5 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-md text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500 dark:focus:ring-purple-400"
            />
            <span className="text-[10px] text-gray-400 dark:text-gray-500 whitespace-nowrap border border-gray-200 dark:border-gray-700 px-1.5 py-0.5 rounded">Shift+S</span>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Left Sidebar */}
          <div className="w-48 border-r border-gray-200 dark:border-gray-700 flex flex-col bg-gray-50/30 dark:bg-gray-800/30">
            <div className="p-3">
              <h2 className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-2 px-2">
                CATEGORIES
              </h2>
              <div className="space-y-0.5">
                {getBookmarkCategories().map((category) => {
                  const Icon = CATEGORY_CONFIG[category]?.icon || BarChart3
                  const count = categoryCounts[category]
                  const isActive = activeCategory === category

                  return (
                    <button
                      key={category}
                      onClick={() => setActiveCategory(category)}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-xs transition-colors ${
                        isActive
                          ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 font-medium'
                          : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 opacity-70" />
                      <span className="flex-1 text-left truncate">{getBookmarkCategoryLabel(category)}</span>
                      <span className="text-[10px] opacity-50">{count}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1 overflow-y-auto p-4 bg-gray-50/50 dark:bg-gray-900/50">
            {isLoading ? (
              <div className="flex items-center justify-center h-full text-gray-500 dark:text-gray-400">
                <div className="flex flex-col items-center gap-2">
                  <div className="w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs">Loading...</p>
                </div>
              </div>
            ) : filteredBookmarks.length === 0 ? (
              <div className="flex items-center justify-center h-full text-gray-400 dark:text-gray-500">
                <p className="text-sm italic">No bookmarks found</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredBookmarks.map((bookmark) => {
                  const category = determineBookmarkCategory(bookmark)
                  const Icon = CATEGORY_CONFIG[category]?.icon || FileText
                  const label = bookmark.title || 'Untitled'
                  const nodeType = bookmark.node_type || 'bookmark'
                  const isSelected = selectedBookmarkIds.has(bookmark.id)
                  const metadata = parseBookmarkMetadata(bookmark)

                  return (
                    <div
                      key={bookmark.id}
                      onClick={() => toggleBookmarkSelection(bookmark.id)}
                      className={`group relative bg-white dark:bg-gray-800 rounded-lg border shadow-sm overflow-hidden cursor-pointer transition-all hover:shadow-md ${
                        isSelected
                          ? 'border-purple-500 dark:border-purple-400 ring-1 ring-purple-500 dark:ring-purple-400'
                          : 'border-gray-200 dark:border-gray-700 hover:border-purple-300 dark:hover:border-purple-700'
                      }`}
                    >
                      {/* Node Preview */}
                      <div className="w-full h-32 bg-gray-100 dark:bg-gray-900/50 flex items-center justify-center overflow-hidden relative border-b border-gray-100 dark:border-gray-800">
                        <div className="absolute inset-0 flex items-center justify-center p-2 opacity-80 group-hover:opacity-100 transition-opacity">
                          <NodePreview metadata={metadata} scale={0.2} />
                        </div>
                      </div>
                      
                      {/* Bookmark Info */}
                      <div className="p-2.5">
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Icon className="w-3 h-3 text-purple-500 dark:text-purple-400 flex-shrink-0" />
                            <h3 className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate" title={label}>
                              {label}
                            </h3>
                          </div>
                        </div>
                        
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                            {nodeType}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteBookmark(bookmark.id)
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 -mr-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20 text-gray-400 hover:text-red-500 transition-all"
                            title="Delete"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      
                      {isSelected && (
                        <div className="absolute top-2 right-2 w-4 h-4 bg-purple-500 dark:bg-purple-400 rounded-full flex items-center justify-center z-10 shadow-sm">
                          <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                          </svg>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50">
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {selectedBookmarkIds.size} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleAddToCanvas}
              disabled={selectedBookmarkIds.size === 0}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                selectedBookmarkIds.size > 0
                  ? 'bg-purple-600 dark:bg-purple-500 text-white hover:bg-purple-700 dark:hover:bg-purple-600 shadow-sm'
                  : 'bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed'
              }`}
            >
              Add to Canvas
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
