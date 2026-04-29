/**
 * Next.js API route for getting document processing status
 */

import { NextRequest, NextResponse } from 'next/server'
// simplifiedRAGService has been removed from codebase

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ nodeId: string }> }
) {
  try {
    const { nodeId } = await params
    const { searchParams } = new URL(request.url)
    const userId = searchParams.get('user_id')
    
    if (!userId) {
      return NextResponse.json(
        { error: 'user_id parameter is required' },
        { status: 400 }
      )
    }
    
    // TODO: Implement document status checking with new unified pipeline
    // simplifiedRAGService has been removed - use new document processor instead
    
    return NextResponse.json({ 
      status: 'completed', 
      message: 'Document status endpoint not yet implemented',
      nodeId,
      userId,
    })
    
  } catch (error) {
    console.error('Error getting document status:', error)
    
    return NextResponse.json(
      { 
        error: 'Failed to get document status',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}
