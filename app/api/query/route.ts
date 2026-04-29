/**
 * Next.js API route for RAG queries
 * 
 * This endpoint handles RAG queries using LlamaIndex TypeScript
 * Provides streaming responses for chat interactions
 */

import { NextRequest } from 'next/server'
import { ChatQueryRequest } from '@/lib/types/document-processing'

export async function POST(request: NextRequest) {
  try {
    const body: ChatQueryRequest = await request.json()
    
    // Validate required fields
    const { query, chat_node_id, user_id, canvas_id } = body
    
    if (!query || !chat_node_id || !user_id || !canvas_id) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    }
    
    console.log(`Processing RAG query for chat node ${chat_node_id}`)
    console.log('⚠️ This endpoint uses deprecated simplifiedRAGService')
    
    // Create streaming response
    const encoder = new TextEncoder()
    
    const stream = new ReadableStream({
      async start(controller) {
        try {
          // Return deprecation notice
          const errorChunk = {
            type: 'error',
            content: 'This endpoint has been deprecated. simplifiedRAGService has been removed.',
            alternatives: '/api/chat/stream'
          }
          const data = `data: ${JSON.stringify(errorChunk)}\n\n`
          controller.enqueue(encoder.encode(data))
        } finally {
          controller.close()
        }
      }
    })
    
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
      }
    })
    
  } catch (error) {
    console.error('Error in RAG query endpoint:', error)
    
    return new Response(
      JSON.stringify({ 
        error: 'Failed to process query',
        message: error instanceof Error ? error.message : 'Unknown error'
      }),
      { 
        status: 500, 
        headers: { 'Content-Type': 'application/json' } 
      }
    )
  }
}

export async function GET() {
  return new Response(
    JSON.stringify({
      message: 'RAG query endpoint',
      method: 'POST',
      required_fields: ['query', 'chat_node_id', 'user_id', 'canvas_id'],
      optional_fields: ['connected_file_ids']
    }),
    { headers: { 'Content-Type': 'application/json' } }
  )
}
