/**
 * Event Bus
 * 
 * Lightweight pub/sub system for component communication.
 * Avoids prop-drilling and simplifies inter-component wiring.
 * 
 * Features:
 * - Type-safe event names
 * - Multiple handlers per event
 * - Easy cleanup with unsubscribe function
 * - Debug mode for tracking events
 */

import { useEffect } from 'react'

type Handler<T = unknown> = (payload?: T) => void

interface EventBusConfig {
  debug?: boolean
  maxHandlers?: number // Prevent memory leaks
}

class EventBus {
  private handlers: Map<string, Set<Handler<any>>> = new Map()
  private config: EventBusConfig
  private eventCounts: Map<string, number> = new Map() // For debugging

  constructor(config: EventBusConfig = {}) {
    this.config = {
      debug: false,
      maxHandlers: 50,
      ...config
    }
  }

  /**
   * Subscribe to an event
   * Returns an unsubscribe function
   * 
   * Usage:
   * ```tsx
   * useEffect(() => {
   *   const off = eventBus.on('node-expanded', (nodeId) => {
   *     console.log('Node expanded:', nodeId)
   *   })
   *   return off
   * }, [])
   * ```
   */
  on<T = unknown>(event: string, fn: Handler<T>): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set())
    }

    const handlers = this.handlers.get(event)!

    // Check for memory leaks
    if (handlers.size >= this.config.maxHandlers!) {
      console.warn(
        `[EventBus] Warning: Event "${event}" has ${handlers.size} handlers. Possible memory leak?`
      )
    }

    handlers.add(fn)

    this.log(`Subscribed to "${event}" (${handlers.size} total handlers)`)

    // Return unsubscribe function
    return () => {
      const handlers = this.handlers.get(event)
      if (handlers) {
        handlers.delete(fn)
        this.log(`Unsubscribed from "${event}" (${handlers.size} remaining)`)

        // Cleanup empty sets
        if (handlers.size === 0) {
          this.handlers.delete(event)
        }
      }
    }
  }

  /**
   * Subscribe to an event once (auto-unsubscribe after first emission)
   */
  once<T = unknown>(event: string, fn: Handler<T>): () => void {
    const wrappedHandler = (payload?: T) => {
      fn(payload)
      off()
    }

    const off = this.on(event, wrappedHandler)
    return off
  }

  /**
   * Emit an event to all subscribers
   * 
   * Usage:
   * ```tsx
   * eventBus.emit('node-expanded', nodeId)
   * ```
   */
  emit<T = unknown>(event: string, payload?: T): void {
    const handlers = this.handlers.get(event)

    if (!handlers || handlers.size === 0) {
      this.log(`No handlers for "${event}"`)
      return
    }

    this.log(`Emitting "${event}" to ${handlers.size} handlers`, payload)

    // Track event count
    this.eventCounts.set(event, (this.eventCounts.get(event) || 0) + 1)

    // Call all handlers
    handlers.forEach(fn => {
      try {
        fn(payload)
      } catch (error) {
        console.error(`[EventBus] Error in handler for "${event}":`, error)
      }
    })
  }

  /**
   * Remove all handlers for a specific event
   */
  off(event: string): void {
    this.handlers.delete(event)
    this.log(`Removed all handlers for "${event}"`)
  }

  /**
   * Remove all handlers for all events
   */
  clear(): void {
    this.handlers.clear()
    this.eventCounts.clear()
    this.log('Cleared all handlers')
  }

  /**
   * Get list of all registered events
   */
  getEvents(): string[] {
    return Array.from(this.handlers.keys())
  }

  /**
   * Get handler count for a specific event
   */
  getHandlerCount(event: string): number {
    return this.handlers.get(event)?.size || 0
  }

  /**
   * Get emission count for a specific event (debug)
   */
  getEmissionCount(event: string): number {
    return this.eventCounts.get(event) || 0
  }

  /**
   * Get debug stats
   */
  getStats() {
    const stats = {
      totalEvents: this.handlers.size,
      totalHandlers: 0,
      events: [] as { name: string; handlers: number; emissions: number }[]
    }

    this.handlers.forEach((handlers, event) => {
      stats.totalHandlers += handlers.size
      stats.events.push({
        name: event,
        handlers: handlers.size,
        emissions: this.getEmissionCount(event)
      })
    })

    return stats
  }

  private log(...args: unknown[]): void {
    if (this.config.debug) {
      console.log('[EventBus]', ...args)
    }
  }
}

// Export singleton instance
export const eventBus = new EventBus({ debug: false })

// Export class for custom instances
export { EventBus }

// Export types
export type { Handler, EventBusConfig }

/**
 * Predefined event names (type-safe)
 * Add your application events here
 */
export const EventNames = {
  // Focus Mode Events
  FOCUS_MODE_ENABLED: 'focus-mode-enabled',
  FOCUS_MODE_DISABLED: 'focus-mode-disabled',
  NODE_EXPANDED: 'node-expanded',
  NODE_COLLAPSED: 'node-collapsed',
  SPLIT_MODE_ACTIVE: 'split-mode-active',
  SPLIT_MODE_SELECTING: 'split-mode-selecting',

  // Canvas Events
  CANVAS_UPDATED: 'canvas-updated',
  NODE_CREATED: 'node-created',
  NODE_DELETED: 'node-deleted',
  NODE_MOVED: 'node-moved',
  EDGE_CREATED: 'edge-created',
  EDGE_DELETED: 'edge-deleted',

  // UI Events
  MODAL_OPENED: 'modal-opened',
  MODAL_CLOSED: 'modal-closed',
  SIDEBAR_TOGGLED: 'sidebar-toggled',
  THEME_CHANGED: 'theme-changed',

  // Data Events
  DATA_LOADED: 'data-loaded',
  DATA_SAVED: 'data-saved',
  SYNC_STARTED: 'sync-started',
  SYNC_COMPLETED: 'sync-completed',
  SYNC_FAILED: 'sync-failed',

  // Component Lifecycle
  COMPONENT_MOUNTED: 'component-mounted',
  COMPONENT_UNMOUNTED: 'component-unmounted',
  COMPONENT_UPDATED: 'component-updated',
} as const

/**
 * React Hook for Event Bus
 * 
 * Usage in components:
 * ```tsx
 * import { useEventBus, EventNames } from './utils/event-bus'
 * 
 * function MyComponent() {
 *   useEventBus(EventNames.NODE_EXPANDED, (nodeId) => {
 *     console.log('Node expanded:', nodeId)
 *   })
 *   
 *   return <div>...</div>
 * }
 * ```
 */
/**
 * React hook for subscribing to event bus events
 * Must be used inside React components only
 * 
 * @example
 * ```tsx
 * function MyComponent() {
 *   useEventBus('node-expanded', (nodeId) => {
 *     console.log('Node expanded:', nodeId)
 *   }, [])
 * }
 * ```
 */
export const useEventBus = <T = unknown>(
  event: string,
  handler: Handler<T>,
  deps: unknown[] = []
): void => {
  // Always call the hook unconditionally
  useEffect(() => {
    if (!event || !handler) return
    const off = eventBus.on(event, handler)
    return off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, handler, ...deps])
}

/**
 * Integration Examples:
 * 
 * 1) Component Lifecycle Tracking:
 * 
 * ```tsx
 * function MyComponent() {
 *   useEffect(() => {
 *     eventBus.emit(EventNames.COMPONENT_MOUNTED, 'MyComponent')
 *     return () => {
 *       eventBus.emit(EventNames.COMPONENT_UNMOUNTED, 'MyComponent')
 *     }
 *   }, [])
 * }
 * ```
 * 
 * 2) Focus Mode Integration:
 * 
 * ```tsx
 * // In focus mode store
 * setFocusMode: (enabled) => {
 *   set({ isFocusModeEnabled: enabled })
 *   eventBus.emit(
 *     enabled ? EventNames.FOCUS_MODE_ENABLED : EventNames.FOCUS_MODE_DISABLED
 *   )
 * }
 * 
 * // In other components
 * useEventBus(EventNames.FOCUS_MODE_ENABLED, () => {
 *   console.log('Focus mode enabled')
 *   // Pause background work
 * })
 * ```
 * 
 * 3) Cross-Component Communication:
 * 
 * ```tsx
 * // Component A
 * function ComponentA() {
 *   const handleClick = () => {
 *     eventBus.emit('update-data', { id: 123, value: 'new' })
 *   }
 *   return <button onClick={handleClick}>Update</button>
 * }
 * 
 * // Component B (in different part of tree)
 * function ComponentB() {
 *   useEventBus('update-data', (data) => {
 *     console.log('Data updated:', data)
 *   })
 *   return <div>...</div>
 * }
 * ```
 */
