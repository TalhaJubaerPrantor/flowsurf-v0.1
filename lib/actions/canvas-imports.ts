/**
 * CANVAS IMPORTS ACTIONS - Live canvas reference system
 * 
 * Key Responsibilities:
 * - Create import relationships between canvases
 * - Sync imported content on canvas load
 * - Handle nested imports (A imports C, B imports A)
 * - Clean up when source canvas is deleted
 * 
 * Import Flow:
 * 1. User drags a canvas from sidebar onto another canvas
 * 2. Create import relationship in canvas_imports table
 * 3. Fetch source canvas content and render in destination
 * 4. Track imported nodes in imported_nodes table
 * 5. On reload, re-fetch source content and update
 * 
 * Dependencies: Supabase, React Flow types
 */

'use server'

import { createClient, createServiceRoleClient } from '@/lib/supabase/server'
import type { Node, Edge } from 'reactflow'

interface ImportResult {
  success: boolean
  importId?: string
  nodes?: Node[]
  edges?: Edge[]
  error?: string
}

interface SyncResult {
  success: boolean
  nodes?: Node[]
  edges?: Edge[]
  removedNodeIds?: string[]
  error?: string
}

/**
 * Create an import relationship and fetch initial content
 */
export async function createCanvasImport(
  destinationCanvasId: string,
  sourceCanvasId: string,
  offsetX: number = 200,
  offsetY: number = 200
): Promise<ImportResult> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: userError } = await supabase.auth.getUser()
    
    if (userError || !user) {
      return { success: false, error: 'User not authenticated' }
    }

    // Check if this import already exists
    const { data: existing } = await supabase
      .from('canvas_imports')
      .select('id')
      .eq('canvas_id', destinationCanvasId)
      .eq('source_canvas_id', sourceCanvasId)
      .single()

    let importId: string

    if (existing) {
      // Import already exists, just update sync time
      importId = existing.id
      await supabase
        .from('canvas_imports')
        .update({ last_synced_at: new Date().toISOString() })
        .eq('id', importId)
    } else {
      // Create new import relationship
      const { data: importData, error: importError } = await supabase
        .from('canvas_imports')
        .insert({
          canvas_id: destinationCanvasId,
          source_canvas_id: sourceCanvasId,
          user_id: user.id,
          offset_x: offsetX,
          offset_y: offsetY,
        })
        .select('id')
        .single()

      if (importError || !importData) {
        console.error('Error creating import:', importError)
        return { success: false, error: 'Failed to create import relationship' }
      }

      importId = importData.id
    }

    // Fetch and process source canvas content
    const syncResult = await syncImportedContent(destinationCanvasId, importId, user.id)
    
    if (!syncResult.success) {
      return { success: false, error: syncResult.error }
    }

    return {
      success: true,
      importId,
      nodes: syncResult.nodes,
      edges: syncResult.edges,
    }
  } catch (error) {
    console.error('Error in createCanvasImport:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Sync imported content from source canvas(es)
 * Handles nested imports automatically
 */
export async function syncImportedContent(
  destinationCanvasId: string,
  importId: string,
  userId: string
): Promise<SyncResult> {
  try {
    const supabase = await createClient()

    // Get the import details
    const { data: importData, error: importError } = await supabase
      .from('canvas_imports')
      .select('source_canvas_id, offset_x, offset_y')
      .eq('id', importId)
      .single()

    if (importError || !importData) {
      return { success: false, error: 'Import not found' }
    }

    // Fetch source canvas content
    const { data: sourceCanvas, error: canvasError } = await supabase
      .from('canvases')
      .select('content')
      .eq('id', importData.source_canvas_id)
      .single()

    if (canvasError || !sourceCanvas) {
      return { success: false, error: 'Source canvas not found' }
    }

    // Parse content
    const content = typeof sourceCanvas.content === 'string'
      ? JSON.parse(sourceCanvas.content)
      : sourceCanvas.content

    if (!content.nodes || !Array.isArray(content.nodes)) {
      return { success: false, error: 'Invalid canvas content' }
    }

    // Get nested imports (if source canvas itself has imports)
    const { data: nestedSources } = await supabase.rpc(
      'get_all_source_canvases',
      { target_canvas_id: importData.source_canvas_id }
    )

    // Collect all nodes and edges (including nested)
    let allNodes = [...content.nodes]
    let allEdges = content.edges || []

    // If there are nested imports, fetch their content too
    if (nestedSources && nestedSources.length > 0) {
      for (const nested of nestedSources) {
        const { data: nestedCanvas } = await supabase
          .from('canvases')
          .select('content')
          .eq('id', nested.source_canvas_id)
          .single()

        if (nestedCanvas) {
          const nestedContent = typeof nestedCanvas.content === 'string'
            ? JSON.parse(nestedCanvas.content)
            : nestedCanvas.content

          if (nestedContent.nodes) {
            allNodes = [...allNodes, ...nestedContent.nodes]
          }
          if (nestedContent.edges) {
            allEdges = [...allEdges, ...nestedContent.edges]
          }
        }
      }
    }

    // Generate new IDs and track mappings
    const nodeIdMap = new Map<string, string>()
    const importedNodeRecords: Array<{
      canvas_id: string
      import_id: string
      source_canvas_id: string
      node_id: string
      source_node_id: string
    }> = []

    // Transform nodes
    const transformedNodes = allNodes.map((node: Node) => {
      const newNodeId = `imported-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
      nodeIdMap.set(node.id, newNodeId)

      // Track this imported node
      importedNodeRecords.push({
        canvas_id: destinationCanvasId,
        import_id: importId,
        source_canvas_id: importData.source_canvas_id,
        node_id: newNodeId,
        source_node_id: node.id,
      })

      return {
        ...node,
        id: newNodeId,
        position: {
          x: node.position.x + (importData.offset_x || 0),
          y: node.position.y + (importData.offset_y || 0),
        },
        data: {
          ...node.data,
          // Mark as imported but keep source data for rendering
          _isImported: true,
          _sourceCanvasId: importData.source_canvas_id,
          _sourceNodeId: node.id,
          // Update canvas/user refs for destination
          canvasId: destinationCanvasId,
          userId: userId,
        },
      }
    })

    // Transform edges
    const transformedEdges = allEdges.map((edge: Edge) => ({
      ...edge,
      id: `imported-edge-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      source: nodeIdMap.get(edge.source) || edge.source,
      target: nodeIdMap.get(edge.target) || edge.target,
    }))

    // Store imported node tracking records
    const serviceSupabase = createServiceRoleClient()
    
    // Delete old imported nodes for this import
    await serviceSupabase
      .from('imported_nodes')
      .delete()
      .eq('import_id', importId)

    // Insert new tracking records
    if (importedNodeRecords.length > 0) {
      await serviceSupabase
        .from('imported_nodes')
        .insert(importedNodeRecords)
    }

    // Update last synced time
    await supabase
      .from('canvas_imports')
      .update({ last_synced_at: new Date().toISOString() })
      .eq('id', importId)

    return {
      success: true,
      nodes: transformedNodes,
      edges: transformedEdges,
    }
  } catch (error) {
    console.error('Error syncing imported content:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Get all imports for a canvas and their current content
 * Called when loading a canvas to fetch all imported content
 */
export async function getAllImportedContent(
  canvasId: string,
  userId: string
): Promise<{
  success: boolean
  nodes?: Node[]
  edges?: Edge[]
  error?: string
}> {
  try {
    const supabase = await createClient()

    // Get all imports for this canvas
    const { data: imports, error: importsError } = await supabase
      .from('canvas_imports')
      .select('id, source_canvas_id, offset_x, offset_y')
      .eq('canvas_id', canvasId)

    if (importsError) {
      return { success: false, error: 'Failed to fetch imports' }
    }

    if (!imports || imports.length === 0) {
      return { success: true, nodes: [], edges: [] }
    }

    // Sync all imports and collect their content
    let allNodes: Node[] = []
    let allEdges: Edge[] = []

    for (const imp of imports) {
      const syncResult = await syncImportedContent(canvasId, imp.id, userId)
      if (syncResult.success && syncResult.nodes && syncResult.edges) {
        allNodes = [...allNodes, ...syncResult.nodes]
        allEdges = [...allEdges, ...syncResult.edges]
      }
    }

    return {
      success: true,
      nodes: allNodes,
      edges: allEdges,
    }
  } catch (error) {
    console.error('Error getting all imported content:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Remove imported nodes when switching canvases or refreshing
 * Returns the IDs of nodes that should be removed
 */
export async function getImportedNodeIds(canvasId: string): Promise<string[]> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('imported_nodes')
      .select('node_id')
      .eq('canvas_id', canvasId)

    if (error || !data) {
      return []
    }

    return data.map(record => record.node_id)
  } catch (error) {
    console.error('Error getting imported node IDs:', error)
    return []
  }
}

/**
 * Delete an import relationship
 * This will cause imported nodes to be removed on next load
 */
export async function deleteCanvasImport(importId: string): Promise<boolean> {
  try {
    const supabase = await createClient()

    const { error } = await supabase
      .from('canvas_imports')
      .delete()
      .eq('id', importId)

    if (error) {
      console.error('Error deleting import:', error)
      return false
    }

    return true
  } catch (error) {
    console.error('Error in deleteCanvasImport:', error)
    return false
  }
}

