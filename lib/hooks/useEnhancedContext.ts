/**
 * React hooks for enhanced context sharing
 */

import { useState, useEffect, useCallback } from 'react'
import { Node, Edge } from 'reactflow'
import type { RankedNodeContext } from '../utils/context-aggregator'
import { globalContextManager } from '../utils/enhanced-context-manager'

/**
 * Hook for getting context for a specific node
 */
export function useNodeContext(nodeId: string, nodeType: string) {
  const [contexts, setContexts] = useState<RankedNodeContext[]>([])
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    // Check if this node type can receive context
    if (!globalContextManager.canReceiveContext(nodeType)) {
      return
    }

    // Subscribe to context updates
    const unsubscribe = globalContextManager.onContextUpdate((updatedNodeId, updatedContexts) => {
      if (updatedNodeId === nodeId) {
        setContexts(updatedContexts)
        setIsLoading(false)
      }
    })

    // Get initial context
    const initialContexts = globalContextManager.getNodeContext(nodeId)
    setContexts(initialContexts)

    return unsubscribe
  }, [nodeId, nodeType])

  const refreshContext = useCallback(() => {
    setIsLoading(true)
    // Context will be updated via the subscription
  }, [])

  return {
    contexts,
    isLoading,
    refreshContext,
    canReceiveContext: globalContextManager.canReceiveContext(nodeType),
    summary: globalContextManager.getContextSummary(nodeId),
    formattedContext: globalContextManager.getFormattedContext(nodeId)
  }
}

/**
 * Hook for managing context updates in the canvas
 */
export function useCanvasContextManager() {
  const [isUpdating, setIsUpdating] = useState(false)

  const updateContexts = useCallback((nodes: Node[], edges: Edge[]) => {
    setIsUpdating(true)
    
    // Update contexts for all nodes
    globalContextManager.updateAllContexts(nodes, edges)
    
    // Reset loading state after a brief delay
    setTimeout(() => setIsUpdating(false), 100)
  }, [])

  const clearCache = useCallback(() => {
    globalContextManager.clearCache()
  }, [])

  return {
    updateContexts,
    clearCache,
    isUpdating,
    registeredNodeTypes: globalContextManager.getRegisteredNodeTypes()
  }
}

/**
 * Hook for getting context with enabled/disabled state
 */
export function useNodeContextWithControls(nodeId: string, nodeType: string) {
  const { contexts, isLoading, canReceiveContext, summary, formattedContext } = useNodeContext(nodeId, nodeType)
  const [enabledContexts, setEnabledContexts] = useState<Set<string>>(new Set())
  const [totalContextLength, setTotalContextLength] = useState(0)

  // Initialize enabled contexts when contexts change
  useEffect(() => {
    if (contexts.length > 0) {
      const enabledIds = new Set(contexts.map(ctx => ctx.nodeId))
      setEnabledContexts(enabledIds)
      
      // Calculate total length of enabled contexts
      const totalLength = contexts.reduce((sum, ctx) => sum + ctx.content.length, 0)
      setTotalContextLength(totalLength)
    }
  }, [contexts])

  const toggleContext = useCallback((contextNodeId: string, enabled: boolean) => {
    const newEnabledContexts = new Set(enabledContexts)
    
    if (enabled) {
      newEnabledContexts.add(contextNodeId)
    } else {
      newEnabledContexts.delete(contextNodeId)
    }
    
    setEnabledContexts(newEnabledContexts)
    
    // Recalculate total length
    const totalLength = contexts
      .filter(ctx => newEnabledContexts.has(ctx.nodeId))
      .reduce((sum, ctx) => sum + ctx.content.length, 0)
    setTotalContextLength(totalLength)
  }, [enabledContexts, contexts])

  const getEnabledContexts = useCallback(() => {
    return contexts.filter(ctx => enabledContexts.has(ctx.nodeId))
  }, [contexts, enabledContexts])

  const getFormattedEnabledContext = useCallback((maxLength: number = 10000) => {
    const enabledContextsList = getEnabledContexts()
    if (enabledContextsList.length === 0) return ''
    
    return globalContextManager.getFormattedContext(nodeId, maxLength)
  }, [getEnabledContexts, nodeId])

  return {
    contexts,
    enabledContexts,
    totalContextLength,
    isLoading,
    canReceiveContext,
    summary,
    formattedContext,
    toggleContext,
    getEnabledContexts,
    getFormattedEnabledContext,
    setEnabledContexts
  }
}
