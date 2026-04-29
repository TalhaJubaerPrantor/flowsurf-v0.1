/**
 * Inngest client for background job processing
 * 
 * Handles async document processing to avoid timeouts
 * and provide better user experience
 */

import { Inngest } from 'inngest'

// Create Inngest client
export const inngest = new Inngest({
  id: 'flowsurf-rag',
  name: 'Flowsurf RAG System',
  // For local development, configure to use local dev server
  eventKey: process.env.INNGEST_EVENT_KEY || 'local',
  isDev: process.env.NODE_ENV === 'development'
})

// Event types for type safety - GRAPH ONLY
// (Document processing now uses direct API)

// NOTE: Document processing triggers moved to direct API in document-processing.ts

// Graph Context Events
export interface GraphNodeEmbeddingGenerateEvent {
  name: 'graph/node.embedding.generate'
  data: {
    nodeId: string
    userId?: string
    canvasId?: string
    force?: boolean
  }
}

export interface GraphBatchEmbeddingsGenerateEvent {
  name: 'graph/batch.embeddings.generate'
  data: {
    canvasId: string
    userId: string
    force?: boolean
  }
}

export interface GraphCommunitiesUpdateEvent {
  name: 'graph/communities.update'
  data: {
    canvasId: string
    edgeId?: string
    reason?: 'edge_created' | 'edge_deleted' | 'manual'
  }
}

export interface GraphCanvasReindexEvent {
  name: 'graph/canvas.reindex'
  data: {
    canvasId: string
    userId: string
  }
}

// Helper functions for graph events
// NOTE: These functions are non-blocking - they log warnings instead of throwing
// when Inngest is unavailable (e.g., dev server not running)
export async function triggerNodeEmbeddingGeneration(
  nodeId: string,
  userId?: string,
  canvasId?: string,
  force: boolean = false
) {
  try {
    await inngest.send({
      name: 'graph/node.embedding.generate',
      data: { nodeId, userId, canvasId, force }
    })
    console.log(`✅ Triggered embedding generation for node ${nodeId}`)
  } catch (error) {
    // Non-blocking: Just warn, don't throw
    // This prevents cascading errors when Inngest dev server isn't running
    if (error instanceof Error && error.message.includes('fetch failed')) {
      // Suppress noisy ECONNREFUSED errors when dev server not running
      // User knows to run `npm run ingest:dev` if they want Inngest
      return
    }
    console.warn(`⚠️ Inngest unavailable for node ${nodeId} embedding (non-blocking)`)
  }
}

export async function triggerBatchEmbeddingGeneration(
  canvasId: string,
  userId: string,
  force: boolean = false
) {
  try {
    await inngest.send({
      name: 'graph/batch.embeddings.generate',
      data: { canvasId, userId, force }
    })
    console.log(`Triggered batch embedding generation for canvas ${canvasId}`)
  } catch (error) {
    console.error('Failed to trigger batch embedding generation:', error)
    throw error
  }
}

export async function triggerCommunityUpdate(
  canvasId: string,
  edgeId?: string,
  reason: 'edge_created' | 'edge_deleted' | 'manual' = 'manual'
) {
  try {
    await inngest.send({
      name: 'graph/communities.update',
      data: { canvasId, edgeId, reason }
    })
    console.log(`Triggered community update for canvas ${canvasId}`)
  } catch (error) {
    console.error('Failed to trigger community update:', error)
    throw error
  }
}
