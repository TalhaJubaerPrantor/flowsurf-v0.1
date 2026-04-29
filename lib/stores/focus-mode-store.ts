/**
 * Focus Mode Store - Production-Ready Deterministic Version
 * 
 * Manages node expansion states for focus mode with deterministic state transitions:
 * - Full-screen: Single node takes entire viewport
 * - Half-screen: Node takes 50% of viewport (left or right)
 * - Focus mode: Max 2 nodes in half-screen (50/50 split)
 * 
 * Rules:
 * 1. Only max 2 nodes can be in half-screen mode simultaneously
 * 2. Deterministic indexing: left at index 0, right at index 1 (normalized)
 * 3. Full-screen mode is exclusive (no other nodes visible)
 * 4. Auto-promote: clicking half-screen again promotes to full
 * 5. State transitions are atomic and reversible (undo/redo ready)
 */

import { create } from 'zustand'

export type NodeExpansionMode = 'none' | 'half' | 'full'
export type HalfScreenPosition = 'left' | 'right'
export type SplitModeState = 'none' | 'selecting' | 'active' | 'replacing'

interface ExpandedNode {
  nodeId: string
  mode: NodeExpansionMode
  position?: HalfScreenPosition // Only for half-screen mode
}

interface FocusModeState {
  // Global focus mode toggle
  isFocusModeEnabled: boolean
  
  // Currently expanded nodes (normalized: index 0 = left, index 1 = right)
  expandedNodes: ExpandedNode[]
  
  // Split mode state tracking
  splitModeState: SplitModeState
  replaceTarget: HalfScreenPosition | null // Which side to replace ('left' or 'right')
  
  // Actions
  setFocusMode: (enabled: boolean) => void
  expandNodeFull: (nodeId: string) => void
  expandNodeHalf: (nodeId: string) => void
  promoteToFull: (nodeId: string) => void // Explicitly promote half to full
  collapseNode: (nodeId: string) => void
  collapseAll: () => void
  
  // Split mode actions
  swapSplitNodes: () => void
  replaceNode: (oldNodeId: string, newNodeId: string) => void
  minimizeFromSplit: (nodeId: string) => void
  initiateReplace: (side: HalfScreenPosition) => void
  cancelReplace: () => void
  
  // Getters
  getNodeExpansion: (nodeId: string) => ExpandedNode | null
  isNodeExpanded: (nodeId: string) => boolean
  canExpandHalf: () => boolean // Check if we can add another half-screen node
  getAvailableHalfPosition: () => HalfScreenPosition | null
  getSplitNodes: () => ExpandedNode[]
}

// Helper: Normalize left/right positions - left at index 0, right at index 1
// This ensures deterministic indexing and prevents UI confusion
const normalize = (nodes: ExpandedNode[]): ExpandedNode[] => {
  const left = nodes.find(n => n.mode === 'half' && n.position === 'left')
  const right = nodes.find(n => n.mode === 'half' && n.position === 'right')
  const full = nodes.find(n => n.mode === 'full')
  const result: ExpandedNode[] = []
  
  if (left) result.push({ ...left, position: 'left' })
  if (right) result.push({ ...right, position: 'right' })
  if (full) result.push(full)
  
  return result
}

// Derive split mode state from current nodes
const deriveSplitState = (nodes: ExpandedNode[]): SplitModeState => {
  if (nodes.some(n => n.mode === 'full')) return 'none'
  const halves = nodes.filter(n => n.mode === 'half')
  if (halves.length === 2) return 'active'
  if (halves.length === 1) return 'selecting'
  return 'none'
}

export const useFocusModeStore = create<FocusModeState>((set, get) => ({
  isFocusModeEnabled: false,
  expandedNodes: [],
  splitModeState: 'none',
  replaceTarget: null,
  
  setFocusMode: (enabled) => {
    set(() => {
      if (!enabled) {
        return {
          isFocusModeEnabled: false,
          expandedNodes: [],
          splitModeState: 'none',
          replaceTarget: null
        }
      }
      return { isFocusModeEnabled: true }
    })
  },
  
  expandNodeFull: (nodeId) => {
    const newNodes: ExpandedNode[] = [{ nodeId, mode: 'full' }]
    set({
      expandedNodes: newNodes,
      splitModeState: 'none',
      replaceTarget: null
    })
  },
  
  expandNodeHalf: (nodeId) => {
    const state = get()
    
    if (!state.isFocusModeEnabled) {
      console.warn('Enable focus mode first')
      return
    }
    
    // If already present, promote to full on second click (UX enhancement)
    const existing = state.expandedNodes.find(n => n.nodeId === nodeId)
    if (existing) {
      if (existing.mode === 'half') {
        get().promoteToFull(nodeId)
      }
      return
    }
    
    // Remove any full nodes
    const withoutFull = state.expandedNodes.filter(n => n.mode !== 'full')
    const halves = withoutFull.filter(n => n.mode === 'half')
    
    if (halves.length >= 2) {
      console.warn('Max halves reached')
      return
    }
    
    // First half goes to right, second goes to left
    const position: HalfScreenPosition = halves.length === 0 ? 'right' : 'left'
    const newExpanded = normalize([
      ...withoutFull,
      { nodeId, mode: 'half', position }
    ])
    
    set({
      expandedNodes: newExpanded,
      splitModeState: deriveSplitState(newExpanded),
      replaceTarget: null
    })
  },
  
  promoteToFull: (nodeId) => {
    const newNodes: ExpandedNode[] = [{ nodeId, mode: 'full' }]
    set({
      expandedNodes: newNodes,
      splitModeState: 'none',
      replaceTarget: null
    })
  },
  
  collapseNode: (nodeId) => {
    const state = get()
    const filtered = state.expandedNodes.filter(n => n.nodeId !== nodeId)
    const normalized = normalize(filtered)
    
    set({
      expandedNodes: normalized,
      splitModeState: deriveSplitState(normalized),
      replaceTarget: deriveSplitState(normalized) === 'none' ? null : state.replaceTarget
    })
  },
  
  collapseAll: () => {
    set({ 
      expandedNodes: [],
      splitModeState: 'none',
      replaceTarget: null
    })
  },
  
  swapSplitNodes: () => {
    const state = get()
    const halves = state.expandedNodes.filter(n => n.mode === 'half')
    if (halves.length !== 2) return
    
    const swapped = state.expandedNodes.map(n => {
      if (n.mode !== 'half') return n
      return { ...n, position: (n.position === 'left' ? 'right' : 'left') as HalfScreenPosition }
    })
    
    set({ expandedNodes: normalize(swapped) })
  },
  
  replaceNode: (oldNodeId: string, newNodeId: string) => {
    const state = get()
    const old = state.expandedNodes.find(n => n.nodeId === oldNodeId && n.mode === 'half')
    
    if (!old) {
      console.warn('Old node not in half mode')
      return
    }
    
    const replaced = state.expandedNodes.map(n => 
      n.nodeId === oldNodeId ? { ...n, nodeId: newNodeId } : n
    )
    const normalized = normalize(replaced)
    
    set({
      expandedNodes: normalized,
      splitModeState: deriveSplitState(normalized),
      replaceTarget: null
    })
  },
  
  minimizeFromSplit: (nodeId: string) => {
    const state = get()
    const halves = state.expandedNodes.filter(n => n.mode === 'half')
    
    if (!halves.some(h => h.nodeId === nodeId)) {
      console.warn('Not in split')
      return
    }
    
    const remaining = state.expandedNodes.filter(n => n.nodeId !== nodeId)
    const normalized = normalize(remaining)
    
    set({
      expandedNodes: normalized,
      splitModeState: deriveSplitState(normalized),
      replaceTarget: null
    })
  },
  
  initiateReplace: (side: HalfScreenPosition) => {
    set({
      splitModeState: 'replacing',
      replaceTarget: side
    })
  },
  
  cancelReplace: () => {
    set({
      splitModeState: 'active',
      replaceTarget: null
    })
  },
  
  getNodeExpansion: (nodeId) => {
    const s = get()
    return s.expandedNodes.find(n => n.nodeId === nodeId) || null
  },
  
  isNodeExpanded: (nodeId) => {
    const s = get()
    return s.expandedNodes.some(n => n.nodeId === nodeId)
  },
  
  canExpandHalf: () => {
    const s = get()
    const halfScreenNodes = s.expandedNodes.filter(n => n.mode === 'half')
    return halfScreenNodes.length < 2
  },
  
  getAvailableHalfPosition: () => {
    const s = get()
    const halfScreenNodes = s.expandedNodes.filter(n => n.mode === 'half')
    
    if (halfScreenNodes.length === 0) {
      return 'right'
    } else if (halfScreenNodes.length === 1) {
      const existingPosition = halfScreenNodes[0].position
      return existingPosition === 'right' ? 'left' : 'right'
    } else {
      return null
    }
  },
  
  getSplitNodes: () => {
    const s = get()
    if (s.expandedNodes.some(n => n.mode === 'full')) return []
    return s.expandedNodes.filter(n => n.mode === 'half')
  }
}))
