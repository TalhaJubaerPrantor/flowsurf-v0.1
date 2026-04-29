/**
 * Test endpoint for RAG service
 * 
 * This endpoint tests the TypeScript RAG service functionality
 * without requiring a full chat setup
 */

import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { query } = body

    if (!query) {
      return NextResponse.json(
        { error: 'Query is required' },
        { status: 400 }
      )
    }

    console.log(`Testing RAG service with query: ${query}`)

    // Test the service with a simple query
    // const testQuery = query is unused

    console.log('⚠️ simplifiedRAGService has been deprecated and removed from codebase')

    try {
      return NextResponse.json({
        success: false,
        error: 'Deprecated endpoint',
        message: 'simplifiedRAGService has been removed. Please use the new unified RAG pipeline.',
        alternatives: [
          '/api/chat/stream - For chat-based RAG queries',
          'document-processor-lightrag - For document processing and RAG'
        ],
        deprecation_notice: 'This endpoint is no longer functional'
      }, { status: 410 })

    } catch (ragError) {
      console.error('RAG service error:', ragError)

      return NextResponse.json({
        success: false,
        error: ragError instanceof Error ? ragError.message : 'Unknown RAG error',
        message: 'RAG service test failed',
        query: query
      }, { status: 500 })
    }

  } catch (error) {
    console.error('Test endpoint error:', error)

    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Test endpoint failed'
    }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({
    message: 'RAG service test endpoint',
    method: 'POST',
    required_fields: ['query'],
    optional_fields: ['testMode'],
    example: {
      query: 'What is artificial intelligence?',
      testMode: true
    }
  })
}
