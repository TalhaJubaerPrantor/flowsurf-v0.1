import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/server'

/**
 * Get real-time document processing status
 * 
 * This endpoint provides live updates on document processing progress
 * allowing the frontend to show progress bars and enable chat as soon
 * as the first chunks are available.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ nodeId: string }> }
) {
  try {
    const { nodeId } = await params
    
    if (!nodeId) {
      return NextResponse.json(
        { error: 'Node ID is required' },
        { status: 400 }
      )
    }

    const supabase = createServiceRoleClient()

    // Get processing status from canvas_nodes table
    const { data: nodeData, error: nodeError } = await supabase
      .from('canvas_nodes')
      .select('processing_status, error_message')
      .eq('id', nodeId)
      .single()

    if (nodeError) {
      console.error('Error fetching node status:', nodeError)
      return NextResponse.json(
        { error: 'Failed to fetch node status' },
        { status: 500 }
      )
    }

    // Get chunk count from document_embeddings table
    const { count: chunkCount, error: chunkError } = await supabase
      .from('document_embeddings')
      .select('*', { count: 'exact', head: true })
      .eq('node_id', nodeId)

    if (chunkError) {
      console.error('Error fetching chunk count:', chunkError)
      return NextResponse.json(
        { error: 'Failed to fetch chunk count' },
        { status: 500 }
      )
    }

    // Determine if chat is available (at least 1 chunk processed)
    // Handle null case: if chunkCount is null, treat it as 0
    const safeChunkCount = chunkCount ?? 0
    const chatAvailable = safeChunkCount > 0

    return NextResponse.json({
      node_id: nodeId,
      status: nodeData?.processing_status || 'pending',
      error_message: nodeData?.error_message,
      chunks_available: safeChunkCount,
      chat_available: chatAvailable,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    console.error('Error in document processing status endpoint:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
