/**
 * Advanced Focus Mode Store - Production-Level Implementation
 * 
 * Implements the complete Focus Mode specification:
 * - Full-screen focus (single node fills viewport)
 * - Half-screen split (node on 50% width, canvas visible on other side)
 * - Snap-back canvas state (zoom/pan restoration)
 * - Focus history stack for proper navigation
 * - Breadcrumb navigation and escape sequences
 * 
 * State Machine:
 * NORMAL → ENLARGED → FOCUS_HALF → FOCUS_FULL
 * ESC reverses transitions step-by-step
 */

import { create } from 'zustand'

export type FocusMode = 'normal' | 'enlarged' | 'focus_half' | 'focus_full'
export type HalfScreenSide = 'left' | 'right'

interface CanvasState {
  // React Flow zoom/pan state
  zoom: number
  panX: number
  panY: number
}

interface FocusHistoryEntry {
  nodeId: string
  mode: FocusMode
  side?: HalfScreenSide
  timestamp: number
  canvasState: CanvasState
}

interface AdvancedFocusModeState {
  // Current focus mode
  currentMode: FocusMode
  focusedNodeId: string | null
  
  // For half-screen split mode
  halfScreenSide: HalfScreenSide | null
  secondNodeId: string | null // For comparison/split view
  
  // Canvas state management
  savedCanvasState: CanvasState | null
  currentCanvasState: CanvasState
  
  // Focus navigation history
  focusHistory: FocusHistoryEntry[]
  historyIndex: number
  
  // UI state
  showBreadcrumb: boolean
  showDimOverlay: boolean
  isTransitioning: boolean
  
  // ========== ACTIONS ==========
  
  // Mode transitions
  enterFocusFull: (nodeId: string, canvasState: CanvasState) => void
  enterFocusHalf: (nodeId: string, side: HalfScreenSide, canvasState: CanvasState) => void
  enterEnlarged: (nodeId: string) => void
  exitFocus: () => void
  
  // Canvas state management
  saveCanvasState: (state: CanvasState) => void
  restoreCanvasState: () => CanvasState | null
  setCurrentCanvasState: (state: CanvasState) => void
  
  // Focus history navigation
  pushFocusHistory: (entry: FocusHistoryEntry) => void
  popFocusHistory: () => FocusHistoryEntry | null
  canGoBack: () => boolean
  goBack: () => void
  clearHistory: () => void
  
  // Half-screen specific
  swapSplitSides: () => void
  replaceFocusedNode: (newNodeId: string, keepSide: HalfScreenSide) => void
  minimizeFromSplit: (nodeId: string) => void
  
  // UI state
  setTransitioning: (isTransitioning: boolean) => void
  showBreadcrumbNav: (show: boolean) => void
  setDimOverlay: (show: boolean) => void
  
  // Reset
  reset: () => void
  
  // ========== GETTERS ==========
  isInFocusMode: () => boolean
  getNodeContext: () => { nodeId: string | null; mode: FocusMode }
  getHalfScreenNodes: () => { first: string | null; second: string | null }
  shouldDimNode: (nodeId: string) => boolean
  getFocusTransitionClass: () => string
}

const INITIAL_CANVAS_STATE: CanvasState = {
  zoom: 1,
  panX: 0,
  panY: 0,
}

export const useAdvancedFocusModeStore = create<AdvancedFocusModeState>(
  (set, get) => ({
    // Initial state
    currentMode: 'normal',
    focusedNodeId: null,
    halfScreenSide: null,
    secondNodeId: null,
    savedCanvasState: null,
    currentCanvasState: INITIAL_CANVAS_STATE,
    focusHistory: [],
    historyIndex: -1,
    showBreadcrumb: false,
    showDimOverlay: false,
    isTransitioning: false,

    // ========== TRANSITIONS ==========

    enterFocusFull: (nodeId, canvasState) => {
      const state = get()
      console.log('📘 [Store] enterFocusFull called with nodeId:', nodeId)
      
      // Create history entry
      const entry: FocusHistoryEntry = {
        nodeId,
        mode: 'focus_full',
        timestamp: Date.now(),
        canvasState,
      }

      // Save current canvas state if not already saved
      if (!state.savedCanvasState) {
        set({ savedCanvasState: canvasState })
      }

      // Push to history
      const newHistory = state.focusHistory.slice(0, state.historyIndex + 1)
      newHistory.push(entry)

      console.log('📘 [Store] Setting state for FULL focus mode:', {
        currentMode: 'focus_full',
        focusedNodeId: nodeId,
      })

      set({
        currentMode: 'focus_full',
        focusedNodeId: nodeId,
        halfScreenSide: null,
        secondNodeId: null,
        focusHistory: newHistory,
        historyIndex: newHistory.length - 1,
        showBreadcrumb: true,
        showDimOverlay: true,
        isTransitioning: true,
      })

      // Clear transition flag after animation
      setTimeout(() => set({ isTransitioning: false }), 300)
    },

    enterFocusHalf: (nodeId, side, canvasState) => {
      const state = get()
      console.log('📕 [Store] enterFocusHalf called with nodeId:', nodeId, 'side:', side)

      // Create history entry
      const entry: FocusHistoryEntry = {
        nodeId,
        mode: 'focus_half',
        side,
        timestamp: Date.now(),
        canvasState,
      }

      // Save current canvas state if not already saved
      if (!state.savedCanvasState) {
        set({ savedCanvasState: canvasState })
      }

      // Push to history
      const newHistory = state.focusHistory.slice(0, state.historyIndex + 1)
      newHistory.push(entry)

      console.log('📕 [Store] Setting state for HALF focus mode:', {
        currentMode: 'focus_half',
        focusedNodeId: nodeId,
        halfScreenSide: side,
      })

      set({
        currentMode: 'focus_half',
        focusedNodeId: nodeId,
        halfScreenSide: side,
        secondNodeId: null, // Will be set by separate action
        focusHistory: newHistory,
        historyIndex: newHistory.length - 1,
        showBreadcrumb: true,
        showDimOverlay: false, // Half-screen shows canvas
        isTransitioning: true,
      })

      setTimeout(() => set({ isTransitioning: false }), 300)
    },

    enterEnlarged: (nodeId) => {
      set({
        currentMode: 'enlarged',
        focusedNodeId: nodeId,
        showDimOverlay: false,
      })
    },

    exitFocus: () => {
      const state = get()
      const savedState = state.savedCanvasState

      set({
        currentMode: 'normal',
        focusedNodeId: null,
        halfScreenSide: null,
        secondNodeId: null,
        showBreadcrumb: false,
        showDimOverlay: false,
        isTransitioning: true,
        savedCanvasState: null, // Clear saved state after exit
      })

      // Restore canvas state if available
      if (savedState) {
        set({ currentCanvasState: savedState })
      }

      setTimeout(() => set({ isTransitioning: false }), 300)
    },

    // ========== CANVAS STATE MANAGEMENT ==========

    saveCanvasState: (state) => {
      set({ savedCanvasState: state })
    },

    restoreCanvasState: () => {
      const state = get()
      return state.savedCanvasState
    },

    setCurrentCanvasState: (state) => {
      set({ currentCanvasState: state })
    },

    // ========== HISTORY MANAGEMENT ==========

    pushFocusHistory: (entry) => {
      const state = get()
      const newHistory = state.focusHistory.slice(0, state.historyIndex + 1)
      newHistory.push(entry)

      set({
        focusHistory: newHistory,
        historyIndex: newHistory.length - 1,
      })
    },

    popFocusHistory: () => {
      const state = get()
      if (state.historyIndex <= 0) return null

      const entry = state.focusHistory[state.historyIndex - 1]
      set({ historyIndex: state.historyIndex - 1 })
      return entry
    },

    canGoBack: () => {
      const state = get()
      return state.historyIndex > 0
    },

    goBack: () => {
      const state = get()
      if (!state.canGoBack()) return

      const prevEntry = state.focusHistory[state.historyIndex - 1]
      if (!prevEntry) return

      // Restore to previous state
      set({
        currentMode: prevEntry.mode,
        focusedNodeId: prevEntry.nodeId,
        halfScreenSide: prevEntry.side || null,
        historyIndex: state.historyIndex - 1,
        isTransitioning: true,
      })

      if (prevEntry.mode === 'normal') {
        set({
          showBreadcrumb: false,
          showDimOverlay: false,
        })
        // Restore canvas state
        set({ currentCanvasState: prevEntry.canvasState })
      }

      setTimeout(() => set({ isTransitioning: false }), 300)
    },

    clearHistory: () => {
      set({
        focusHistory: [],
        historyIndex: -1,
      })
    },

    // ========== HALF-SCREEN ACTIONS ==========

    swapSplitSides: () => {
      const state = get()
      if (state.currentMode !== 'focus_half') return

      const newSide: HalfScreenSide =
        state.halfScreenSide === 'left' ? 'right' : 'left'

      set({
        halfScreenSide: newSide,
        isTransitioning: true,
      })

      setTimeout(() => set({ isTransitioning: false }), 200)
    },

    replaceFocusedNode: (newNodeId, _keepSide?) => {
      const state = get()
      if (state.currentMode !== 'focus_half') return

      set({
        focusedNodeId: newNodeId,
        isTransitioning: true,
      })

      setTimeout(() => set({ isTransitioning: false }), 200)
    },

    minimizeFromSplit: (nodeId) => {
      const state = get()
      if (state.currentMode !== 'focus_half') return
      if (state.focusedNodeId !== nodeId) return

      // Exit focus and return to normal view
      get().exitFocus()
    },

    // ========== UI STATE ==========

    setTransitioning: (isTransitioning) => {
      set({ isTransitioning })
    },

    showBreadcrumbNav: (show) => {
      set({ showBreadcrumb: show })
    },

    setDimOverlay: (show) => {
      set({ showDimOverlay: show })
    },

    reset: () => {
      set({
        currentMode: 'normal',
        focusedNodeId: null,
        halfScreenSide: null,
        secondNodeId: null,
        savedCanvasState: null,
        currentCanvasState: INITIAL_CANVAS_STATE,
        focusHistory: [],
        historyIndex: -1,
        showBreadcrumb: false,
        showDimOverlay: false,
        isTransitioning: false,
      })
    },

    // ========== GETTERS ==========

    isInFocusMode: () => {
      const state = get()
      return (
        state.currentMode === 'focus_full' ||
        state.currentMode === 'focus_half' ||
        state.currentMode === 'enlarged'
      )
    },

    getNodeContext: () => {
      const state = get()
      return {
        nodeId: state.focusedNodeId,
        mode: state.currentMode,
      }
    },

    getHalfScreenNodes: () => {
      const state = get()
      if (state.currentMode !== 'focus_half') {
        return { first: null, second: null }
      }

      return {
        first: state.focusedNodeId,
        second: state.secondNodeId,
      }
    },

    shouldDimNode: (nodeId) => {
      const state = get()
      if (state.currentMode === 'focus_full' && state.focusedNodeId !== nodeId) {
        return true
      }
      if (
        state.currentMode === 'focus_half' &&
        state.focusedNodeId !== nodeId &&
        state.secondNodeId !== nodeId
      ) {
        return true
      }
      return false
    },

    getFocusTransitionClass: () => {
      const state = get()
      if (!state.isTransitioning) return ''
      return 'transition-all duration-300 ease-out'
    },
  })
)
