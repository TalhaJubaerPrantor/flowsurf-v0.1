/**
 * Canvas State Utilities - Capture and restore zoom/pan state
 * 
 * These utilities help preserve the user's view position when
 * entering and exiting focus mode
 */

import type { ReactFlowInstance } from 'reactflow'

export interface CanvasState {
  zoom: number
  panX: number
  panY: number
}

/**
 * Get the default canvas state
 */
export const DEFAULT_CANVAS_STATE: CanvasState = {
  zoom: 1,
  panX: 0,
  panY: 0,
}

/**
 * Capture the current canvas zoom and pan state
 * 
 * @param instance - React Flow instance
 * @returns Canvas state object with zoom and pan values
 * 
 * @example
 * const instance = useReactFlow()
 * const state = captureCanvasState(instance)
 * // { zoom: 1.5, panX: 100, panY: 200 }
 */
export function captureCanvasState(instance: ReactFlowInstance | null): CanvasState {
  if (!instance) {
    return DEFAULT_CANVAS_STATE
  }

  try {
    // Try to get the current viewport transformation
    const viewport = instance.getViewport?.()
    
    if (viewport) {
      return {
        zoom: viewport.zoom ?? 1,
        panX: viewport.x ?? 0,
        panY: viewport.y ?? 0,
      }
    }

    // Fallback: Check for transform style on canvas
    const canvasElement = document.querySelector('.react-flow__viewport')
    if (canvasElement && canvasElement instanceof SVGElement) {
      const transform = canvasElement.getAttribute('transform')
      if (transform) {
        // Parse SVG transform attribute
        // Format: "translate(x, y) scale(z)"
        const translateMatch = transform.match(/translate\(([^,]+),\s*([^)]+)\)/)
        const scaleMatch = transform.match(/scale\(([^)]+)\)/)
        
        if (translateMatch) {
          return {
            zoom: scaleMatch ? parseFloat(scaleMatch[1]) : 1,
            panX: parseFloat(translateMatch[1]) || 0,
            panY: parseFloat(translateMatch[2]) || 0,
          }
        }
      }
    }

    return DEFAULT_CANVAS_STATE
  } catch (error) {
    console.warn('Error capturing canvas state:', error)
    return DEFAULT_CANVAS_STATE
  }
}

/**
 * Apply a saved canvas state (restore zoom and pan)
 * 
 * @param instance - React Flow instance
 * @param state - Canvas state to apply
 * 
 * @example
 * const instance = useReactFlow()
 * applyCanvasState(instance, { zoom: 1.5, panX: 100, panY: 200 })
 */
export function applyCanvasState(instance: ReactFlowInstance | null, state: CanvasState): void {
  if (!instance) return

  try {
    // Method 1: Use setCenter (recommended)
    if (typeof instance.setCenter === 'function') {
      instance.setCenter(state.panX, state.panY, {
        zoom: state.zoom,
        duration: 300, // Smooth animation
      })
      return
    }

    // Method 2: Use setViewport (fallback)
    if (typeof instance.setViewport === 'function') {
      instance.setViewport(
        {
          x: state.panX,
          y: state.panY,
          zoom: state.zoom,
        },
        { duration: 300 }
      )
      return
    }

    console.warn('React Flow instance has no zoom/pan methods available')
  } catch (error) {
    console.warn('Error applying canvas state:', error)
  }
}

/**
 * Zoom to fit a specific node
 * 
 * @param instance - React Flow instance
 * @param nodeId - ID of the node to zoom to
 * @param padding - Padding around the node (default: 50)
 */
export function zoomToNode(
  instance: ReactFlowInstance | null,
  nodeId: string,
  padding: number = 50
): void {
  if (!instance) return

  try {
    // Get the node bounds
    const node = instance.getNode?.(nodeId)
    if (!node) {
      console.warn(`Node ${nodeId} not found`)
      return
    }

    // Calculate bounds with position and size
    const x = node.position.x
    const y = node.position.y
    const width = node.width ?? 200
    const height = node.height ?? 200

    // Fit to node with padding
    if (typeof instance.fitBounds === 'function') {
      instance.fitBounds(
        {
          x,
          y,
          width,
          height,
        },
        {
          padding: padding / 100,
          duration: 300,
        }
      )
    }
  } catch (error) {
    console.warn('Error zooming to node:', error)
  }
}

/**
 * Reset canvas to default state
 * 
 * @param instance - React Flow instance
 */
export function resetCanvasView(instance: ReactFlowInstance | null): void {
  applyCanvasState(instance, DEFAULT_CANVAS_STATE)
}

/**
 * Get canvas bounds (min/max x,y of all nodes)
 * 
 * @param nodes - Array of nodes
 * @returns Bounds object
 */
export function getCanvasBounds(nodes: Array<any>) {
  if (nodes.length === 0) {
    return {
      minX: 0,
      minY: 0,
      maxX: 100,
      maxY: 100,
    }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  nodes.forEach((node) => {
    const x = node.position?.x ?? 0
    const y = node.position?.y ?? 0
    const width = node.width ?? 200
    const height = node.height ?? 200

    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + width)
    maxY = Math.max(maxY, y + height)
  })

  return { minX, minY, maxX, maxY }
}

/**
 * Fit all nodes in view
 * 
 * @param instance - React Flow instance
 * @param nodes - Array of nodes
 * @param padding - Padding around nodes (default: 50)
 */
export function fitAllNodesToView(
  instance: ReactFlowInstance | null,
  nodes: Array<any>,
  padding: number = 50
): void {
  if (!instance || nodes.length === 0) return

  try {
    const bounds = getCanvasBounds(nodes)

    if (typeof instance.fitBounds === 'function') {
      instance.fitBounds(
        {
          x: bounds.minX,
          y: bounds.minY,
          width: bounds.maxX - bounds.minX,
          height: bounds.maxY - bounds.minY,
        },
        {
          padding: padding / 100,
          duration: 300,
        }
      )
    }
  } catch (error) {
    console.warn('Error fitting all nodes to view:', error)
  }
}

/**
 * Check if canvas is at default zoom level
 * 
 * @param state - Canvas state
 * @returns true if at default zoom
 */
export function isDefaultZoom(state: CanvasState): boolean {
  return (
    state.zoom === DEFAULT_CANVAS_STATE.zoom &&
    state.panX === DEFAULT_CANVAS_STATE.panX &&
    state.panY === DEFAULT_CANVAS_STATE.panY
  )
}

/**
 * Serialize canvas state to JSON string (for storage)
 * 
 * @param state - Canvas state
 * @returns JSON string
 */
export function serializeCanvasState(state: CanvasState): string {
  return JSON.stringify(state)
}

/**
 * Deserialize canvas state from JSON string
 * 
 * @param json - JSON string
 * @returns Canvas state or default if invalid
 */
export function deserializeCanvasState(json: string): CanvasState {
  try {
    const state = JSON.parse(json)
    if (
      typeof state.zoom === 'number' &&
      typeof state.panX === 'number' &&
      typeof state.panY === 'number'
    ) {
      return state
    }
  } catch (error) {
    console.warn('Error deserializing canvas state:', error)
  }
  return DEFAULT_CANVAS_STATE
}
