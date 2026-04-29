/**
 * Context Priority & Weighting System
 * 
 * Intelligently ranks and weights context from connected nodes based on:
 * - Node type relevance
 * - Content recency
 * - Connection distance
 * - Content quality/size
 */

import { Node, Edge } from 'reactflow'
import { NodeContext } from './context-aggregator'

/**
 * Priority levels for different node types
 */
export const NODE_TYPE_PRIORITY = {
  file: 10,        // Highest - documents are primary sources
  upload: 9,       // Uploaded files are important
  chat: 8,         // Recent conversations are relevant
  prompt: 7,       // Previous AI responses
  note: 6,         // User notes
  research: 5,     // Research nodes (future)
  unknown: 3       // Default for unknown types
} as const

/**
 * Maximum context length in characters (approximately 2500 tokens)
 */
export const MAX_CONTEXT_LENGTH = 10000

/**
 * Minimum useful content length
 */
export const MIN_CONTENT_LENGTH = 10

/**
 * Context priority score calculation
 */
export interface ContextScore {
  nodeId: string
  score: number
  breakdown: {
    typePriority: number      // Based on node type
    recency: number           // Based on timestamp
    distance: number          // Based on connection distance
    contentQuality: number    // Based on content size/structure
  }
}

/**
 * Calculate priority score for a context
 */
export function calculateContextScore(
  context: NodeContext,
  targetNodeId: string,
  allNodes: Node[],
  allEdges: Edge[]
): ContextScore {
  const typePriority = getTypePriority(context.nodeType)
  const recency = calculateRecencyScore(context)
  const distance = calculateDistanceScore(context.nodeId, targetNodeId, allEdges)
  const contentQuality = calculateContentQuality(context.content)

  // Weighted score formula
  const score = 
    (typePriority * 0.4) +      // 40% weight on node type
    (recency * 0.2) +           // 20% weight on recency
    (distance * 0.2) +          // 20% weight on distance
    (contentQuality * 0.2)      // 20% weight on content quality

  return {
    nodeId: context.nodeId,
    score,
    breakdown: {
      typePriority,
      recency,
      distance,
      contentQuality
    }
  }
}

/**
 * Get priority score based on node type
 */
function getTypePriority(nodeType: string): number {
  const priority = NODE_TYPE_PRIORITY[nodeType as keyof typeof NODE_TYPE_PRIORITY] 
    || NODE_TYPE_PRIORITY.unknown
  
  // Normalize to 0-1 scale
  return priority / 10
}

/**
 * Calculate recency score (newer content = higher score)
 */
function calculateRecencyScore(context: NodeContext): number {
  if (!context.timestamp) {
    return 0.5 // Default score for unknown timestamp
  }

  const now = Date.now()
  const age = now - context.timestamp
  
  // Decay score over time (max 1 hour = full score, 24 hours = 0)
  const maxAge = 24 * 60 * 60 * 1000 // 24 hours in ms
  const score = Math.max(0, 1 - (age / maxAge))
  
  return score
}

/**
 * Calculate distance score (closer nodes = higher score)
 * Uses BFS to find shortest path
 */
function calculateDistanceScore(
  sourceNodeId: string,
  targetNodeId: string,
  edges: Edge[]
): number {
  const distance = findShortestPath(sourceNodeId, targetNodeId, edges)
  
  if (distance === -1) {
    return 0 // Not connected
  }
  
  if (distance === 1) {
    return 1 // Direct connection
  }
  
  // Decay score with distance (distance 2 = 0.7, distance 3 = 0.5, etc.)
  return Math.max(0, 1 - (distance - 1) * 0.3)
}

/**
 * Find shortest path using BFS
 */
function findShortestPath(
  startNodeId: string,
  endNodeId: string,
  edges: Edge[]
): number {
  if (startNodeId === endNodeId) return 0

  const queue: { nodeId: string; distance: number }[] = [
    { nodeId: startNodeId, distance: 0 }
  ]
  const visited = new Set<string>()

  while (queue.length > 0) {
    const current = queue.shift()!
    
    if (visited.has(current.nodeId)) continue
    visited.add(current.nodeId)

    // Check if we reached the target
    if (current.nodeId === endNodeId) {
      return current.distance
    }

    // Find all neighbors (reverse direction: target -> source)
    const neighbors = edges
      .filter(edge => edge.target === current.nodeId)
      .map(edge => edge.source)

    for (const neighborId of neighbors) {
      if (!visited.has(neighborId)) {
        queue.push({
          nodeId: neighborId,
          distance: current.distance + 1
        })
      }
    }
  }

  return -1 // No path found
}

/**
 * Calculate content quality score
 */
function calculateContentQuality(content: string): number {
  if (content.length < MIN_CONTENT_LENGTH) {
    return 0.1 // Very low quality
  }

  // Factors for quality
  const lengthScore = Math.min(1, content.length / 1000) // Normalize to 1000 chars
  
  // Check for structured content (bullet points, numbers, etc.)
  const hasStructure = /[\n\-\*•\d+\.]/.test(content)
  const structureBonus = hasStructure ? 0.2 : 0
  
  // Check for complete sentences
  const hasCompleteSentences = /[.!?]/.test(content)
  const sentenceBonus = hasCompleteSentences ? 0.1 : 0
  
  return Math.min(1, lengthScore + structureBonus + sentenceBonus)
}

/**
 * Rank contexts by priority
 */
export function rankContexts(
  contexts: NodeContext[],
  targetNodeId: string,
  allNodes: Node[],
  allEdges: Edge[]
): Array<NodeContext & { score: ContextScore }> {
  return contexts
    .map(context => ({
      ...context,
      score: calculateContextScore(context, targetNodeId, allNodes, allEdges)
    }))
    .sort((a, b) => b.score.score - a.score.score) // Sort by score descending
}

/**
 * Select top contexts within token budget
 */
export function selectTopContexts(
  rankedContexts: Array<NodeContext & { score: ContextScore }>,
  maxLength: number = MAX_CONTEXT_LENGTH
): Array<NodeContext & { score: ContextScore }> {
  const selected: Array<NodeContext & { score: ContextScore }> = []
  let currentLength = 0

  for (const context of rankedContexts) {
    const contextLength = context.content.length
    
    if (currentLength + contextLength <= maxLength) {
      selected.push(context)
      currentLength += contextLength
    } else {
      // Try to fit truncated version
      const remainingSpace = maxLength - currentLength
      if (remainingSpace > MIN_CONTENT_LENGTH * 2) {
        const truncated = {
          ...context,
          content: context.content.substring(0, remainingSpace - 50) + '\n... [truncated]'
        }
        selected.push(truncated)
      }
      break // No more space
    }
  }

  return selected
}

/**
 * Detect circular dependencies in the graph
 */
export function detectCircularDependency(
  startNodeId: string,
  edges: Edge[],
  visited = new Set<string>(),
  path = new Set<string>()
): boolean {
  if (path.has(startNodeId)) {
    console.warn('🔄 Circular dependency detected:', Array.from(path), '->', startNodeId)
    return true
  }

  if (visited.has(startNodeId)) {
    return false
  }

  visited.add(startNodeId)
  path.add(startNodeId)

  // Find all outgoing edges
  const outgoingEdges = edges.filter(edge => edge.source === startNodeId)

  for (const edge of outgoingEdges) {
    if (detectCircularDependency(edge.target, edges, visited, new Set(path))) {
      return true
    }
  }

  path.delete(startNodeId)
  return false
}

/**
 * Get context summary with priority info
 */
export function getContextSummaryWithPriority(
  contexts: Array<NodeContext & { score: ContextScore }>
): string {
  if (contexts.length === 0) {
    return 'No context available'
  }

  const summary = contexts
    .slice(0, 3) // Top 3
    .map(ctx => {
      const scorePercent = Math.round(ctx.score.score * 100)
      return `${ctx.nodeType} (${scorePercent}% priority)`
    })
    .join(', ')

  const more = contexts.length > 3 ? ` +${contexts.length - 3} more` : ''
  
  return `Using: ${summary}${more}`
}
