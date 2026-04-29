/**
 * Simple Context Manager - Direct context sharing for prompt nodes
 * 
 * This is a simplified version that directly integrates with the existing
 * context aggregator without the complex enhanced system.
 */

import { Node, Edge } from 'reactflow'
import { aggregateContext, formatContextsForPrompt } from './context-aggregator'
import type { RankedNodeContext } from './context-aggregator'

type FlowNode = Node<Record<string, unknown>>
type FlowEdge = Edge<Record<string, unknown>>

/**
 * Simple context manager for immediate context sharing
 */
export class SimpleContextManager {
  private static instance: SimpleContextManager
  private contextCache: Map<string, RankedNodeContext[]> = new Map()

  static getInstance(): SimpleContextManager {
    if (!SimpleContextManager.instance) {
      SimpleContextManager.instance = new SimpleContextManager()
    }
    return SimpleContextManager.instance
  }

  /**
   * Get context for a specific node
   */
  public getContextForNode(nodeId: string, nodes: FlowNode[], edges: FlowEdge[]): RankedNodeContext[] {
    try {
      console.log('🔍 Getting context for node:', nodeId)
      console.log('📊 Available nodes:', nodes.length)
      console.log('🔗 Available edges:', edges.length)
      
      // Log connected edges for debugging
      const connectedEdges = edges.filter(edge => edge.target === nodeId)
      console.log('🔗 Connected edges to', nodeId, ':', connectedEdges.map(e => `${e.source} -> ${e.target}`))
      
      const contexts = aggregateContext(nodes, edges, nodeId)
      this.contextCache.set(nodeId, contexts)
      
      console.log('✅ Retrieved', contexts.length, 'contexts for node:', nodeId)
      contexts.forEach((ctx, idx) => {
        console.log(`  ${idx + 1}. ${ctx.nodeType} (${ctx.nodeId}): ${ctx.content.substring(0, 100)}...`)
      })
      
      return contexts
    } catch (error) {
      console.error('❌ Error getting context for node:', nodeId, error)
      return []
    }
  }

  /**
   * Get formatted context string for a node
   */
  public getFormattedContext(nodeId: string, nodes: FlowNode[], edges: FlowEdge[], maxLength: number = 10000): string {
    const contexts = this.getContextForNode(nodeId, nodes, edges)
    if (contexts.length === 0) return ''
    
    return formatContextsForPrompt(contexts, maxLength)
  }

  /**
   * Clear cache
   */
  public clearCache() {
    this.contextCache.clear()
  }
}

// Global instance
export const simpleContextManager = SimpleContextManager.getInstance()
