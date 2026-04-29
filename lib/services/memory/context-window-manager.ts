/**
 * Context Window Manager - Optimized for Large PDF RAG (400K Context)
 * 
 * Specialized for GPT-4o Mini with 400K context window
 * Inspired by NanoChat's chat_web.py (lines 100-250, conversation validation)
 * Orchestrates token counting, importance scoring, and smart truncation
 * 
 * Key optimizations:
 * - Single model support: GPT-5 Mini (gpt-5-mini)
 * - 400K context window for large PDF processing
 * - Efficient token counting with caching
 * - Smart importance-based truncation
 * - Graceful degradation for emergency cases
 */

import { TokenCounter, getTokenCounter, type SupportedModel } from './token-counter'
import { ImportanceScorer, getImportanceScorer, type ImportanceWeights } from './importance-scorer'
import { TruncationStrategy, type TruncationConfig } from './truncation-strategy'
import type { MemoryRecord } from './types'

// Fixed model for this configuration
export const DEFAULT_MODEL: SupportedModel = 'gpt-5-mini'
export const CONTEXT_WINDOW_SIZE = 400000  // 400K tokens for large PDFs
export const RESERVED_FOR_RESPONSE = 8000  // Reserve 8K for response generation
export type { SupportedModel }

export interface ContextWindowConfig {
  maxContextTokens: number               // Default: 400,000 (GPT-4o Mini)
  reservedForResponse: number            // Default: 8,000
  minRecentTurns: number                 // Default: 5 (keep last 5 turns)
  importanceThreshold: number            // Default: 0.3 (keep important content)
  importanceWeights?: Partial<ImportanceWeights>
  systemMessage?: string
  preserveFirstTurn: boolean
  enableCaching: boolean
}

export interface ContextStats {
  totalTurns: number
  selectedTurns: number
  totalTokens: number
  selectedTokens: number
  avgTokensPerTurn: number
  maxTurnTokens: number
  budgetAvailable: number
  budgetUsed: number
  budgetUsagePercent: number
  truncationOccurred: boolean
}

export interface ContextSelectionResult {
  selected: MemoryRecord[]
  stats: ContextStats
  warnings: string[]
}

/**
 * ContextWindowManager is the main orchestrator
 * Pattern from NanoChat chat_web.py: validate_and_prepare_context()
 */
export class ContextWindowManager {
  private tokenCounter: TokenCounter
  private importanceScorer: ImportanceScorer
  private truncationStrategy: TruncationStrategy
  private config: ContextWindowConfig

  // Performance optimization: cache token counts
  private tokenCache: Map<string, number> = new Map()

  constructor(config: Partial<ContextWindowConfig> = {}) {
    // Apply defaults for 400K context window optimization
    const maxContextTokens = config.maxContextTokens ?? CONTEXT_WINDOW_SIZE
    const reservedForResponse = config.reservedForResponse ?? RESERVED_FOR_RESPONSE
    const minRecentTurns = config.minRecentTurns ?? 5
    const importanceThreshold = config.importanceThreshold ?? 0.3
    const enableCaching = config.enableCaching ?? true

    this.config = {
      maxContextTokens,
      reservedForResponse,
      minRecentTurns,
      importanceThreshold,
      importanceWeights: config.importanceWeights,
      systemMessage: config.systemMessage,
      preserveFirstTurn: config.preserveFirstTurn ?? true,
      enableCaching
    }

    // Initialize components with DEFAULT_MODEL (gpt-4o)
    this.tokenCounter = getTokenCounter(DEFAULT_MODEL)
    this.importanceScorer = getImportanceScorer(this.config.importanceWeights)
    this.truncationStrategy = new TruncationStrategy(this.tokenCounter)

    console.log(`\n🧮 ContextWindowManager initialized`)
    console.log(`   Model: ${DEFAULT_MODEL}`)
    console.log(`   Max context: ${maxContextTokens} tokens`)
    console.log(`   Reserved for response: ${reservedForResponse} tokens`)
    console.log(`   Available for context: ${maxContextTokens - reservedForResponse} tokens`)
    console.log(`   Min recent turns: ${minRecentTurns}`)
    console.log(`   Importance threshold: ${importanceThreshold}\n`)
  }

  /**
   * Main orchestration method
   * Pattern from chat_web.py: validate_and_prepare_context()
   * 
   * @param allTurns - All available conversation turns
   * @returns Selected turns with statistics and warnings
   */
  async selectContext(allTurns: MemoryRecord[]): Promise<ContextSelectionResult> {
    const warnings: string[] = []

    if (allTurns.length === 0) {
      return {
        selected: [],
        stats: this.createEmptyStats(),
        warnings: ['No turns available']
      }
    }

    console.log(`\n🔍 Context selection starting (${allTurns.length} turns)...`)

    // STEP 1: Token counting (like tokenizer.encode_conversation)
    const tokenCounts = this.countTokens(allTurns)
    const totalTokens = tokenCounts.reduce((sum, t) => sum + t, 0)

    console.log(`   Total if all included: ${totalTokens} tokens`)

    // STEP 2: Importance scoring (like mask generation)
    const importanceScores = this.scoreImportance(allTurns, tokenCounts)

    // Log importance distribution
    const avgImportance = importanceScores.reduce((a, b) => a + b, 0) / importanceScores.length
    const criticalTurns = importanceScores.filter(s => s >= 0.8).length
    const highTurns = importanceScores.filter(s => s >= 0.6 && s < 0.8).length

    console.log(`   Importance: avg=${avgImportance.toFixed(2)}, critical=${criticalTurns}, high=${highTurns}`)

    // STEP 3: Calculate available budget (like max_seq_len - response_len)
    const availableBudget = this.config.maxContextTokens - this.config.reservedForResponse
    console.log(`   Available budget: ${availableBudget} tokens`)

    // STEP 4: Check if truncation needed
    if (totalTokens <= availableBudget) {
      console.log(`   ✅ All turns fit within budget - no truncation needed`)

      return {
        selected: allTurns,
        stats: this.createStats(allTurns, tokenCounts, allTurns.length, totalTokens, availableBudget),
        warnings
      }
    }

    // STEP 5: Smart truncation (like core_eval.truncate_sequence)
    console.log(`   ⚠️  Truncation needed: ${totalTokens} > ${availableBudget}`)
    warnings.push(`Context truncated: ${totalTokens} tokens -> ${availableBudget} tokens budget`)

    const truncationConfig: TruncationConfig = {
      tokenBudget: availableBudget,
      minRecentTurns: this.config.minRecentTurns,
      importanceThreshold: this.config.importanceThreshold,
      systemMessage: this.config.systemMessage,
      preserveFirstTurn: this.config.preserveFirstTurn
    }

    const selected = this.truncationStrategy.select(
      allTurns,
      tokenCounts,
      importanceScores,
      truncationConfig
    )

    // Recalculate tokens for selected turns
    const selectedTokens = this.countTokens(selected).reduce((sum, t) => sum + t, 0)

    // Validation: ensure we didn't exceed budget
    if (selectedTokens > availableBudget) {
      warnings.push(`⚠️  Selected tokens (${selectedTokens}) exceed budget (${availableBudget})`)
      console.error(`🚨 Budget overflow detected!`)
    }

    return {
      selected,
      stats: this.createStats(allTurns, tokenCounts, selected.length, selectedTokens, availableBudget),
      warnings
    }
  }

  /**
   * Count tokens for all turns
   * Uses cache if enabled (NanoChat pattern: avoid recomputation)
   */
  private countTokens(turns: MemoryRecord[]): number[] {
    return turns.map(turn => {
      // Defensive: ensure content exists
      if (!turn || !turn.content) {
        console.warn('⚠️  Encountered turn with missing content, skipping token count')
        return 0
      }

      const cacheKey = this.getCacheKey(turn)

      if (this.config.enableCaching && this.tokenCache.has(cacheKey)) {
        return this.tokenCache.get(cacheKey)!
      }

      try {
        const tokens = this.tokenCounter.countMessage(
          turn.message_type as 'user' | 'assistant' | 'system',
          turn.content || ''
        )

        if (this.config.enableCaching) {
          this.tokenCache.set(cacheKey, tokens)
        }

        return tokens
      } catch (error) {
        console.error(`⚠️  Error counting tokens for turn:`, error)
        // Fallback: estimate ~100 tokens per message
        return 100
      }
    })
  }

  /**
   * Score importance for all turns
   * Pattern from NanoChat: batch processing for efficiency
   */
  private scoreImportance(turns: MemoryRecord[], tokenCounts: number[]): number[] {
    const factors = turns.map((turn, index) => {
      const recencyIndex = turns.length - 1 - index

      return {
        hasRetrieval: !!turn.metadata?.chunk_count,
        chunkCount: turn.metadata?.chunk_count,
        messageLength: tokenCounts[index],
        recencyIndex,
        totalTurns: turns.length,
        userFeedback: turn.metadata?.user_feedback as number | undefined,
        isEdited: turn.metadata?.is_edited as boolean | undefined
      }
    })

    return this.importanceScorer.scoreBatch(factors)
  }

  /**
   * Create cache key for a turn
   */
  private getCacheKey(turn: MemoryRecord): string {
    const content = turn.content || ''
    const preview = content.substring(0, 50)
    return `${turn.message_type}:${preview}`
  }

  /**
   * Create comprehensive statistics
   */
  private createStats(
    allTurns: MemoryRecord[],
    allTokenCounts: number[],
    selectedCount: number,
    selectedTokens: number,
    budgetAvailable: number
  ): ContextStats {
    const totalTokens = allTokenCounts.reduce((sum, t) => sum + t, 0)

    return {
      totalTurns: allTurns.length,
      selectedTurns: selectedCount,
      totalTokens,
      selectedTokens,
      avgTokensPerTurn: selectedCount > 0 ? selectedTokens / selectedCount : 0,
      maxTurnTokens: allTokenCounts.length > 0 ? Math.max(...allTokenCounts) : 0,
      budgetAvailable,
      budgetUsed: selectedTokens,
      budgetUsagePercent: (selectedTokens / budgetAvailable) * 100,
      truncationOccurred: selectedCount < allTurns.length
    }
  }

  /**
   * Create empty statistics
   */
  private createEmptyStats(): ContextStats {
    return {
      totalTurns: 0,
      selectedTurns: 0,
      totalTokens: 0,
      selectedTokens: 0,
      avgTokensPerTurn: 0,
      maxTurnTokens: 0,
      budgetAvailable: this.config.maxContextTokens - this.config.reservedForResponse,
      budgetUsed: 0,
      budgetUsagePercent: 0,
      truncationOccurred: false
    }
  }

  /**
   * Validate new message before adding
   * Pattern from chat_web.py: check_message_length()
   */
  canFitMessage(
    currentContext: MemoryRecord[],
    newMessage: string,
    role: 'user' | 'assistant'
  ): { canFit: boolean; currentTokens: number; newTokens: number; available: number } {
    const currentTokens = this.countTokens(currentContext).reduce((sum, t) => sum + t, 0)
    const newTokens = this.tokenCounter.countMessage(role, newMessage)
    const available = this.config.maxContextTokens - this.config.reservedForResponse
    const canFit = (currentTokens + newTokens) <= available

    return {
      canFit,
      currentTokens,
      newTokens,
      available
    }
  }

  /**
   * Get remaining budget after current messages
   */
  getRemainingBudget(currentContext: MemoryRecord[]): number {
    const used = this.countTokens(currentContext).reduce((sum, t) => sum + t, 0)
    const available = this.config.maxContextTokens - this.config.reservedForResponse
    return Math.max(0, available - used)
  }

  /**
   * Get detailed statistics for monitoring
   */
  getStats(turns: MemoryRecord[]): ContextStats {
    const tokenCounts = this.countTokens(turns)
    const totalTokens = tokenCounts.reduce((sum, t) => sum + t, 0)
    const budgetAvailable = this.config.maxContextTokens - this.config.reservedForResponse

    return {
      totalTurns: turns.length,
      selectedTurns: turns.length,
      totalTokens,
      selectedTokens: totalTokens,
      avgTokensPerTurn: turns.length > 0 ? totalTokens / turns.length : 0,
      maxTurnTokens: tokenCounts.length > 0 ? Math.max(...tokenCounts) : 0,
      budgetAvailable,
      budgetUsed: totalTokens,
      budgetUsagePercent: (totalTokens / budgetAvailable) * 100,
      truncationOccurred: false
    }
  }

  /**
   * Update configuration at runtime
   * Note: Model cannot be changed (always GPT-4o for large PDF RAG)
   */
  updateConfig(updates: Partial<ContextWindowConfig>): void {
    this.config = { ...this.config, ...updates }

    // Reinitialize importance scorer if weights change
    if (updates.importanceWeights) {
      this.importanceScorer.setWeights(updates.importanceWeights)
    }

    console.log(`✅ Configuration updated:`, updates)
  }

  /**
   * Clear token cache (call after conversation changes)
   */
  clearCache(): void {
    this.tokenCache.clear()
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { size: number; hitRate?: number } {
    return {
      size: this.tokenCache.size,
      hitRate: undefined  // TODO: Track hits/misses for hit rate
    }
  }

  /**
   * Cleanup resources (IMPORTANT: call on shutdown)
   */
  destroy(): void {
    this.tokenCounter.free()
    this.clearCache()
    console.log('✅ ContextWindowManager destroyed')
  }
}

/**
 * Factory function for creating a ContextWindowManager with 400K context
 * Optimized for large PDF RAG with GPT-4o Mini
 */
export function createContextWindowManager(
  overrides?: Partial<ContextWindowConfig>
): ContextWindowManager {
  const config: Partial<ContextWindowConfig> = {
    ...overrides
  }
  return new ContextWindowManager(config)
}

/**
 * Get default context manager configuration (400K context window)
 */
export function getDefaultContextConfig(): ContextWindowConfig {
  return {
    maxContextTokens: CONTEXT_WINDOW_SIZE,
    reservedForResponse: RESERVED_FOR_RESPONSE,
    minRecentTurns: 5,
    importanceThreshold: 0.3,
    preserveFirstTurn: true,
    enableCaching: true
  }
}

/**
 * Singleton instance for common usage
 */
let globalContextManager: ContextWindowManager | null = null

export function getContextWindowManager(
  config?: Partial<ContextWindowConfig>
): ContextWindowManager {
  if (!globalContextManager) {
    globalContextManager = new ContextWindowManager(config ?? {})
  }
  return globalContextManager
}

export function destroyGlobalContextManager(): void {
  if (globalContextManager) {
    globalContextManager.destroy()
    globalContextManager = null
  }
}
