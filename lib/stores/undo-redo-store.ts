/**
 * Undo/Redo Command Stack Store
 * 
 * Provides atomic, reversible state transitions for all UI actions.
 * Every action is wrapped in a Command with do/undo functions.
 * 
 * Usage pattern:
 * ```ts
 * const cmd = {
 *   id: 'move-node-123',
 *   do: (state) => ({ components: newComponents }),
 *   undo: (state) => ({ components: oldComponents })
 * }
 * useUndoStore.getState().execute(cmd)
 * ```
 */

import { create } from 'zustand'

export type Command<T = any> = {
  id: string
  do: (state: T) => T // Reducer returning new state
  undo: (state: T) => T // Reducer returning previous state
  metadata?: {
    timestamp: number
    userId?: string
    description?: string
  }
}

interface UndoRedoState {
  stack: Command[]
  index: number // Current position in stack (-1 = no commands)
  maxStackSize: number
  
  // Actions
  execute: <T>(cmd: Command<T>, applyFn: (cmd: Command<T>) => void) => void
  undo: <T>(applyFn: (cmd: Command<T>) => void) => void
  redo: <T>(applyFn: (cmd: Command<T>) => void) => void
  clear: () => void
  
  // Getters
  canUndo: () => boolean
  canRedo: () => boolean
  getHistory: () => Command[]
  getCurrentCommand: () => Command | null
}

export const useUndoRedoStore = create<UndoRedoState>((set, get) => ({
  stack: [],
  index: -1,
  maxStackSize: 50, // Limit stack size to prevent memory issues
  
  execute: (cmd, applyFn) => {
    set(state => {
      // Truncate any redo history when executing a new command
      const nextStack = state.stack.slice(0, state.index + 1).concat({
        ...cmd,
        metadata: {
          timestamp: Date.now(),
          ...cmd.metadata
        }
      })
      
      // Enforce max stack size
      const trimmedStack = nextStack.length > state.maxStackSize
        ? nextStack.slice(nextStack.length - state.maxStackSize)
        : nextStack
      
      // Apply the command
      try {
        applyFn(cmd)
      } catch (error) {
        console.error('Command execution failed:', error)
        return state // Don't update stack if execution fails
      }
      
      return {
        stack: trimmedStack,
        index: trimmedStack.length - 1
      }
    })
  },
  
  undo: (applyFn) => {
    const state = get()
    if (state.index < 0) {
      console.warn('Nothing to undo')
      return
    }
    
    const cmd = state.stack[state.index]
    
    try {
      applyFn(cmd)
      set({ index: state.index - 1 })
    } catch (error) {
      console.error('Undo failed:', error)
    }
  },
  
  redo: (applyFn) => {
    const state = get()
    if (state.index + 1 >= state.stack.length) {
      console.warn('Nothing to redo')
      return
    }
    
    const cmd = state.stack[state.index + 1]
    
    try {
      applyFn(cmd)
      set({ index: state.index + 1 })
    } catch (error) {
      console.error('Redo failed:', error)
    }
  },
  
  clear: () => {
    set({ stack: [], index: -1 })
  },
  
  canUndo: () => {
    const state = get()
    return state.index >= 0
  },
  
  canRedo: () => {
    const state = get()
    return state.index + 1 < state.stack.length
  },
  
  getHistory: () => {
    const state = get()
    return state.stack
  },
  
  getCurrentCommand: () => {
    const state = get()
    if (state.index < 0 || state.index >= state.stack.length) return null
    return state.stack[state.index]
  }
}))

/**
 * Integration Example:
 * 
 * In your component or store:
 * 
 * ```tsx
 * import { useUndoRedoStore, Command } from './stores/undo-redo-store'
 * import { useFocusModeStore } from './stores/focus-mode-store'
 * 
 * function MyComponent() {
 *   const execute = useUndoRedoStore(s => s.execute)
 *   const undo = useUndoRedoStore(s => s.undo)
 *   const redo = useUndoRedoStore(s => s.redo)
 *   
 *   const handleExpandNode = (nodeId: string) => {
 *     const previousState = useFocusModeStore.getState().expandedNodes
 *     
 *     const cmd: Command = {
 *       id: `expand-${nodeId}`,
 *       do: () => {
 *         useFocusModeStore.getState().expandNodeHalf(nodeId)
 *       },
 *       undo: () => {
 *         useFocusModeStore.setState({ expandedNodes: previousState })
 *       }
 *     }
 *     
 *     execute(cmd, (c) => c.do())
 *   }
 *   
 *   const handleUndo = () => {
 *     undo((cmd) => cmd.undo())
 *   }
 *   
 *   const handleRedo = () => {
 *     redo((cmd) => cmd.do())
 *   }
 *   
 *   return (
 *     <>
 *       <button onClick={handleUndo}>Undo</button>
 *       <button onClick={handleRedo}>Redo</button>
 *     </>
 *   )
 * }
 * ```
 * 
 * For keyboard shortcuts, add to your root component:
 * 
 * ```tsx
 * useEffect(() => {
 *   const handleKeyboard = (e: KeyboardEvent) => {
 *     if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
 *       e.preventDefault()
 *       if (e.shiftKey) {
 *         useUndoRedoStore.getState().redo((cmd) => cmd.do())
 *       } else {
 *         useUndoRedoStore.getState().undo((cmd) => cmd.undo())
 *       }
 *     }
 *   }
 *   window.addEventListener('keydown', handleKeyboard)
 *   return () => window.removeEventListener('keydown', handleKeyboard)
 * }, [])
 * ```
 */
