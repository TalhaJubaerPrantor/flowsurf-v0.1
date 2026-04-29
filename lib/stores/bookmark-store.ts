import { create } from 'zustand'
import type { CanvasBookmark } from '@/lib/types/database'
import type { BookmarkCategory } from '@/lib/types/bookmarks'

interface BookmarkState {
  bookmarks: CanvasBookmark[]
  isLoading: boolean
  error: string | null
  sidebarOpen: boolean
  activeCanvasId: string | null
  activeCategory: BookmarkCategory
  setBookmarks: (bookmarks: CanvasBookmark[], canvasId: string) => void
  addBookmark: (bookmark: CanvasBookmark) => void
  removeBookmark: (bookmarkId: string) => void
  setLoading: (loading: boolean) => void
  setError: (message: string | null) => void
  setSidebarOpen: (open: boolean) => void
  setActiveCategory: (category: BookmarkCategory) => void
  reset: () => void
}

export const useBookmarkStore = create<BookmarkState>((set) => ({
  bookmarks: [],
  isLoading: false,
  error: null,
  sidebarOpen: false,
  activeCanvasId: null,
  activeCategory: 'all',
  setBookmarks: (bookmarks, canvasId) =>
    set({
      bookmarks: bookmarks ?? [],
      activeCanvasId: canvasId,
      isLoading: false,
      error: null,
    }),
  addBookmark: (bookmark) =>
    set((state) => ({
      bookmarks: [bookmark, ...state.bookmarks],
    })),
  removeBookmark: (bookmarkId) =>
    set((state) => ({
      bookmarks: state.bookmarks.filter((bookmark) => bookmark.id !== bookmarkId),
    })),
  setLoading: (loading) => set({ isLoading: loading }),
  setError: (message) => set({ error: message }),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setActiveCategory: (category) => set({ activeCategory: category }),
  reset: () =>
    set({
      bookmarks: [],
      isLoading: false,
      error: null,
      sidebarOpen: false,
      activeCanvasId: null,
      activeCategory: 'all',
    }),
}))
