/**
 * Focus Mode Lifecycle Utilities
 * 
 * Provides hooks and utilities for pausing background components
 * when they're not in focus. This reduces resource usage and improves
 * performance during focus mode.
 * 
 * Key principle: Never let inactive components keep expensive loops,
 * network streams, or other execution running.
 */

import React, { useEffect, useRef, useState } from 'react'
import { useFocusModeStore } from '@/lib/stores/focus-mode-store'

/**
 * Hook to check if a node is currently active/visible in focus mode
 * 
 * Returns true if:
 * - No focus mode is active (all nodes visible)
 * - Node is in full-screen mode
 * - Node is one of the two half-screen nodes
 * 
 * Usage:
 * ```tsx
 * function MyNode({ id }) {
 *   const isActive = useIsNodeActive(id)
 *   
 *   useEffect(() => {
 *     if (!isActive) return
 *     
 *     const interval = setInterval(() => {
 *       // Expensive work only when active
 *     }, 1000)
 *     
 *     return () => clearInterval(interval)
 *   }, [isActive])
 * }
 * ```
 */
export const useIsNodeActive = (nodeId: string): boolean => {
  return useFocusModeStore(state => {
    // If focus mode is disabled, all nodes are active
    if (!state.isFocusModeEnabled) return true

    // If there's a full-screen node, only that node is active
    const fullNode = state.expandedNodes.find(n => n.mode === 'full')
    if (fullNode) {
      return fullNode.nodeId === nodeId
    }

    // If there are half-screen nodes, check if this is one of them
    const halfNodes = state.expandedNodes.filter(n => n.mode === 'half')
    if (halfNodes.length > 0) {
      return halfNodes.some(n => n.nodeId === nodeId)
    }

    // No expanded nodes, all active
    return true
  })
}

/**
 * Hook to pause/resume expensive operations based on node activity
 * 
 * Usage:
 * ```tsx
 * function MyNode({ id }) {
 *   usePauseWhenInactive(id, () => {
 *     // Start expensive work
 *     const interval = setInterval(() => { ... }, 1000)
 *     
 *     // Return cleanup function
 *     return () => clearInterval(interval)
 *   })
 * }
 * ```
 */
export const usePauseWhenInactive = (
  nodeId: string,
  startWork: () => (() => void) | void,
  deps: unknown[] = []
): void => {
  const isActive = useIsNodeActive(nodeId)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (isActive) {
      // Start work and store cleanup function
      const cleanup = startWork()
      if (cleanup) {
        cleanupRef.current = cleanup
      }
    } else {
      // Pause: run cleanup if exists
      if (cleanupRef.current) {
        cleanupRef.current()
        cleanupRef.current = null
      }
    }

    return () => {
      // Cleanup on unmount
      if (cleanupRef.current) {
        cleanupRef.current()
        cleanupRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, ...deps])
}

/**
 * Hook for conditional rendering based on focus mode
 * Completely unmounts component when not active
 * 
 * Usage:
 * ```tsx
 * function MyNode({ id }) {
 *   const shouldRender = useFocusModeRender(id)
 *   
 *   if (!shouldRender) return null
 *   
 *   return <div>Expensive component</div>
 * }
 * ```
 */
export const useFocusModeRender = (nodeId: string): boolean => {
  return useIsNodeActive(nodeId)
}

/**
 * Hook to throttle updates when node is not active
 * 
 * Usage:
 * ```tsx
 * function MyNode({ id }) {
 *   const throttledUpdate = useThrottleWhenInactive(id, 5000)
 *   
 *   useEffect(() => {
 *     const interval = setInterval(() => {
 *       if (throttledUpdate()) {
 *         // Update only when allowed
 *         fetchData()
 *       }
 *     }, 1000)
 *     
 *     return () => clearInterval(interval)
 *   }, [])
 * }
 * ```
 */
export const useThrottleWhenInactive = (
  nodeId: string,
  inactiveIntervalMs: number = 5000
): (() => boolean) => {
  const isActive = useIsNodeActive(nodeId)
  const lastUpdateRef = useRef<number>(0)

  return () => {
    if (isActive) return true // Always allow when active

    const now = Date.now()
    if (now - lastUpdateRef.current >= inactiveIntervalMs) {
      lastUpdateRef.current = now
      return true
    }

    return false
  }
}

/**
 * Hook to track if component is currently visible (mounted + active)
 * Provides lifecycle callbacks
 * 
 * Usage:
 * ```tsx
 * function MyNode({ id }) {
 *   const visibility = useVisibilityTracking(id, {
 *     onVisible: () => console.log('Visible'),
 *     onHidden: () => console.log('Hidden')
 *   })
 *   
 *   return <div>{visibility.isVisible ? 'Active' : 'Paused'}</div>
 * }
 * ```
 */
export const useVisibilityTracking = (
  nodeId: string,
  callbacks?: {
    onVisible?: () => void
    onHidden?: () => void
  }
) => {
  const isActive = useIsNodeActive(nodeId)
  const [isVisible, setIsVisible] = useState(isActive)
  const prevActiveRef = useRef(isActive)

  useEffect(() => {
    if (isActive !== prevActiveRef.current) {
      setIsVisible(isActive)

      if (isActive && callbacks?.onVisible) {
        callbacks.onVisible()
      } else if (!isActive && callbacks?.onHidden) {
        callbacks.onHidden()
      }

      prevActiveRef.current = isActive
    }
  }, [isActive, callbacks])

  return {
    isVisible,
    isActive
  }
}

/**
 * Higher-order component to pause component when inactive
 * 
 * Usage:
 * ```tsx
 * const PausedNode = withFocusModePause(ExpensiveNode)
 * 
 * function MyCanvas() {
 *   return <PausedNode id="node-123" />
 * }
 * ```
 */
export const withFocusModePause = <P extends { id: string }>(
  Component: React.ComponentType<P>
): React.ComponentType<P> => {
  const WrappedComponent = (props: P) => {
    const shouldRender = useFocusModeRender(props.id)

    if (!shouldRender) {
      return null
    }

    return React.createElement(Component, props)
  }

  WrappedComponent.displayName = `withFocusModePause(${Component.displayName || Component.name || 'Component'})`

  return WrappedComponent
}

/**
 * Utility class for managing background work with pause/resume
 * 
 * Usage:
 * ```tsx
 * function MyNode({ id }) {
 *   const workManager = useRef<WorkManager>()
 *   
 *   useEffect(() => {
 *     workManager.current = new WorkManager(() => {
 *       // Do work
 *     }, 1000)
 *     
 *     return () => workManager.current?.stop()
 *   }, [])
 *   
 *   const isActive = useIsNodeActive(id)
 *   
 *   useEffect(() => {
 *     if (isActive) {
 *       workManager.current?.resume()
 *     } else {
 *       workManager.current?.pause()
 *     }
 *   }, [isActive])
 * }
 * ```
 */
export class WorkManager {
  private work: () => void
  private intervalMs: number
  private intervalId: NodeJS.Timeout | null = null
  private isPaused: boolean = false

  constructor(work: () => void, intervalMs: number) {
    this.work = work
    this.intervalMs = intervalMs
  }

  start(): void {
    if (this.intervalId) return

    this.isPaused = false
    this.intervalId = setInterval(() => {
      if (!this.isPaused) {
        try {
          this.work()
        } catch (error) {
          console.error('WorkManager error:', error)
        }
      }
    }, this.intervalMs)
  }

  pause(): void {
    this.isPaused = true
  }

  resume(): void {
    this.isPaused = false
    if (!this.intervalId) {
      this.start()
    }
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }
    this.isPaused = false
  }

  isRunning(): boolean {
    return this.intervalId !== null && !this.isPaused
  }
}

/**
 * Hook for WebSocket connection management with pause
 * 
 * Usage:
 * ```tsx
 * function MyNode({ id }) {
 *   const { send, isConnected } = useWebSocketWithPause(
 *     id,
 *     'ws://localhost:3001',
 *     {
 *       onMessage: (data) => console.log(data),
 *       pauseWhenInactive: true
 *     }
 *   )
 * }
 * ```
 */
export const useWebSocketWithPause = (
  nodeId: string,
  url: string,
  options: {
    onMessage?: (data: unknown) => void
    onOpen?: () => void
    onClose?: () => void
    pauseWhenInactive?: boolean
  } = {}
) => {
  const isActive = useIsNodeActive(nodeId)
  const wsRef = useRef<WebSocket | null>(null)
  const [isConnected, setIsConnected] = useState(false)
  const optionsRef = useRef(options)

  useEffect(() => {
    optionsRef.current = options
  }, [options])

  useEffect(() => {
    const currentOptions = optionsRef.current
    if (!isActive && currentOptions.pauseWhenInactive) {
      // Close connection when inactive
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
        setIsConnected(false)
      }
      return
    }

    // Open connection when active
    const ws = new WebSocket(url)
    wsRef.current = ws

    ws.onopen = () => {
      setIsConnected(true)
      options.onOpen?.()
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        optionsRef.current.onMessage?.(data)
      } catch {
        optionsRef.current.onMessage?.(event.data)
      }
    }

    ws.onclose = () => {
      setIsConnected(false)
      optionsRef.current.onClose?.()
    }

    return () => {
      ws.close()
    }
  }, [isActive, url])

  const send = (data: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(typeof data === 'string' ? data : JSON.stringify(data))
    }
  }

  return {
    send,
    isConnected
  }
}

/**
 * Performance monitoring hook
 * Track how much work is being paused
 * 
 * Usage:
 * ```tsx
 * function MyNode({ id }) {
 *   const stats = useFocusModeStats(id)
 *   console.log('Active time:', stats.activeTimeMs)
 *   console.log('Paused time:', stats.pausedTimeMs)
 * }
 * ```
 */
export const useFocusModeStats = (nodeId: string) => {
  const isActive = useIsNodeActive(nodeId)
  const [stats, setStats] = useState({
    activeTimeMs: 0,
    pausedTimeMs: 0,
    toggleCount: 0
  })
  const startTimeRef = useRef(Date.now())
  const wasActiveRef = useRef(isActive)

  useEffect(() => {
    const now = Date.now()
    const elapsed = now - startTimeRef.current

    setStats(prev => {
      if (wasActiveRef.current) {
        return {
          ...prev,
          activeTimeMs: prev.activeTimeMs + elapsed,
          toggleCount: isActive === wasActiveRef.current ? prev.toggleCount : prev.toggleCount + 1
        }
      } else {
        return {
          ...prev,
          pausedTimeMs: prev.pausedTimeMs + elapsed,
          toggleCount: isActive === wasActiveRef.current ? prev.toggleCount : prev.toggleCount + 1
        }
      }
    })

    startTimeRef.current = now
    wasActiveRef.current = isActive
  }, [isActive])

  return stats
}
