/**
 * CANVAS EVENTS - Event sourcing for canvas history
 * 
 * Key Responsibilities:
 * - Record individual canvas changes as events
 * - Reconstruct canvas state from events
 * - Provide efficient history tracking (~90% storage savings)
 * 
 * Event Types:
 * - node_added: New node created
 * - node_moved: Node position changed
 * - node_updated: Node data/label changed
 * - node_deleted: Node removed
 * - edge_added: New edge/connection created
 * - edge_deleted: Edge removed
 * - title_changed: Canvas title updated
 * 
 * Dependencies: Supabase
 * Used by: CanvasEditor auto-save
 */

'use server'

import { createClient } from '@/lib/supabase/server'
import type { Node, Edge } from 'reactflow'

/**
 * Record a canvas event
 * 
 * @param canvasId - The canvas ID
 * @param eventType - Type of change
 * @param eventData - Only the specific change data (not full canvas)
 */
export async function recordCanvasEvent(
  canvasId: string,
  eventType: string,
  eventData: Record<string, unknown>
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    throw new Error('User not authenticated')
  }

  try {
    const { data, error } = await supabase
      .from('canvas_events')
      .insert({
        canvas_id: canvasId,
        event_type: eventType,
        event_data: eventData,
        user_id: user.id,
      })
      .select()
      .single()

    if (error) {
      console.error('Error recording canvas event:', error)
      throw new Error('Failed to record canvas event')
    }

    return data
  } catch (error) {
    console.error('Error in recordCanvasEvent:', error)
    throw error
  }
}

/**
 * Record multiple canvas events in a batch (for bulk operations)
 * 
 * @param canvasId - The canvas ID
 * @param events - Array of events to record
 */
export async function recordCanvasEvents(
  canvasId: string,
  events: Array<{ eventType: string; eventData: Record<string, unknown> }>
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    throw new Error('User not authenticated')
  }

  try {
    const eventsToInsert = events.map(event => ({
      canvas_id: canvasId,
      event_type: event.eventType,
      event_data: event.eventData,
      user_id: user.id,
    }))

    const { data, error } = await supabase
      .from('canvas_events')
      .insert(eventsToInsert)
      .select()

    if (error) {
      console.error('Error recording canvas events:', error)
      throw new Error('Failed to record canvas events')
    }

    return data
  } catch (error) {
    console.error('Error in recordCanvasEvents:', error)
    throw error
  }
}

/**
 * Get canvas events for history/replay
 * 
 * @param canvasId - The canvas ID
 * @param limit - Number of events to fetch (default: 100, max for recent history)
 */
export async function getCanvasEvents(canvasId: string, limit: number = 100) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    throw new Error('User not authenticated')
  }

  try {
    const { data, error } = await supabase
      .from('canvas_events')
      .select('*')
      .eq('canvas_id', canvasId)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error) {
      console.error('Error fetching canvas events:', error)
      throw new Error('Failed to fetch canvas events')
    }

    return data || []
  } catch (error) {
    console.error('Error in getCanvasEvents:', error)
    throw error
  }
}

/**
 * Reconstruct canvas state at a specific point in time
 * 
 * @param canvasId - The canvas ID
 * @param until - Timestamp to reconstruct up to (optional, defaults to now)
 */
export async function reconstructCanvasState(
  canvasId: string,
  until?: Date
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    throw new Error('User not authenticated')
  }

  try {
    // Get all events up to the specified time
    let query = supabase
      .from('canvas_events')
      .select('*')
      .eq('canvas_id', canvasId)
      .order('created_at', { ascending: true })

    if (until) {
      query = query.lte('created_at', until.toISOString())
    }

    const { data: events, error } = await query

    if (error) {
      throw error
    }

    // Start with empty canvas
    let state: { nodes: Node[]; edges: Edge[]; title: string } = {
      nodes: [],
      edges: [],
      title: 'Untitled',
    }

    // Apply each event in chronological order
    for (const event of events || []) {
      state = applyEvent(state, event.event_type, event.event_data)
    }

    return state
  } catch (error) {
    console.error('Error reconstructing canvas state:', error)
    throw new Error('Failed to reconstruct canvas state')
  }
}

/**
 * Apply a single event to a canvas state
 * 
 * @param state - Current canvas state
 * @param eventType - Type of event
 * @param eventData - Event data
 */
function applyEvent(state: { nodes: Node[]; edges: Edge[]; title: string }, eventType: string, eventData: Record<string, unknown>) {
  const newState = { ...state }

  switch (eventType) {
    case 'node_added':
      newState.nodes = [...newState.nodes, eventData.node as Node]
      break

    case 'node_moved':
      newState.nodes = newState.nodes.map((node) =>
        node.id === (eventData.nodeId as string)
          ? { ...node, position: eventData.position as Node['position'] }
          : node
      )
      break

    case 'node_updated':
      newState.nodes = newState.nodes.map((node) =>
        node.id === (eventData.nodeId as string)
          ? { ...node, ...(eventData.updates as Partial<Node>) }
          : node
      )
      break

    case 'node_deleted':
      newState.nodes = newState.nodes.filter(
        (node) => node.id !== (eventData.nodeId as string)
      )
      // Also remove edges connected to this node
      newState.edges = newState.edges.filter(
        (edge) =>
          edge.source !== (eventData.nodeId as string) && edge.target !== (eventData.nodeId as string)
      )
      break

    case 'edge_added':
      newState.edges = [...newState.edges, eventData.edge as Edge]
      break

    case 'edge_deleted':
      newState.edges = newState.edges.filter(
        (edge) => edge.id !== (eventData.edgeId as string)
      )
      break

    case 'title_changed':
      newState.title = eventData.title as string
      break

    default:
      console.warn(`Unknown event type: ${eventType}`)
  }

  return newState
}

/**
 * Clean up old events (retention policy)
 * 
 * @param canvasId - The canvas ID
 * @param olderThanDays - Delete events older than X days (default: 90)
 */
export async function cleanupOldEvents(canvasId: string, olderThanDays: number = 90) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    throw new Error('User not authenticated')
  }

  try {
    const cutoffDate = new Date()
    cutoffDate.setDate(cutoffDate.getDate() - olderThanDays)

    const { error } = await supabase
      .from('canvas_events')
      .delete()
      .eq('canvas_id', canvasId)
      .lt('created_at', cutoffDate.toISOString())

    if (error) {
      console.error('Error cleaning up old events:', error)
      throw new Error('Failed to cleanup old events')
    }

    return { success: true }
  } catch (error) {
    console.error('Error in cleanupOldEvents:', error)
    throw error
  }
}

/**
 * Get event statistics for a canvas
 * 
 * @param canvasId - The canvas ID
 */
export async function getCanvasEventStats(canvasId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  if (!user) {
    throw new Error('User not authenticated')
  }

  try {
    const { data: events, error } = await supabase
      .from('canvas_events')
      .select('event_type')
      .eq('canvas_id', canvasId)

    if (error) {
      throw error
    }

    // Count events by type
    const stats = (events || []).reduce((acc: Record<string, number>, event) => {
      acc[event.event_type] = (acc[event.event_type] || 0) + 1
      return acc
    }, {})

    return {
      totalEvents: events?.length || 0,
      eventsByType: stats,
    }
  } catch (error) {
    console.error('Error getting canvas event stats:', error)
    throw new Error('Failed to get event stats')
  }
}

