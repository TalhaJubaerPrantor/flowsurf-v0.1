/**
 * Web Search Service - OpenAI Web Search Tool Integration
 * 
 * Provides a scalable interface for OpenAI's web_search tool using the Responses API.
 * Supports domain filtering, user location customization, and source extraction.
 * 
 * References:
 * - OpenAI Web Search Documentation: https://platform.openai.com/docs/guides/web-search
 * - Responses API: https://platform.openai.com/docs/api-reference/responses
 */

import OpenAI from 'openai'
import { usageAnalytics } from './usage-analytics'
import { finishLangSmithRun, startLangSmithRun, type RunHandle } from '@/lib/analytics/langsmith'
import { captureAIGeneration } from '@/lib/integrations/posthog-client'
import type {
  WebSearchSource,
  StreamChunk,
  PromptExecuteRequest
} from '@/lib/types/prompt'

/**
 * Initialize OpenAI client
 * Must have OPENAI_API_KEY in environment variables
 */
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

/**
 * Web Search Configuration Options
 */
export interface WebSearchConfig {
  allowedDomains?: string[]
  userLocation?: {
    type: 'approximate'
    country?: string
    city?: string
    region?: string
    timezone?: string
  }
  includeSources?: boolean // Whether to include sources field
}

interface WebSearchActionSourceData {
  url?: string
  title?: string
  snippet?: string
}

type WebSearchActionType = 'search' | 'open_page' | 'find_in_page'

interface WebSearchActionData {
  type?: string
  query?: string
  domains?: string[]
  sources?: WebSearchActionSourceData[]
}

interface ResponseContentAnnotation {
  type?: string
  url?: string
  title?: string
}

interface ResponseContentItem {
  annotations?: ResponseContentAnnotation[]
}

interface ResponseMessageOutput {
  type?: string
  content?: ResponseContentItem[]
}

interface ResponseCompletedPayload {
  output?: ResponseMessageOutput[]
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    total_tokens?: number
  }
}

interface ResponseStreamChunk {
  type: string
  delta?: string
  text?: string
  action?: WebSearchActionData
  item?: {
    type?: string
    action?: WebSearchActionData
  }
  response?: ResponseCompletedPayload
}

type ChatCompletionMessageParam = OpenAI.Chat.Completions.ChatCompletionMessageParam

/**
 * Execute a web search using OpenAI's web_search tool
 * 
 * @param prompt - User's search query
 * @param config - Optional web search configuration
 * @param onChunk - Streaming callback for real-time updates
 * @returns Promise that resolves when streaming is complete
 */
export async function executeWebSearch(
  prompt: string,
  config: WebSearchConfig = {},
  onChunk?: (chunk: StreamChunk) => void,
  request?: PromptExecuteRequest
): Promise<void> {
  let langsmithRun: RunHandle | null = null
  let aggregatedResponse = ''
  let usageSummary: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined
  const startTime = Date.now()
  try {
    console.log('🌐 ===== WEB SEARCH STARTED =====')
    console.log('📝 Prompt:', prompt)
    console.log('⚙️ Config:', JSON.stringify(config, null, 2))

    // Build tools array with web_search configuration
    const tools: Array<Record<string, unknown>> = [
      {
        type: 'web_search',
        ...(config.allowedDomains && {
          filters: {
            allowed_domains: config.allowedDomains
          }
        }),
        ...(config.userLocation && {
          user_location: config.userLocation
        })
      }
    ]

    // Try with gpt-4o which supports web search
    const requestBody: Record<string, unknown> = {
      model: 'gpt-5-mini', // GPT-5 Mini supports web_search tool with 400K context
      tools,
      input: prompt,
      stream: true,
    }

    console.log('🔧 Full request body:', JSON.stringify(requestBody, null, 2))

    langsmithRun = await startLangSmithRun({
      name: 'prompt_node_web_search',
      runType: 'tool',
      inputs: requestBody,
      metadata: {
        feature: 'web_search',
        userId: request?.userId,
        canvasId: request?.canvasId,
        nodeId: request?.nodeId
      },
      tags: ['flowsurf', 'prompt-node', 'web-search']
    })

    const response = await openai.responses.create(requestBody)

    console.log('✅ Response object received, type:', typeof response)
    console.log('✅ Starting to iterate through stream...')

    // Process streaming response
    let chunkCount = 0
    const stream = response as unknown as AsyncIterable<ResponseStreamChunk>
    for await (const chunk of stream) {
      chunkCount++
      console.log(`📦 Chunk #${chunkCount} type:`, chunk.type)

      // Handle different chunk types from Responses API

      // 1. Handle text delta chunks (streaming text)
      if (chunk.type === 'response.output_text.delta' && chunk.delta) {
        console.log(`✍️ Text delta: "${chunk.delta}"`)
        aggregatedResponse += chunk.delta

        if (onChunk) {
          onChunk({
            type: 'content',
            content: chunk.delta
          })
        }
      }

      // 2. Handle completed text
      if (chunk.type === 'response.output_text.done' && chunk.text) {
        console.log(`✅ Text complete, length: ${chunk.text.length}`)
        // Final text is in chunk.text, but we've already streamed it via deltas
      }

      // 3. Handle web search calls (if they appear)
      if (chunk.type === 'web_search_call' ||
        (chunk.item && chunk.item.type === 'web_search_call')) {
        console.log('🌐 Web search action detected')

        const action = chunk.action || chunk.item?.action
        if (action && onChunk) {
          const actionType: WebSearchActionType =
            action.type === 'open_page' || action.type === 'find_in_page'
              ? action.type
              : 'search'
          onChunk({
            type: 'search',
            search: {
              type: actionType,
              query: action.query,
              domains: action.domains,
              sources: action.sources?.map((source) => ({
                url: source.url ?? '',
                title: source.title ?? '',
                snippet: source.snippet
              }))
            }
          })
        }
      }

      // 4. Handle completed response with citations
      if (chunk.type === 'response.completed' && chunk.response?.output) {
        console.log('🏁 Response completed')
        if (chunk.response.usage) {
          usageSummary = chunk.response.usage
        }

        for (const outputItem of chunk.response.output) {
          if (outputItem.type === 'message' && outputItem.content) {
            for (const content of outputItem.content) {
              if (content.annotations && content.annotations.length > 0) {
                console.log(`📚 Found ${content.annotations.length} annotations/citations`)

                const citations: WebSearchSource[] = content.annotations
                  .filter((ann): ann is ResponseContentAnnotation => ann.type === 'url_citation')
                  .map((ann) => ({
                    url: ann.url ?? '',
                    title: ann.title ?? ''
                  }))

                if (citations.length > 0 && onChunk) {
                  onChunk({
                    type: 'sources',
                    sources: citations
                  })
                }
              }
            }
          }
        }
      }
    }

    console.log(`✅ Stream complete. Total chunks received: ${chunkCount}`)

    // Signal completion
    if (onChunk) {
      onChunk({ type: 'done' })
    }

    // Track PostHog LLM analytics
    const latency = (Date.now() - startTime) / 1000
    const inputTokens = usageSummary?.prompt_tokens || 0
    const outputTokens = usageSummary?.completion_tokens || 0
    // const totalTokens = usageSummary?.total_tokens || 0

    // Calculate cost (gpt-5-mini: $0.15/$0.60 per 1M tokens)
    const costPerMillion = { input: 0.15, output: 0.60 }
    const totalCost = (inputTokens * costPerMillion.input + outputTokens * costPerMillion.output) / 1_000_000

    await captureAIGeneration({
      $ai_model: 'gpt-5-mini',
      $ai_latency: latency,
      $ai_input_tokens: inputTokens,
      $ai_output_tokens: outputTokens,
      $ai_total_cost_usd: totalCost,
      $ai_output_choices: [aggregatedResponse.substring(0, 200)],
      user_id: request?.userId,
      trace_id: request?.nodeId,
      canvas_id: request?.canvasId,
      node_id: request?.nodeId,
      mode: 'web_search',
      metadata: {
        has_context: Boolean(request?.context),
        prompt_preview: prompt.substring(0, 100)
      }
    }, request?.userId)

    await finishLangSmithRun({
      runId: langsmithRun?.runId ?? null,
      outputs: { response: aggregatedResponse },
      usage: usageSummary
        ? {
          prompt_tokens: usageSummary.prompt_tokens ?? 0,
          completion_tokens: usageSummary.completion_tokens ?? 0,
          total_tokens: usageSummary.total_tokens ?? 0
        }
        : undefined,
      latencyMs: langsmithRun ? Date.now() - langsmithRun.startedAt : undefined
    })

    if (request?.userId && request?.canvasId) {
      await usageAnalytics.recordPromptUsage({
        userId: request.userId,
        canvasId: request.canvasId,
        chatNodeId: request.nodeId,
        feature: 'web_search',
        operation: 'responses_api',
        model: 'gpt-5-mini',
        prompt,
        response: aggregatedResponse,
        usage: usageSummary,
        metadata: {
          mode: request.mode,
          nodeId: request.nodeId,
          has_context: Boolean(request.context)
        }
      })
    }
  } catch (error) {
    await finishLangSmithRun({
      runId: langsmithRun?.runId ?? null,
      error,
      latencyMs: langsmithRun ? Date.now() - langsmithRun.startedAt : undefined
    })
    console.error('❌ Web search error:', error)
    console.error('❌ Error stack:', error instanceof Error ? error.stack : 'No stack trace')
    if (onChunk) {
      onChunk({
        type: 'error',
        error: error instanceof Error ? error.message : 'Web search failed'
      })
    }
    throw error
  }
}

/**
 * Execute a general prompt using OpenAI (without web search)
 * 
 * @param prompt - User's prompt
 * @param systemPrompt - Optional system prompt for context
 * @param onChunk - Streaming callback for real-time updates
 */
export async function executeGeneralPrompt(
  prompt: string,
  systemPrompt?: string,
  onChunk?: (chunk: StreamChunk) => void,
  request?: PromptExecuteRequest
): Promise<void> {
  let langsmithRun: RunHandle | null = null
  try {
    const messages: ChatCompletionMessageParam[] = []

    if (systemPrompt) {
      messages.push({
        role: 'system',
        content: systemPrompt
      })
    }

    messages.push({
      role: 'user',
      content: prompt
    })

    const traceId = `trace-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const startTime = Date.now()

    langsmithRun = await startLangSmithRun({
      name: 'prompt_node_general',
      runType: 'llm',
      inputs: { model: 'gpt-5-mini', messages },
      metadata: {
        feature: 'prompt_node',
        mode: request?.mode,
        userId: request?.userId,
        canvasId: request?.canvasId,
        nodeId: request?.nodeId
      },
      tags: ['flowsurf', 'prompt-node']
    })

    const response = await openai.chat.completions.create({
      model: 'gpt-5-mini',
      messages,
      stream: true,
    })

    let streamedUsage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined
    let fullResponse = ''

    for await (const chunk of response) {
      // usage is optionally present on the chunk in newer OpenAI SDK versions
      const usageDetails = (chunk as { usage?: Record<string, unknown> })?.usage
      if (usageDetails) {
        streamedUsage = usageDetails
      }

      const delta = chunk.choices[0]?.delta
      if (delta?.content) {
        fullResponse += delta.content
        if (onChunk) {
          onChunk({
            type: 'content',
            content: delta.content
          })
        }
      }
    }

    // Signal completion
    if (onChunk) {
      onChunk({ type: 'done' })
    }

    const latency = Date.now() - startTime
    const inputTokens = streamedUsage?.prompt_tokens || Math.ceil(prompt.length / 4)
    const outputTokens = streamedUsage?.completion_tokens || Math.ceil(fullResponse.length / 4)
    const cost = (inputTokens * 0.25 + outputTokens * 2.00) / 1_000_000

    // Capture to PostHog
    try {
      if (request?.userId) {
        await captureAIGeneration({
          $ai_model: 'gpt-5-mini',
          $ai_input_tokens: inputTokens,
          $ai_output_tokens: outputTokens,
          $ai_latency: latency,
          $ai_total_cost_usd: cost,
          user_id: request.userId,
          trace_id: traceId,
          mode: 'web-search-prompt'
        }, request.userId)
      }
    } catch (error) {
      console.error('[WebSearchPrompt] Failed to capture event:', error)
    }

    const usageCounts = usageAnalytics.calculateChatUsage({
      model: 'gpt-5-mini',
      messages: messages as Array<{ role: string; content: string | Array<unknown> }>,
      assistantMessage: fullResponse,
      usage: streamedUsage
    })

    await finishLangSmithRun({
      runId: langsmithRun?.runId ?? null,
      outputs: { response: fullResponse },
      usage: {
        prompt_tokens: usageCounts.promptTokens,
        completion_tokens: usageCounts.completionTokens,
        total_tokens: usageCounts.totalTokens,
        cost_usd: usageCounts.costUsd
      },
      latencyMs: langsmithRun ? Date.now() - langsmithRun.startedAt : undefined
    })

    if (request?.userId && request?.canvasId) {
      await usageAnalytics.recordPromptUsage({
        userId: request.userId,
        canvasId: request.canvasId,
        chatNodeId: request.nodeId,
        feature: 'prompt_node',
        operation: 'chat_completion',
        model: 'gpt-5-mini',
        prompt,
        response: fullResponse,
        usage: streamedUsage,
        metadata: {
          mode: request.mode,
          has_context: Boolean(request.context),
          nodeId: request.nodeId
        }
      })
    }
  } catch (error) {
    await finishLangSmithRun({
      runId: langsmithRun?.runId ?? null,
      error,
      latencyMs: langsmithRun ? Date.now() - langsmithRun.startedAt : undefined
    })
    console.error('General prompt error:', error)
    if (onChunk) {
      onChunk({
        type: 'error',
        error: error instanceof Error ? error.message : 'Prompt execution failed'
      })
    }
    throw error
  }
}

/**
 * Execute a prompt with mode-specific configuration
 * Routes to appropriate execution method based on mode
 * 
 * @param request - Prompt execution request with mode and configuration
 * @param onChunk - Streaming callback for real-time updates
 */
export async function executePrompt(
  request: PromptExecuteRequest,
  onChunk?: (chunk: StreamChunk) => void
): Promise<void> {
  const { prompt, mode, webSearchConfig, context } = request

  // Build enhanced prompt with context if available
  let enhancedPrompt = prompt

  if (context && context.trim().length > 0) {
    console.log('📚 Context provided, length:', context.length)
    enhancedPrompt = `${context}\n\n--- User Request ---\n${prompt}`
    console.log('✨ Enhanced prompt with context')
  }

  // Get system prompt based on mode
  const systemPrompts: Record<string, string> = {
    code_generation: 'You are an expert programmer. Provide clear, well-commented code with explanations. Follow best practices and consider edge cases. If context from connected nodes is provided, use it to inform your response.',
    data_analysis: 'You are a data analyst. Provide insights, identify patterns, and explain findings clearly. Use statistical reasoning when appropriate. If context from connected nodes is provided, analyze it along with the user query.',
    document_summary: 'You are a document summarization expert. Provide concise, accurate summaries that capture key points and main ideas. If context from connected nodes is provided, incorporate it into your summary.',
    translation: 'You are a professional translator. Provide accurate, natural translations that preserve meaning and context. If context from connected nodes is provided, consider it for better translation accuracy.',
    writing: 'You are a professional writer. Provide clear, engaging content tailored to the requested style and audience. If context from connected nodes is provided, use it to enhance your writing.',
    general: 'You are a helpful AI assistant. Provide accurate, thoughtful responses. If context from connected nodes is provided, use it to give more informed and contextual answers.',
  }

  // Route based on mode
  if (mode === 'web_search') {
    await executeWebSearch(enhancedPrompt, webSearchConfig || {}, onChunk, request)
  } else {
    const systemPrompt = systemPrompts[mode] || systemPrompts.general
    await executeGeneralPrompt(enhancedPrompt, systemPrompt, onChunk, request)
  }
}
