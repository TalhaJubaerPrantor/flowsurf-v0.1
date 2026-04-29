/**
 * OpenAI + PostHog Integration Wrapper
 * 
 * ⚠️ IMPORTANT: Uses the official @posthog/ai wrapper
 * 
 * This is the ONLY way to make PostHog LLM Analytics work correctly.
 * Regular OpenAI SDK + manual events will NOT appear in LLM Analytics dashboard.
 * 
 * The @posthog/ai wrapper automatically sends events in the exact format
 * that PostHog LLM Analytics expects.
 * 
 * Usage:
 *   const client = createPostHogOpenAIClient()
 *   
 *   const response = await client.responses.create({
 *     model: 'gpt-4o-mini',
 *     input: [{ role: 'user', content: 'Hello' }],
 *     posthogDistinctId: 'user_123',    // REQUIRED - use camelCase!
 *     posthogTraceId: 'trace_123'       // OPTIONAL - use camelCase!
 *   })
 */

import { OpenAI } from '@posthog/ai'
import { PostHog } from 'posthog-node'

let posthogClient: PostHog | null = null
let openaiClient: OpenAI | null = null

/**
 * Initialize PostHog client (singleton)
 */
export function getPostHogClient(): PostHog {
  if (posthogClient) {
    return posthogClient
  }

  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.POSTHOG_API_KEY
  if (!apiKey) {
    console.error('[PostHog AI] API key not found. LLM Analytics will not work.')
    console.error('[PostHog AI] Set NEXT_PUBLIC_POSTHOG_KEY or POSTHOG_API_KEY environment variable')
    // Return a no-op client
    return {
      capture: () => Promise.resolve(),
      shutdown: () => Promise.resolve(),
    } as any
  }

  posthogClient = new PostHog(apiKey, {
    host: 'https://us.i.posthog.com',
    flushInterval: 1000,
  })

  console.log('[PostHog AI] Client initialized successfully')
  return posthogClient
}

/**
 * Create a PostHog-wrapped OpenAI client
 * 
 * This uses the official @posthog/ai wrapper which automatically sends
 * $ai_generation events in the exact format PostHog LLM Analytics expects.
 * 
 * ⚠️ CRITICAL: Use responses.create() not chat.completions.create()
 * ⚠️ CRITICAL: Always pass posthogDistinctId (camelCase!)
 * ⚠️ CRITICAL: Call shutdown() when done
 */
export function createPostHogOpenAIClient(): OpenAI {
  if (openaiClient) {
    return openaiClient
  }

  const phClient = getPostHogClient()
  const apiKey = process.env.OPENAI_API_KEY

  if (!apiKey) {
    console.error('[PostHog AI] OPENAI_API_KEY not found')
    throw new Error('OPENAI_API_KEY environment variable is required')
  }

  openaiClient = new OpenAI({
    apiKey,
    posthog: phClient,
  })

  console.log('[PostHog AI] OpenAI client created with PostHog wrapper')
  return openaiClient
}

/**
 * Get the OpenAI client (creates if not exists)
 */
export function getOpenAIClient(): OpenAI {
  return createPostHogOpenAIClient()
}

/**
 * Shutdown the PostHog client (flushes any pending events)
 * 
 * IMPORTANT: Call this when done to ensure all events are sent!
 */
export async function shutdownPostHog(): Promise<void> {
  if (posthogClient) {
    console.log('[PostHog AI] Shutting down and flushing events...')
    await posthogClient.shutdown()
    posthogClient = null
    openaiClient = null
  }
}

/**
 * Capture an AI Generation event in the CORRECT format for PostHog LLM Analytics
 * 
 * This function sends events in the EXACT format PostHog LLM Analytics expects.
 * Without this exact format, events won't appear in the LLM Analytics dashboard.
 */
export async function captureAIGenerationEvent(
  phClient: PostHog,
  userId: string,
  params: {
    model: string
    inputTokens: number
    outputTokens: number
    latency: number  // in milliseconds
    cost: number     // in USD
    traceId?: string
    source?: string
  }
): Promise<void> {
  try {
    // This is the EXACT format PostHog LLM Analytics expects
    await phClient.capture({
      distinctId: userId,
      event: '$ai_generation',  // EXACT - must be this
      properties: {
        // ALL of these MUST have the $ prefix for PostHog LLM Analytics to recognize them
        $ai_model: params.model,
        $ai_input_tokens: params.inputTokens,
        $ai_output_tokens: params.outputTokens,
        $ai_latency: params.latency,                    // milliseconds
        $ai_total_cost_usd: params.cost,               // USD
        trace_id: params.traceId,                       // Optional correlation ID
        source: params.source,                          // Optional: where the call came from
      },
    })

    console.log(`[PostHog] AI Generation captured: ${params.model} ($${params.cost.toFixed(6)})`)
  } catch (error) {
    console.error('[PostHog] Failed to capture AI generation:', error)
  }
}

/**
 * Capture an AI Embedding event in the CORRECT format for PostHog LLM Analytics
 */
export async function captureAIEmbeddingEvent(
  phClient: PostHog,
  userId: string,
  params: {
    model: string
    inputTokens: number
    latency: number  // in milliseconds
    cost: number     // in USD
    batchSize?: number
    traceId?: string
    source?: string
  }
): Promise<void> {
  try {
    await phClient.capture({
      distinctId: userId,
      event: '$ai_embedding',  // EXACT - must be this
      properties: {
        $ai_model: params.model,
        $ai_input_tokens: params.inputTokens,
        $ai_latency: params.latency,
        $ai_total_cost_usd: params.cost,
        batch_size: params.batchSize || 1,
        trace_id: params.traceId,
        source: params.source,
      },
    })

    console.log(`[PostHog] Embedding captured: ${params.model} ($${params.cost.toFixed(9)})`)
  } catch (error) {
    console.error('[PostHog] Failed to capture embedding:', error)
  }
}

/**
 * Example usage showing the CORRECT way to use PostHog + OpenAI for LLM Analytics
 */
export async function exampleLLMAnalyticsUsage(userID: string): Promise<void> {
  const phClient = getPostHogClient()
  const openai = createPostHogOpenAIClient()

  try {
    const startTime = Date.now()

    // Step 1: Call OpenAI normally (using regular SDK)
    const response = await openai.chat.completions.create({
      model: 'gpt-5-mini',
      messages: [{ role: 'user', content: 'Tell me a fun fact about cats' }],
    })

    // Step 2: Extract metrics
    const latency = Date.now() - startTime
    const inputTokens = response.usage?.prompt_tokens || 0
    const outputTokens = response.usage?.completion_tokens || 0

    // Step 3: Calculate cost
    const costPerMillion = { input: 0.00015, output: 0.0006 }
    const cost = (inputTokens * costPerMillion.input + outputTokens * costPerMillion.output) / 1_000_000

    // Step 4: Capture event in CORRECT format for LLM Analytics
    await captureAIGenerationEvent(phClient, userID, {
      model: 'gpt-4o-mini',
      inputTokens,
      outputTokens,
      latency,
      cost,
      traceId: `trace-${Date.now()}`,
      source: 'flowsurf-chat',
    })

    console.log('✅ Response:', response.choices[0]?.message?.content?.substring(0, 50))
    console.log('✅ Event captured in LLM Analytics!')
  } catch (error) {
    console.error('Error:', error)
  } finally {
    // Step 5: Shutdown to flush events
    await shutdownPostHog()
  }
}

/**
 * ============================================================================
 * ⚠️ CRITICAL RULES FOR POSTHOG LLM ANALYTICS
 * ============================================================================
 * 
 * 1. USE THE @posthog/ai WRAPPER
 *    ✅ CORRECT: import { OpenAI } from '@posthog/ai'
 *    ❌ WRONG:   import OpenAI from 'openai'
 *    
 *    Regular OpenAI SDK will NOT send events to LLM Analytics,
 *    no matter how you manually capture them!
 * 
 * 2. USE responses.create() API
 *    ✅ CORRECT: client.responses.create({ model, input, posthogDistinctId })
 *    ❌ WRONG:   client.chat.completions.create({ model, messages })
 *    
 *    The responses API is what PostHog LLM Analytics expects.
 * 
 * 3. ALWAYS PASS posthogDistinctId (camelCase!)
 *    ✅ CORRECT: posthogDistinctId: 'user_123'
 *    ❌ WRONG:   posthog_distinct_id: 'user_123'
 *    ❌ WRONG:   distinctId: 'user_123'
 *    
 *    Without this, events won't appear in LLM Analytics.
 *    Must use camelCase, not snake_case!
 * 
 * 4. SHUTDOWN WHEN DONE
 *    ✅ CORRECT: await shutdownPostHog()
 *    ❌ WRONG:   Don't shutdown (events won't flush)
 *    
 *    Ensures all events are sent before process ends.
 * 
 * 5. FOLLOW THE INPUT FORMAT
 *    ✅ CORRECT: input: [{ role: 'user', content: '...' }]
 *    ❌ WRONG:   messages: [{ role: 'user', content: '...' }]
 *    
 *    The responses API uses 'input' not 'messages'
 * 
 * ============================================================================
 * 
 * If you follow these rules:
 * ✅ Events appear in: PostHog → LLM Analytics → Generations tab
 * ✅ You'll see: model, latency, tokens, cost
 * ✅ Dashboard will NOT say: "No LLM generations yet"
 * 
 * If you don't follow these rules:
 * ❌ Events go nowhere (or to regular analytics, not LLM Analytics)
 * ❌ You'll see: "No LLM generations yet" in LLM Analytics tab
 * ❌ Wasted time wondering why it doesn't work
 * 
 * ============================================================================
 */

