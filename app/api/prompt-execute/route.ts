/**
 * API Route: /api/prompt-execute
 * 
 * Handles single prompt execution with different modes:
 * - General queries
 * - Web search
 * - Code generation
 * - Data analysis
 * - Document summarization
 * - Translation
 * - Writing assistance
 * 
 * Uses OpenAI Responses API with web_search tool for web search functionality.
 * Supports streaming responses for real-time user feedback.
 */

import { NextRequest } from 'next/server'
import { executePrompt } from '@/lib/services/web-search-service'
import type { PromptExecuteRequest, StreamChunk } from '@/lib/types/prompt'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/prompt-execute
 * Execute a single prompt with specified mode
 */
export async function POST(request: NextRequest) {
  try {
    const body: PromptExecuteRequest = await request.json()
    
    // Validate request
    if (!body.prompt || !body.mode || !body.nodeId) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Missing required fields: prompt, mode, nodeId'
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        }
      )
    }

    // Create a streaming response
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder()
        
        // Helper to send SSE chunks
        const sendChunk = (chunk: StreamChunk) => {
          const data = `data: ${JSON.stringify(chunk)}\n\n`
          controller.enqueue(encoder.encode(data))
        }

        try {
          // Execute the prompt with streaming callback
          await executePrompt(body, (chunk) => {
            sendChunk(chunk)
          })
          
          // Close the stream
          controller.close()
        } catch (error) {
          console.error('Prompt execution error:', error)
          
          // Send error chunk
          sendChunk({
            type: 'error',
            error: error instanceof Error ? error.message : 'Unknown error occurred'
          })
          
          controller.close()
        }
      }
    })

    // Return streaming response
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    })
  } catch (error) {
    console.error('API error:', error)
    
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    )
  }
}
