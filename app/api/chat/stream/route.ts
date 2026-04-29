/**
 * Server-Sent Events endpoint for streaming chat responses
 *
 * Routes to appropriate service based on selected model:
 * - Gemini: Uses Gemini API with Mem0 memory + Unified Memory Pipeline
 * - Others (GPT, Claude): Uses Mem0 memory with OpenAI/Anthropic APIs via SimplifiedRAGService + Unified Memory Pipeline
 *
 * The Unified Memory Pipeline provides:
 * - Intent-aware context orchestration
 * - Message enrichment (embeddings, summaries, importance scoring)
 * - Intelligent context fusion (memory + documents)
 * - System prompt injection with context weights
 */

import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getLightRAGService, type UsageChunkPayload } from '@/lib/services/intelligent-rag-lightrag'
import { getUnifiedMemoryService, type ChatWithMemoryResponse } from '@/lib/services/unified-memory'
import { usageAnalytics } from '@/lib/services/usage-analytics'

import { trace, SpanStatusCode } from '@opentelemetry/api';

export async function POST(request: NextRequest) {
  // Use the active root span to rename the trace for better visibility
  const span = trace.getActiveSpan();

  if (span) {
    span.updateName('FlowSurf-AI.Chat');
    span.setAttribute('openinference.span.kind', 'CHAIN');
  }

  try {
    // Parse request body
    const body = await request.json();
    const { query, chatNodeId, model, isLowCostMode } = body;

    if (span) {
      span.setAttribute('user.id', body.userId || 'unknown');
    }

    // Get current user
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      const errorMsg = 'User not authenticated';
      if (span) {
        span.recordException(new Error(errorMsg));
        span.setStatus({ code: SpanStatusCode.ERROR, message: errorMsg });
      }
      return new Response(JSON.stringify({ error: errorMsg }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (span) span.setAttribute('user.id', user.id);

    // Get canvas ID from chat node
    const { data: chatNode, error: nodeError } = await supabase
      .from('canvas_nodes')
      .select('canvas_id')
      .eq('id', chatNodeId)
      .eq('user_id', user.id)
      .single();

    if (nodeError || !chatNode) {
      const errorMsg = 'Chat node not found';
      if (span) {
        span.recordException(new Error(errorMsg));
        span.setStatus({ code: SpanStatusCode.ERROR });
      }
      return new Response(JSON.stringify({ error: errorMsg }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Initialize unified memory service
    const unifiedMemory = getUnifiedMemoryService();

    // Prepare context with unified memory pipeline
    let contextResponse: ChatWithMemoryResponse | null = null;
    let fullAssistantResponse = '';
    let usageSnapshot: UsageChunkPayload | null = null;

    try {
      contextResponse = await unifiedMemory.prepareContextForChat({
        userId: user.id,
        canvasId: chatNode.canvas_id,
        chatNodeId,
        userQuery: query,
      });
      console.log(`✅ Context prepared with intent: ${contextResponse.intent}`);
    } catch (error) {
      console.error(
        '⚠️  Unified memory context preparation failed, continuing without context:',
        error
      );
      // Don't fail the chat — continue without enriched context
    }

    // Create streaming response
    const stream = new ReadableStream({
      async start(controller) {
        try {
          // Route based on selected model. Gemini selection is treated as
          // an alias for the OpenAI-powered Simplified RAG pipeline (GPT-5-mini)
          // to avoid using the failing Gemini service.
          if (model === 'gemini-2.5') {
            console.log(
              `\n🚀 Processing query requested as Gemini, routing to GPT-5-mini + Mem0 + Unified Memory`
            );
            console.log(`   Node: ${chatNodeId}, Canvas: ${chatNode.canvas_id}`);
            console.log(`   Requested Model Alias: gemini-2.5 -> using GPT-5-mini`);
            console.log(`   Intent: ${contextResponse?.intent || 'N/A'}`);

            // Stream response from LightRAGService
            const lightRAG = getLightRAGService()
            for await (const chunk of lightRAG.queryWithContext(
              query,
              chatNodeId,
              user.id,
              chatNode.canvas_id,
              "gpt-5-mini", // Alias for gemini-2.5 in this context
              contextResponse?.intent || "General",
              undefined,
              isLowCostMode,
            )) {
              if (typeof chunk !== 'string' && chunk.type === 'usage') {
                usageSnapshot = chunk.usagePayload as UsageChunkPayload || null
                continue
              }
              const content = typeof chunk === 'string' ? chunk : chunk.content || '';
              fullAssistantResponse += content;

              const chunkData = JSON.stringify({
                ...chunk,
                intent: contextResponse?.intent,
                contextWeights: contextResponse?.contextWeights,
                contextSummary: contextResponse?.contextSummary,
              });
              controller.enqueue(new TextEncoder().encode(`data: ${chunkData}\n\n`));
            }

            // Record chat turn after response is complete
            try {
              await unifiedMemory.recordChatTurn({
                userId: user.id,
                canvasId: chatNode.canvas_id,
                chatNodeId,
                userMessage: query,
                assistantMessage: fullAssistantResponse,
              });
            } catch (error) {
              console.warn('Failed to record chat turn:', error);
            }

            if (usageSnapshot) {
              try {
                await usageAnalytics.persistChatUsageSnapshot({
                  userId: user.id,
                  canvasId: chatNode.canvas_id,
                  chatNodeId,
                  model: usageSnapshot.model,
                  usage: usageSnapshot.usage,
                  metadata: usageSnapshot.metadata,
                  assistantMessage: usageSnapshot.assistantMessage,
                });
              } catch (usageError) {
                console.warn('Failed to persist usage snapshot:', usageError);
              } finally {
                usageSnapshot = null;
              }
            }

            // Set output value for trace
            if (span) {
              span.setAttribute('output.value', fullAssistantResponse);
              span.setAttribute('output.mime_type', 'text/plain');
            }

            controller.close();
          } else {
            // Use SimplifiedRAGService with Mem0 for other models (GPT, Claude, etc)
            console.log(`\n🚀 Processing query with Mem0 + SimplifiedRAG + Unified Memory`);
            console.log(`   Node: ${chatNodeId}, Canvas: ${chatNode.canvas_id}`);
            console.log(`   Model: ${model || 'default (GPT-4o Mini)'}`);
            console.log(`   Intent: ${contextResponse?.intent || 'N/A'}`);

            // Stream response from LightRAGService
            const lightRAG = getLightRAGService()
            for await (const chunk of lightRAG.queryWithContext(
              query,
              chatNodeId,
              user.id,
              chatNode.canvas_id,
              model || "gpt-5-mini",
              contextResponse?.intent || "General",
              undefined,
              isLowCostMode
            )) {
              // Extract content if chunk is an object
              if (typeof chunk !== 'string' && chunk.type === 'usage') {
                usageSnapshot = chunk.usagePayload as UsageChunkPayload || null
                continue
              }
              const content = typeof chunk === 'string' ? chunk : chunk.content || '';
              fullAssistantResponse += content;

              // Format as Server-Sent Events
              const chunkData = JSON.stringify({
                ...chunk,
                intent: contextResponse?.intent,
                contextWeights: contextResponse?.contextWeights,
                contextSummary: contextResponse?.contextSummary,
              });
              controller.enqueue(new TextEncoder().encode(`data: ${chunkData}\n\n`));
            }

            // Record chat turn after response is complete
            try {
              await unifiedMemory.recordChatTurn({
                userId: user.id,
                canvasId: chatNode.canvas_id,
                chatNodeId,
                userMessage: query,
                assistantMessage: fullAssistantResponse,
              });
            } catch (error) {
              console.warn('Failed to record chat turn:', error);
            }

            if (usageSnapshot) {
              try {
                await usageAnalytics.persistChatUsageSnapshot({
                  userId: user.id,
                  canvasId: chatNode.canvas_id,
                  chatNodeId,
                  model: usageSnapshot.model,
                  usage: usageSnapshot.usage,
                  metadata: usageSnapshot.metadata,
                  assistantMessage: usageSnapshot.assistantMessage,
                });
              } catch (usageError) {
                console.warn('Failed to persist usage snapshot:', usageError);
              } finally {
                usageSnapshot = null;
              }
            }

            controller.close();

            if (span) {
              span.setAttribute('output.value', fullAssistantResponse);
              span.setAttribute('output.mime_type', 'text/plain');
            }
          }
        } catch (error) {
          console.error('Streaming error:', error);
          if (span) {
            span.recordException(error as Error);
            span.setStatus({ code: SpanStatusCode.ERROR, message: String(error) });
          }
          const errorMessage = JSON.stringify({ error: 'Stream processing failed' });
          controller.enqueue(new TextEncoder().encode(`data: ${errorMessage}\n\n`));
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    console.error('Chat API Error:', error);
    if (span) {
      span.recordException(error as Error);
      span.setStatus({ code: SpanStatusCode.ERROR });
    }
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
