import { create } from 'zustand'

export interface CanvasEventRecord {
  id: string
  canvas_id: string
  event_type: string
  event_data: Record<string, unknown>
  user_id: string
  created_at: string
}

export interface CanvasUploadItem {
  id: string
  nodeId: string
  nodeType?: string | null
  label?: string | null
  canvasId: string
  userId: string
  fileName?: string | null
  fileType?: string | null
  fileUrl?: string | null
  previewUrl?: string | null
  processingStatus?: string | null
  processingMessage?: string | null
  updatedAt?: string | null
  width?: number
  height?: number
}

interface CanvasWorkspaceState {
  history: CanvasEventRecord[]
  isHistoryLoading: boolean
  setHistory: (history: CanvasEventRecord[]) => void
  addHistoryEvent: (event: CanvasEventRecord) => void
  setHistoryLoading: (loading: boolean) => void
  uploads: CanvasUploadItem[]
  setUploads: (uploads: CanvasUploadItem[]) => void
  shareCanvasId: string | null
  requestShareModal: (canvasId: string) => void
  clearShareRequest: () => void
  libraryCanvasId: string | null
  requestLibraryModal: (canvasId: string) => void
  clearLibraryRequest: () => void
  reset: () => void
}

function sortHistory(events: CanvasEventRecord[]) {
  return [...events].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )
}

export const useCanvasWorkspaceStore = create<CanvasWorkspaceState>((set) => ({
  history: [],
  isHistoryLoading: false,
  setHistory: (history) => set(() => ({ history: sortHistory(history) })),
  addHistoryEvent: (event) =>
    set((state) => {
      if (state.history.some((existing) => existing.id === event.id)) {
        return { history: sortHistory(state.history) }
      }
      return { history: sortHistory([event, ...state.history]) }
    }),
  setHistoryLoading: (loading) => set({ isHistoryLoading: loading }),
  uploads: [],
  setUploads: (uploads) => set({ uploads }),
  shareCanvasId: null,
  requestShareModal: (canvasId) => set({ shareCanvasId: canvasId }),
  clearShareRequest: () => set({ shareCanvasId: null }),
  libraryCanvasId: null,
  requestLibraryModal: (canvasId) => set({ libraryCanvasId: canvasId }),
  clearLibraryRequest: () => set({ libraryCanvasId: null }),
  reset: () => set({ history: [], uploads: [], isHistoryLoading: false, shareCanvasId: null, libraryCanvasId: null }),
}))
