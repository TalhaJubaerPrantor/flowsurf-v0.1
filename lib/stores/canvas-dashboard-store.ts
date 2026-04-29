'use client'

import type { Canvas } from '@/lib/types/database'
import { createBoundStore } from './create-store'

type CreateStatus = 'idle' | 'creating'

interface CanvasDashboardState {
  canvases: Canvas[]
  isLoading: boolean
  searchQuery: string
  createStatus: CreateStatus
  authError: string | null
  lastFetched: number | null
  setLoading: (isLoading: boolean) => void
  setCanvases: (canvases: Canvas[]) => void
  addCanvas: (canvas: Canvas) => void
  updateCanvas: (canvas: Canvas) => void
  removeCanvas: (canvasId: string) => void
  setSearchQuery: (query: string) => void
  startCreate: () => void
  finishCreate: () => void
  setAuthError: (error: string | null) => void
  reset: () => void
}

const initialState: Omit<
  CanvasDashboardState,
  | 'setLoading'
  | 'setCanvases'
  | 'addCanvas'
  | 'updateCanvas'
  | 'removeCanvas'
  | 'setSearchQuery'
  | 'startCreate'
  | 'finishCreate'
  | 'setAuthError'
  | 'reset'
> = {
  canvases: [],
  isLoading: false,
  searchQuery: '',
  createStatus: 'idle',
  authError: null,
  lastFetched: null,
}

export const useCanvasDashboardStore = createBoundStore<CanvasDashboardState>(
  (set) => ({
    ...initialState,
    setLoading: (isLoading) =>
      set(() => ({
        isLoading,
      })),
    setCanvases: (canvases) =>
      set(() => ({
        canvases,
        lastFetched: Date.now(),
        authError: null,
      })),
    addCanvas: (canvas) =>
      set((state) => ({
        canvases: [canvas, ...state.canvases],
      })),
    updateCanvas: (canvas) =>
      set((state) => ({
        canvases: state.canvases.map((existing) =>
          existing.id === canvas.id ? canvas : existing
        ),
      })),
    removeCanvas: (canvasId) =>
      set((state) => ({
        canvases: state.canvases.filter((canvas) => canvas.id !== canvasId),
      })),
    setSearchQuery: (query) =>
      set(() => ({
        searchQuery: query,
      })),
    startCreate: () =>
      set(() => ({
        createStatus: 'creating',
      })),
    finishCreate: () =>
      set(() => ({
        createStatus: 'idle',
      })),
    setAuthError: (error) =>
      set(() => ({
        authError: error,
      })),
    reset: () =>
      set(() => ({
        ...initialState,
      })),
  })
)

export type { CreateStatus }
