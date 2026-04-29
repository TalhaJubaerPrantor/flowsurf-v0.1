/**
 * PostHog Client Wrapper
 * 
 * Unified PostHog client for LLM analytics tracking across FlowSurf
 * Handles initialization and event capture for:
 * - AI generation events (chat completions)
 * - AI embedding events
 * - Custom application events
 * 
 * Works with both Node.js and browser environments
 */

import { PostHog } from 'posthog-node'

/**
 * PostHog client configuration
 */
const API_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.POSTHOG_API_KEY || 'phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh'
const API_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || process.env.POSTHOG_HOST || 'https://us.i.posthog.com'

/**
 * Initialize PostHog client (server-side with posthog-node)
 */
let posthog: PostHog | null = null

export function initializePostHog(): PostHog {
  if (!posthog) {
    try {
      posthog = new PostHog(API_KEY, {
        host: API_HOST,
        disabled: !API_KEY || API_KEY === 'phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh'
      })
      console.log('[PostHog] Initialized successfully')
    } catch (error) {
      console.error('[PostHog] Initialization error:', error)
      posthog = createMockPostHog()
    }
  }

  return posthog
}

/**
 * Get or initialize PostHog client
 */
export function getPostHogClient(): PostHog {
  if (!posthog) {
    initializePostHog()
  }
  return posthog || createMockPostHog()
}

/**
 * AI Generation Event Properties
 * Captures chat completions, web search, prompt execution
 */
export interface AIGenerationProperties {
  // Providers
  $ai_provider?: string // 'openai', 'anthropic', etc

  // Core properties
  $ai_model: string // e.g., 'gpt-5-mini'
  $ai_latency?: number // seconds
  $ai_input_tokens?: number
  $ai_output_tokens?: number
  $ai_total_cost_usd?: number

  // Enhanced Input/Output mapping
  $ai_input?: string | Array<{ role: string; content: string }>
  $ai_output_choices?: string[]
  $ai_tools?: string[]

  // Traceability (Official PostHog names)
  $ai_trace_id?: string
  $ai_session_id?: string

  // FlowSurf custom properties (maintained for backward compatibility/filtering)
  user_id?: string
  trace_id?: string
  session_id?: string
  canvas_id?: string
  node_id?: string
  mode?: string
  document_id?: string

  // Metadata
  metadata?: Record<string, any>
}

/**
 * AI Embedding Event Properties
 * Captures embedding generation
 */
export interface AIEmbeddingProperties {
  // Required OpenAI properties
  $ai_model: string // e.g., 'text-embedding-3-large'
  $ai_latency?: number // seconds
  $ai_input_tokens?: number
  $ai_total_cost_usd?: number

  // Optional OpenAI properties
  $ai_input?: string | string[]

  // Custom properties for FlowSurf
  user_id?: string
  trace_id?: string
  session_id?: string
  document_id?: string
  embedding_dimension?: number
  batch_size?: number
  mode?: string

  // Metadata
  metadata?: Record<string, any>
}

/**
 * Capture an AI generation event
 * Used for chat completions, web search, prompt execution
 */
export async function captureAIGeneration(
  properties: AIGenerationProperties,
  distinctId?: string
): Promise<void> {
  try {
    const client = getPostHogClient()

    const userId = distinctId || properties.user_id || 'anonymous'

    // Map properties to PostHog's required $ai_ format
    const eventProperties = {
      // Required Core properties
      $ai_model: properties.$ai_model,
      $ai_provider: properties.$ai_provider || 'openai',
      $ai_latency: properties.$ai_latency, // should be in seconds
      $ai_input_tokens: properties.$ai_input_tokens,
      $ai_output_tokens: properties.$ai_output_tokens,
      $ai_total_cost_usd: properties.$ai_total_cost_usd,

      // Enhanced Input/Output properties
      $ai_input: properties.$ai_input, // Can be string or Array of messages
      $ai_output_choices: properties.$ai_output_choices,
      $ai_tools: properties.$ai_tools,

      // Traceability
      $ai_trace_id: properties.trace_id,
      $ai_session_id: properties.session_id,

      // Custom attributes for FlowSurf environment
      canvas_id: properties.canvas_id,
      node_id: properties.node_id,
      mode: properties.mode,
      document_id: properties.document_id,

      // Custom metadata
      ...(properties.metadata && properties.metadata)
    }

    // Remove undefined properties
    Object.keys(eventProperties).forEach(key => {
      const val = (eventProperties as any)[key];
      if (val === undefined) {
        delete (eventProperties as any)[key]
      }
    })

    client.capture({
      distinctId: userId,
      event: '$ai_generation',
      properties: eventProperties
    })

    console.log('[PostHog] AI Generation event captured:', {
      model: properties.$ai_model,
      userId,
      traceId: properties.trace_id,
      cost: properties.$ai_total_cost_usd
    })
  } catch (error) {
    console.error('[PostHog] Failed to capture AI generation event:', error)
  }
}

/**
 * Capture an AI embedding event
 * Used for vector embedding generation
 */
export async function captureAIEmbedding(
  properties: AIEmbeddingProperties,
  distinctId?: string
): Promise<void> {
  try {
    const client = getPostHogClient()

    const userId = distinctId || properties.user_id || 'anonymous'

    const eventProperties = {
      // Core properties
      $ai_model: properties.$ai_model,
      $ai_latency: properties.$ai_latency,
      $ai_input_tokens: properties.$ai_input_tokens,
      $ai_total_cost_usd: properties.$ai_total_cost_usd,

      // Optional
      ...(properties.$ai_input && { $ai_input: properties.$ai_input }),

      // FlowSurf custom properties
      ...(properties.trace_id && { trace_id: properties.trace_id }),
      ...(properties.session_id && { session_id: properties.session_id }),
      ...(properties.document_id && { document_id: properties.document_id }),
      ...(properties.embedding_dimension && { embedding_dimension: properties.embedding_dimension }),
      ...(properties.batch_size && { batch_size: properties.batch_size }),
      ...(properties.mode && { mode: properties.mode }),

      // Custom metadata
      ...(properties.metadata && properties.metadata)
    }

    // Remove undefined properties
    Object.keys(eventProperties).forEach(key => {
      if (eventProperties[key as keyof typeof eventProperties] === undefined) {
        delete eventProperties[key as keyof typeof eventProperties]
      }
    })

    client.capture({
      distinctId: userId,
      event: '$ai_embedding',
      properties: eventProperties
    })

    console.log('[PostHog] AI Embedding event captured:', {
      model: properties.$ai_model,
      userId,
      cost: properties.$ai_total_cost_usd
    })
  } catch (error) {
    console.error('[PostHog] Failed to capture AI embedding event:', error)
  }
}

/**
 * Capture custom application event
 */
export function captureEvent(
  event: string,
  properties?: Record<string, any>,
  distinctId?: string
): void {
  try {
    const client = getPostHogClient()
    const userId = distinctId || 'anonymous'

    client.capture({
      distinctId: userId,
      event: event,
      properties: properties || {}
    })

    console.log('[PostHog] Event captured:', event)
  } catch (error) {
    console.error('[PostHog] Failed to capture event:', error)
  }
}

/**
 * Identify user
 */
export function identifyUser(userId: string, properties?: Record<string, any>): void {
  try {
    const client = getPostHogClient()

    client.identify({
      distinctId: userId,
      properties: properties || {}
    })

    console.log('[PostHog] User identified:', userId)
  } catch (error) {
    console.error('[PostHog] Failed to identify user:', error)
  }
}

/**
 * Set group properties (not available in posthog-node)
 * For future use if group tracking is needed
 */
export function setGroup(groupType: string, groupId: string, _properties?: Record<string, any>): void {
  console.log('[PostHog] Group tracking not available in posthog-node:', groupType, groupId)
}

/**
 * Shutdown PostHog client
 */
export async function shutdownPostHog(): Promise<void> {
  try {
    if (posthog) {
      await posthog.shutdown()
      console.log('[PostHog] Client shutdown')
    }
  } catch (error) {
    console.error('[PostHog] Failed to shutdown:', error)
  }
}

/**
 * Mock PostHog client for testing/SSR
 */
function createMockPostHog(): PostHog {
  return {
    capture: () => { },
    identify: () => { },
    group: () => { },
    reset: () => { },
    // Add other methods as needed
  } as unknown as PostHog
}

// Initialize on import (for client-side)
if (typeof window !== 'undefined') {
  initializePostHog()
}
