import { createServiceRoleClient } from '@/lib/supabase/server'
import { getTokenCounter, type SupportedModel } from '@/lib/services/memory/token-counter'

export type UsageFeature =
  | 'chat'
  | 'doc_upload'
  | 'prompt_node'
  | 'web_search'
  | 'memory_enrichment'
  | 'system'

export type UsageOperation = 'chat_completion' | 'embedding' | 'responses_api'

export interface UsageCounts {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  costUsd: number
}

interface PersistUsageParams {
  userId: string
  canvasId: string
  chatNodeId?: string
  feature: UsageFeature
  operation: UsageOperation
  model: string
  usage: UsageCounts
  metadata?: Record<string, unknown>
  attachToLatestAssistantTurn?: boolean
  assistantContent?: string
}

interface ChatUsageParams {
  userId: string
  canvasId: string
  chatNodeId: string
  model: string
  messages: Array<{ role: string; content: string | Array<unknown> }>
  assistantMessage: string
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
  metadata?: Record<string, unknown>
}

interface EmbeddingUsageParams {
  userId: string
  canvasId: string
  nodeId: string
  model: string
  tokensUsed: number
  batchSize: number
  metadata?: Record<string, unknown>
}

const DEFAULT_PRICING = {
  'gpt-5-mini': { input: 0.0006, output: 0.0008 },
  'gpt-4o': { input: 0.005, output: 0.015 },
  'gpt-4o-mini': { input: 0.0003, output: 0.0006 },
  'text-embedding-3-small': { input: 0.00002 },
  'text-embedding-3-large': { input: 0.00013 }
}

function envNumber(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : fallback
}

class UsageAnalytics {
  private cache = new Map<string, number>()

  calculateChatUsage(params: {
    model: string
    messages: Array<{ role: string; content: string | Array<unknown> }>
    assistantMessage: string
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
  }): UsageCounts {
    return this.normalizeUsageCounts(
      params.model,
      params.usage,
      () => this.estimateChatUsage(
        params.messages,
        params.assistantMessage,
        params.model as SupportedModel
      )
    )
  }

  async recordChatCompletion(params: ChatUsageParams): Promise<UsageCounts> {
    const usageCounts = this.calculateChatUsage({
      model: params.model,
      messages: params.messages,
      assistantMessage: params.assistantMessage,
      usage: params.usage
    })

    await this.persistUsage({
      userId: params.userId,
      canvasId: params.canvasId,
      chatNodeId: params.chatNodeId,
      feature: 'chat',
      operation: 'chat_completion',
      model: params.model,
      usage: usageCounts,
      metadata: params.metadata,
      attachToLatestAssistantTurn: true,
      assistantContent: params.assistantMessage
    })

    return usageCounts
  }

  async persistChatUsageSnapshot(params: {
    userId: string
    canvasId: string
    chatNodeId: string
    model: string
    usage: UsageCounts
    metadata?: Record<string, unknown>
    assistantMessage: string
  }): Promise<void> {
    await this.persistUsage({
      userId: params.userId,
      canvasId: params.canvasId,
      chatNodeId: params.chatNodeId,
      feature: 'chat',
      operation: 'chat_completion',
      model: params.model,
      usage: params.usage,
      metadata: params.metadata,
      attachToLatestAssistantTurn: true,
      assistantContent: params.assistantMessage
    })
  }

  async recordEmbeddingUsage(params: EmbeddingUsageParams): Promise<UsageCounts> {
    const tokens = Math.max(params.tokensUsed, 0)
    const usageCounts: UsageCounts = {
      promptTokens: tokens,
      completionTokens: 0,
      totalTokens: tokens,
      costUsd: this.computeCost(params.model, tokens, 0)
    }

    await this.persistUsage({
      userId: params.userId,
      canvasId: params.canvasId,
      feature: 'doc_upload',
      operation: 'embedding',
      model: params.model,
      usage: usageCounts,
      metadata: {
        nodeId: params.nodeId,
        batchSize: params.batchSize,
        ...(params.metadata ?? {})
      },
      assistantContent: `Usage log for document node ${params.nodeId}`
    })

    return usageCounts
  }

  async recordPromptUsage(options: {
    userId?: string
    canvasId?: string
    chatNodeId?: string
    feature: UsageFeature
    operation: UsageOperation
    model: string
    prompt: string
    response: string
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
    metadata?: Record<string, unknown>
  }): Promise<UsageCounts | null> {
    if (!options.userId || !options.canvasId) {
      return null
    }

    const usageCounts = this.normalizeUsageCounts(
      options.model,
      options.usage,
      () => this.estimateChatUsage(
        [
          { role: 'system', content: '' },
          { role: 'user', content: options.prompt }
        ],
        options.response,
        options.model as SupportedModel
      )
    )

    await this.persistUsage({
      userId: options.userId,
      canvasId: options.canvasId,
      chatNodeId: options.chatNodeId,
      feature: options.feature,
      operation: options.operation,
      model: options.model,
      usage: usageCounts,
      metadata: options.metadata,
      assistantContent: options.response || 'Prompt node usage'
    })

    return usageCounts
  }

  private estimateChatUsage(
    messages: Array<{ role: string; content: string | Array<unknown> }>,
    assistantMessage: string,
    model: SupportedModel
  ): UsageCounts {
    const tokenCounter = getTokenCounter(model)
    const normalizedMessages = messages.map((msg) => ({
      role: msg.role,
      content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content)
    }))

    const promptTokens = tokenCounter.countConversation(normalizedMessages)
    const completionTokens = tokenCounter.countText(assistantMessage || '')
    const totalTokens = promptTokens + completionTokens

    return {
      promptTokens,
      completionTokens,
      totalTokens,
      costUsd: this.computeCost(model, promptTokens, completionTokens)
    }
  }

  private normalizeUsageCounts(
    model: string,
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number },
    fallback?: () => UsageCounts
  ): UsageCounts {
    if (usage && (usage.prompt_tokens || usage.total_tokens)) {
      const promptTokens = usage.prompt_tokens ?? 0
      const completionTokens = usage.completion_tokens ?? 0
      const totalTokens = usage.total_tokens ?? promptTokens + completionTokens

      return {
        promptTokens,
        completionTokens,
        totalTokens,
        costUsd: this.computeCost(model, promptTokens, completionTokens)
      }
    }

    if (fallback) {
      return fallback()
    }

    return {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costUsd: 0
    }
  }

  private computeCost(model: string, promptTokens: number, completionTokens: number): number {
    const inputPrice = this.getModelPrice(model, 'input')
    const outputPrice = this.getModelPrice(model, 'output')
    const cost =
      (promptTokens / 1000) * inputPrice +
      (completionTokens / 1000) * outputPrice
    return Number(cost.toFixed(6))
  }

  private getModelPrice(model: string, direction: 'input' | 'output'): number {
    const cacheKey = `${model}-${direction}`
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!
    }

    const envName = `AI_PRICE_${model.replace(/[-.]/g, '_').toUpperCase()}_${direction === 'input' ? 'INPUT' : 'OUTPUT'}_USD_PER_1K`

    // Get pricing from DEFAULT_PRICING with proper type safety
    const modelPricing = DEFAULT_PRICING[model as keyof typeof DEFAULT_PRICING]
    const modelPrice = modelPricing?.[direction as keyof typeof modelPricing] as number | undefined

    // Fallback to gpt-5-mini pricing
    const fallbackPricing = DEFAULT_PRICING['gpt-5-mini']
    const fallback = modelPrice ?? (fallbackPricing[direction as keyof typeof fallbackPricing] as number | undefined) ?? 0

    const price = envNumber(envName, fallback)
    this.cache.set(cacheKey, price)
    return price
  }

  private async persistUsage(params: PersistUsageParams): Promise<void> {
    try {
      const supabase = createServiceRoleClient()
      const usagePayload = {
        feature: params.feature,
        operation: params.operation,
        provider: 'openai',
        model: params.model,
        prompt_tokens: params.usage.promptTokens,
        completion_tokens: params.usage.completionTokens,
        total_tokens: params.usage.totalTokens,
        cost_usd: params.usage.costUsd,
        recorded_at: new Date().toISOString()
      }

      const usageMetadata = {
        ...(params.metadata ?? {}),
        usage: usagePayload
      }

      if (params.attachToLatestAssistantTurn && params.chatNodeId) {
        const { data: latestTurn, error: selectError } = await supabase
          .from('conversation_turns')
          .select('id, metadata')
          .eq('user_id', params.userId)
          .eq('canvas_id', params.canvasId)
          .eq('chat_node_id', params.chatNodeId)
          .eq('role', 'assistant')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (!selectError && latestTurn?.id) {
          const mergedMetadata = {
            ...(latestTurn.metadata ?? {}),
            ...usageMetadata
          }

          await supabase
            .from('conversation_turns')
            .update({ metadata: mergedMetadata })
            .eq('id', latestTurn.id)
          return
        }
      }

      await supabase.from('conversation_turns').insert({
        user_id: params.userId,
        canvas_id: params.canvasId,
        chat_node_id: params.chatNodeId ?? null,
        role: params.attachToLatestAssistantTurn ? 'assistant' : 'system',
        content_raw: params.assistantContent || `Usage log for ${params.feature}`,
        content_clean: params.assistantContent || `Usage log for ${params.feature}`,
        summary: (params.assistantContent || `Usage log for ${params.feature}`).slice(0, 240),
        intent: 'General',
        importance: 0,
        metadata: usageMetadata
      })
    } catch (error) {
      console.warn('Failed to persist usage analytics:', error)
    }
  }
}

export const usageAnalytics = new UsageAnalytics()
