/**
 * Canvas Sharing Server Actions
 * 
 * Handles creating, retrieving, and managing shared canvases
 */

'use server'

import { createClient } from '@/lib/supabase/server'
import type { CanvasExport, ShareConfig } from '@/lib/types/canvas-sharing'
import { nanoid } from 'nanoid'
import bcrypt from 'bcryptjs'
import { sanitizeCanvasData, logSanitization } from '@/lib/utils/canvas-sanitization'

/**
 * Generate a shareable link for a canvas
 */
export async function createShareLink(
  canvasId: string,
  canvasData: CanvasExport,
  config: ShareConfig = {}
): Promise<{ success: boolean; shareToken?: string; error?: string }> {
  try {
    const supabase = await createClient()

    // Get current user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Unauthorized' }
    }

    // Generate unique share token
    const shareToken = nanoid(16)

    // Calculate expiration if specified
    let expiresAt: string | null = null
    if (config.expiresIn) {
      const expiry = new Date()
      expiry.setHours(expiry.getHours() + config.expiresIn)
      expiresAt = expiry.toISOString()
    }

    // Hash password if provided
    let passwordHash: string | undefined
    if (config.password) {
      passwordHash = await bcrypt.hash(config.password, 10)
    }

    // Prepare canvas data (optionally strip file content)
    const processedCanvasData = config.includeFileContent
      ? canvasData
      : {
        ...canvasData,
        nodes: canvasData.nodes.map(node => {
          if (node.type === 'file' || node.type === 'upload') {
            return {
              ...node,
              data: {
                ...node.data,
                processedContent: undefined,
                fileContent: undefined,
                pdfPages: undefined,
              },
            }
          }
          return node
        }),
      }

    // SECURITY: Sanitize canvas data to remove PII, credentials, user IDs
    const sanitizedData = sanitizeCanvasData(processedCanvasData)

    // Log sanitization results for audit
    if (process.env.NODE_ENV === 'development') {
      logSanitization(processedCanvasData, sanitizedData)
    }

    // Insert into database
    const { error: insertError } = await supabase
      .from('shared_canvases')
      .insert({
        canvas_id: canvasId,
        share_token: shareToken,
        canvas_data: sanitizedData,
        permissions: config.permissions || 'view',
        expires_at: expiresAt,
        password_hash: passwordHash,
        created_by: user.id,
      })

    if (insertError) {
      console.error('Error creating share link:', insertError)
      return { success: false, error: 'Failed to create share link' }
    }

    console.log('✅ Share link created:', shareToken)
    return { success: true, shareToken }
  } catch (error) {
    console.error('Error in createShareLink:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Get shared canvas by token
 */
export async function getSharedCanvas(
  shareToken: string,
  password?: string
): Promise<{
  success: boolean;
  canvas?: {
    canvas_data: CanvasExport;
    permissions: 'view' | 'clone';
    created_by?: string;
    owner_name?: string;
    view_count?: number;
  };
  error?: 'NOT_FOUND' | 'EXPIRED' | 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD' | string;
}> {
  try {
    const supabase = await createClient()

    // Fetch shared canvas
    const { data, error } = await supabase
      .from('shared_canvases')
      .select('*')
      .eq('share_token', shareToken)
      .is('deleted_at', null)
      .single()

    if (error || !data) {
      // SECURITY: Log failed access attempt
      await supabase.rpc('log_shared_canvas_access', {
        p_share_token: shareToken,
        p_success: false,
        p_error_reason: 'NOT_FOUND'
      })

      return { success: false, error: 'NOT_FOUND' }
    }

    // Check expiration
    if (data.expires_at && new Date(data.expires_at) < new Date()) {
      // SECURITY: Log expired access attempt
      await supabase.rpc('log_shared_canvas_access', {
        p_share_token: shareToken,
        p_success: false,
        p_error_reason: 'EXPIRED'
      })

      return { success: false, error: 'EXPIRED' }
    }

    // Check password if required
    if (data.password_hash) {
      if (!password) {
        // Don't log PASSWORD_REQUIRED - it's expected behavior, not a security threat
        // Only actual failed password attempts (INCORRECT_PASSWORD) are logged
        return { success: false, error: 'PASSWORD_REQUIRED' }
      }

      const passwordValid = await bcrypt.compare(password, data.password_hash)
      if (!passwordValid) {
        // SECURITY: Log incorrect password attempt
        await supabase.rpc('log_shared_canvas_access', {
          p_share_token: shareToken,
          p_success: false,
          p_error_reason: 'INCORRECT_PASSWORD'
        })

        return { success: false, error: 'INCORRECT_PASSWORD' }
      }
    }

    // Increment view count
    await supabase.rpc('increment_shared_canvas_views', { token: shareToken })

    // SECURITY: Log successful access
    await supabase.rpc('log_shared_canvas_access', {
      p_share_token: shareToken,
      p_success: true,
      p_error_reason: null
    })

    // SECURITY: Fetch owner's name from public user_profiles view (not admin API)
    let ownerName: string | undefined = undefined
    if (data.created_by) {
      try {
        const { data: ownerProfile } = await supabase
          .from('user_profiles')
          .select('display_name')
          .eq('id', data.created_by)
          .single()

        if (ownerProfile) {
          ownerName = ownerProfile.display_name
        }
      } catch (error) {
        console.warn('Could not fetch owner info:', error)
        // Fallback to UUID if we can't fetch the name
      }
    }


    return {
      success: true,
      canvas: {
        canvas_data: data.canvas_data as CanvasExport,
        permissions: data.permissions as 'view' | 'clone',
        created_by: data.created_by,
        owner_name: ownerName,
        view_count: data.view_count,
      },
    }
  } catch (error) {
    console.error('Error in getSharedCanvas:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Get user's shared canvases
 */
export async function getUserSharedCanvases(): Promise<{
  success: boolean
  shares?: Array<{
    id: string
    shareToken: string
    canvasId: string
    permissions: string
    expiresAt: string | null
    viewCount: number
    createdAt: string
  }>
  error?: string
}> {
  try {
    const supabase = await createClient()

    // Get current user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Unauthorized' }
    }

    // Fetch user's shares
    const { data, error } = await supabase
      .from('shared_canvases')
      .select('id, share_token, canvas_id, permissions, expires_at, view_count, created_at')
      .eq('created_by', user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching shared canvases:', error)
      return { success: false, error: 'Failed to fetch shared canvases' }
    }

    const shares = data.map(item => ({
      id: item.id,
      shareToken: item.share_token,
      canvasId: item.canvas_id,
      permissions: item.permissions,
      expiresAt: item.expires_at,
      viewCount: item.view_count || 0,
      createdAt: item.created_at,
    }))

    return { success: true, shares }
  } catch (error) {
    console.error('Error in getUserSharedCanvases:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Delete a shared canvas
 */
export async function deleteShareLink(
  shareToken: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()

    // Get current user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Unauthorized' }
    }

    // Soft delete (set deleted_at)
    const { error } = await supabase
      .from('shared_canvases')
      .update({ deleted_at: new Date().toISOString() })
      .eq('share_token', shareToken)
      .eq('created_by', user.id)

    if (error) {
      console.error('Error deleting share link:', error)
      return { success: false, error: 'Failed to delete share link' }
    }

    console.log('✅ Share link deleted:', shareToken)
    return { success: true }
  } catch (error) {
    console.error('Error in deleteShareLink:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Update share link expiration
 */
export async function updateShareExpiration(
  shareToken: string,
  expiresInHours: number | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()

    // Get current user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Unauthorized' }
    }

    // Calculate new expiration
    let expiresAt: string | null = null
    if (expiresInHours !== null) {
      const expiry = new Date()
      expiry.setHours(expiry.getHours() + expiresInHours)
      expiresAt = expiry.toISOString()
    }

    // Update expiration
    const { error } = await supabase
      .from('shared_canvases')
      .update({ expires_at: expiresAt })
      .eq('share_token', shareToken)
      .eq('created_by', user.id)

    if (error) {
      console.error('Error updating share expiration:', error)
      return { success: false, error: 'Failed to update expiration' }
    }

    console.log('✅ Share expiration updated:', shareToken)
    return { success: true }
  } catch (error) {
    console.error('Error in updateShareExpiration:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Clone a shared canvas to user's workspace
 */
export async function cloneSharedCanvas(
  canvasData: CanvasExport,
  originalShareToken: string
): Promise<{ success: boolean; canvasId?: string; error?: string }> {
  try {
    const supabase = await createClient()

    // Get current user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'You must be logged in to clone a canvas' }
    }

    // Generate new canvas ID
    const newCanvasId = crypto.randomUUID()

    // Create ID mapping for nodes (old ID -> new ID)
    const nodeIdMap = new Map<string, string>()
    canvasData.nodes.forEach(node => {
      nodeIdMap.set(node.id, crypto.randomUUID())
    })

    // Clone nodes with new IDs
    const clonedNodes = canvasData.nodes.map(node => ({
      ...node,
      id: nodeIdMap.get(node.id)!,
      data: {
        ...node.data,
        // Update userId and canvasId for the new owner
        userId: user.id,
        canvasId: newCanvasId,
      }
    }))

    // Clone edges with updated node references
    // Filter out edges with invalid source/target (nodes that don't exist)
    const clonedEdges = canvasData.edges
      .filter(edge => {
        const hasValidSource = nodeIdMap.has(edge.source)
        const hasValidTarget = nodeIdMap.has(edge.target)

        if (!hasValidSource || !hasValidTarget) {
          console.warn(`⚠️ Skipping edge ${edge.id}: source=${edge.source} (valid: ${hasValidSource}), target=${edge.target} (valid: ${hasValidTarget})`)
          return false
        }

        return true
      })
      .map(edge => ({
        ...edge,
        id: crypto.randomUUID(),
        source: nodeIdMap.get(edge.source)!,
        target: nodeIdMap.get(edge.target)!,
      }))

    // Create new canvas in database
    const canvasTitle = `${canvasData.metadata.canvasName || 'Shared Canvas'} (Clone)`

    // Prepare the content with cloned nodes and edges for React Flow
    const canvasContent = {
      nodes: clonedNodes,
      edges: clonedEdges,
      viewport: canvasData.viewport || { x: 0, y: 0, zoom: 1 },
    }

    const { error: canvasError } = await supabase
      .from('canvases')
      .insert({
        id: newCanvasId,
        user_id: user.id,
        title: canvasTitle,
        content: canvasContent, // Save the React Flow data
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })

    if (canvasError) {
      console.error('Error creating canvas:', canvasError)
      return { success: false, error: 'Failed to create canvas in workspace' }
    }

    // Save all nodes to canvas_nodes table
    const nodesToInsert = clonedNodes.map(node => ({
      id: node.id,
      canvas_id: newCanvasId,
      user_id: user.id,
      node_type: node.type || 'default',
      label: node.data?.label || '',
      position_x: node.position.x,
      position_y: node.position.y,
      node_data: node.data || {},
      file_url: node.data?.fileUrl || null,
      file_name: node.data?.fileName || null,
      file_type: node.data?.fileType || null,
      file_size: node.data?.fileSize || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }))

    const { error: nodesError } = await supabase
      .from('canvas_nodes')
      .insert(nodesToInsert)

    if (nodesError) {
      console.error('Error saving nodes:', nodesError)
      // Rollback: delete the canvas
      await supabase.from('canvases').delete().eq('id', newCanvasId)
      return { success: false, error: 'Failed to save nodes' }
    }

    // Save edges to canvas_edges table
    const edgesToInsert = clonedEdges.map(edge => ({
      id: edge.id,
      canvas_id: newCanvasId,
      user_id: user.id,
      source_node_id: edge.source,
      target_node_id: edge.target,
      source_handle: edge.sourceHandle || null,
      target_handle: edge.targetHandle || null,
      edge_type: edge.type || 'default',
      edge_data: edge.data || {},
      created_at: new Date().toISOString(),
    }))

    if (edgesToInsert.length > 0) {
      const { error: edgesError } = await supabase
        .from('canvas_edges')
        .insert(edgesToInsert)

      if (edgesError) {
        console.error('Error saving edges:', edgesError)
        // Rollback: delete the canvas and nodes
        await supabase.from('canvases').delete().eq('id', newCanvasId)
        return { success: false, error: 'Failed to save edges' }
      }
    }

    console.log(`✅ Canvas cloned successfully: ${newCanvasId} (from ${originalShareToken})`)
    console.log(`📊 Cloned ${clonedNodes.length} nodes and ${clonedEdges.length} edges`)

    return {
      success: true,
      canvasId: newCanvasId,
    }
  } catch (error) {
    console.error('Error in cloneSharedCanvas:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}
