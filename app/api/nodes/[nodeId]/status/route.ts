/**
 * API Route: Get Processing Status for a Node
 * 
 * WHY: Frontend needs to poll for status updates when documents are processing
 * HOW: Queries canvas_nodes table for latest processingStatus
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Explicitly configure this route as a dynamic API route
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ nodeId: string }> }
) {
  try {
    const { nodeId } = await params

    const supabase = await createClient()

    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser()

    if (userError || !user) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      )
    }

    // Fetch node status
    // Use maybeSingle() to avoid PGRST116 error if node doesn't exist yet
    const { data: node, error } = await supabase
      .from('canvas_nodes')
      .select('node_data, canvas_id')
      .eq('id', nodeId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (error) {
      console.error('[Status API] Error fetching node:', error)
      return NextResponse.json(
        { error: 'Failed to fetch node status' },
        { status: 500 }
      )
    }

    if (!node) {
      // FALLBACK: If not in relational table, check the main canvases table
      // This handles the case where the frontend saved the node to the JSONB field 
      // but the background relational sync hasn't finished yet.
      console.log(`[Status API] Node ${nodeId} not in canvas_nodes yet. Checking canvases...`)

      const { data: canvases, error: canvasError } = await supabase
        .from('canvases')
        .select('id, content')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(10) // Check recent canvases for better performance

      if (!canvasError && canvases) {
        for (const canvas of canvases) {
          const content = canvas.content as any
          const nodes = content?.nodes || []
          const foundNode = nodes.find((n: any) => n.id === nodeId)

          if (foundNode) {
            console.log(`✅ [Status API] Found node ${nodeId} in canvas ${canvas.id} content.`)
            const processingStatus = foundNode.data?.processingStatus || 'uploading'
            const processingMessage = foundNode.data?.processingMessage || 'Initial upload...'

            return NextResponse.json({
              processingStatus,
              processingMessage,
              lastUpdated: foundNode.data?.lastUpdated || null,
              source: 'canvas_content'
            })
          }
        }
      }

      // Node truly not found anywhere yet
      console.log(`[Status API] Node ${nodeId} not found yet (sync delay), returning default status`)
      return NextResponse.json({
        processingStatus: 'uploading',
        processingMessage: 'File is being registered...',
        lastUpdated: null
      })
    }

    const processingStatus = node.node_data?.processingStatus || 'uploading'
    const processingMessage = node.node_data?.processingMessage || 'Uploading file...'

    return NextResponse.json({
      processingStatus,
      processingMessage,
      lastUpdated: node.node_data?.lastUpdated || null
    })

  } catch (error) {
    console.error('[Status API] Unexpected error:', error)
    // Don't expose sensitive error details to clients
    return NextResponse.json(
      {
        error: 'Internal server error'
      },
      { status: 500 }
    )
  }
}

