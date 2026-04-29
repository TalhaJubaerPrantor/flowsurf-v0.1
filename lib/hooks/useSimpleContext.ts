/**
 * Simple context hook for immediate context sharing
 */

import { useState, useEffect, useCallback } from 'react'
import { useReactFlow } from 'reactflow'
import { simpleContextManager } from '../utils/simple-context-manager'
import type { RankedNodeContext } from '../utils/context-aggregator'

/**
 * Hook for getting context for a specific node
 */
export function useSimpleNodeContext(nodeId: string, nodeType: string, selected?: boolean) {
  const [contexts, setContexts] = useState<RankedNodeContext[]>([])
  const [enabledContexts, setEnabledContexts] = useState<Set<string>>(new Set())
  const [totalContextLength, setTotalContextLength] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  
  // Get ReactFlow instance to monitor edge changes
  const reactFlowInstance = useReactFlow()

  const updateContext = useCallback(() => {
    setIsLoading(true)
    
    try {
      if (!reactFlowInstance) {
        console.warn('⚠️ React Flow instance not available')
        setIsLoading(false)
        return
      }

      const nodes = reactFlowInstance.getNodes()
      const edges = reactFlowInstance.getEdges()
      
      console.log(`🔄 Updating context for node ${nodeId}:`, {
        totalNodes: nodes.length,
        totalEdges: edges.length,
        incomingEdges: edges.filter(e => e.target === nodeId).length
      })
      
      const newContexts = simpleContextManager.getContextForNode(nodeId, nodes, edges)
      setContexts(newContexts)
      
      // Initialize enabled contexts
      const enabledIds = new Set(newContexts.map(ctx => ctx.nodeId))
      setEnabledContexts(enabledIds)
      
      // Calculate total length
      const totalLength = newContexts.reduce((sum, ctx) => sum + ctx.content.length, 0)
      setTotalContextLength(totalLength)
      
      console.log('✅ Context updated for', nodeId, ':', newContexts.length, 'sources')
    } catch (error) {
      console.error('❌ Error updating context:', error)
    } finally {
      setIsLoading(false)
    }
  }, [nodeId, reactFlowInstance])

  // Monitor edge count changes to trigger updates
  const edges = reactFlowInstance.getEdges()
  const edgeCount = edges.length
  const incomingEdgeCount = edges.filter(e => e.target === nodeId).length
  
  // Update context when edges change
  useEffect(() => {
    console.log(`📊 Edge state changed for node ${nodeId}. Incoming edges: ${incomingEdgeCount}, Total edges: ${edgeCount}`)
    updateContext()
  }, [edgeCount, incomingEdgeCount, updateContext])
  
  // Update context when node becomes selected
  useEffect(() => {
    if (selected) {
      console.log(`👆 Node ${nodeId} selected, refreshing context`)
      updateContext()
    }
  }, [selected, updateContext, nodeId])

  // Listen for edge changes to refresh context automatically (backup mechanism)
  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleEdgeChange = () => {
      console.log('🔗 Edge change event detected, refreshing context for node:', nodeId)
      updateContext()
    }

    // Listen for custom events that signal edge changes
    window.addEventListener('reactflow-edge-change', handleEdgeChange)
    
    return () => {
      window.removeEventListener('reactflow-edge-change', handleEdgeChange)
    }
  }, [nodeId, updateContext])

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
    
    if (!reactFlowInstance) return ''
    
    const nodes = reactFlowInstance.getNodes()
    const edges = reactFlowInstance.getEdges()
    
    return simpleContextManager.getFormattedContext(nodeId, nodes, edges, maxLength)
  }, [getEnabledContexts, nodeId, reactFlowInstance])

  const summary = contexts.length > 0 
    ? `Connected to: ${contexts.length} source${contexts.length === 1 ? '' : 's'}`
    : 'No connected context'

  // ALL node types can now receive context from connected nodes
  const canReceiveContext = true

  return {
    contexts,
    enabledContexts,
    totalContextLength,
    isLoading,
    canReceiveContext,
    summary,
    formattedContext: getFormattedEnabledContext(),
    toggleContext,
    getEnabledContexts,
    getFormattedEnabledContext,
    refreshContext: updateContext
  }
}
