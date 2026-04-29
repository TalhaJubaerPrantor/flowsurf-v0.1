/**
 * Gemini Query API Route
 *
 * Handles chat queries using Gemini with:
 * - File Search for document RAG
 * - Mem0 for context memory
 * - Streaming responses
 *
 * Endpoint: POST /api/gemini-query
 */

import { NextRequest, NextResponse } from 'next/server'
import { getLightRAGService } from '@/lib/services/intelligent-rag-lightrag'

interface GeminiQueryRequest {
  query: string
  chatNodeId: string
  userId: string
  canvasId: string
  fileSearchStoreName?: string
  useFileSearch?: boolean
  useMemory?: boolean
  systemPrompt?: string
}

/**
 * POST /api/gemini-query
 * Stream Gemini response with File Search and Mem0 context
 */
export async function POST(request: NextRequest) {
  try {
    const body: GeminiQueryRequest = await request.json()

    // Validate required fields
    const { query, chatNodeId, userId, canvasId, fileSearchStoreName } = body

    if (!query) {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 })
    }

    if (!chatNodeId || !userId || !canvasId) {
      return NextResponse.json(
        { error: 'chatNodeId, userId, and canvasId are required' },
        { status: 400 }
      )
    }

    console.log('🚀 Gemini Query Request:', {
      query: query.substring(0, 100),
      chatNodeId,
      userId,
      canvasId,
      fileSearchStoreName,
    })

    // Route Gemini-query requests to the OpenAI-based Simplified RAG service
    // (treating Gemini selection as an alias for GPT-5-mini to avoid Gemini API)
    const encoder = new TextEncoder()
    let buffer = ''

    const stream = new ReadableStream({
      async start(controller) {
        try {
          const rag = getLightRAGService()
          for await (const chunk of rag.queryWithContext(
            query,
            chatNodeId,
            userId,
            canvasId
          )) {
            const data = typeof chunk === 'string' ? encoder.encode(chunk) : encoder.encode(JSON.stringify(chunk))
            controller.enqueue(data)
            buffer += typeof chunk === 'string' ? chunk : JSON.stringify(chunk)
          }

          console.log('✅ Routed Gemini-query to GPT-5-mini completed:', {
            length: buffer.length,
            preview: buffer.substring(0, 200),
          })

          controller.enqueue(encoder.encode('[STREAM_END]'))
        } catch (error) {
          console.error('❌ Error during streaming (routed to GPT-5-mini):', error)
          const errorMessage = error instanceof Error ? error.message : 'Unknown error'
          controller.enqueue(encoder.encode(`[ERROR]${errorMessage}`))
        } finally {
          controller.close()
        }
      },
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    })
  } catch (error) {
    console.error('❌ Error in gemini-query route:', error)

    const errorMessage = error instanceof Error ? error.message : 'Unknown error'

    return NextResponse.json(
      {
        error: 'Failed to process Gemini query',
        details: errorMessage,
      },
      { status: 500 }
    )
  }
}

/**
 * GET /api/gemini-query/status
 * Check service health and configuration
 */
export async function GET() {
  try {
    // Return a status that indicates Gemini queries are routed to GPT-5-mini
    return NextResponse.json({
      status: 'ok',
      note: 'Gemini endpoint is routed to OpenAI GPT-5-mini (Simplified RAG). Gemini service disabled to avoid reliability issues.',
    })
  } catch (error) {
    console.error('❌ Error in gemini-query status:', error)
    return NextResponse.json({ status: 'error', error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 })
  }
}
