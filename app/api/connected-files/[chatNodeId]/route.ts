/**
 * Next.js API route for getting connected files
 */

import { NextRequest, NextResponse } from 'next/server'
// simplifiedRAGService has been removed from codebase

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ chatNodeId: string }> }
) {
  try {
    await params
    const { searchParams } = new URL(request.url)
    const userId = searchParams.get('user_id')
    const canvasId = searchParams.get('canvas_id')

    if (!userId || !canvasId) {
      return NextResponse.json(
        { error: 'user_id and canvas_id parameters are required' },
        { status: 400 }
      )
    }

    // TODO: Implement connected files retrieval with new unified pipeline
    // simplifiedRAGService has been removed - use new document processor instead

    return NextResponse.json({
      error: 'Endpoint not implemented',
      message: 'Use new unified RAG pipeline instead'
    }, { status: 501 })
  } catch (error) {
    console.error('Error getting connected files:', error)

    return NextResponse.json(
      {
        error: 'Failed to get connected files',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}