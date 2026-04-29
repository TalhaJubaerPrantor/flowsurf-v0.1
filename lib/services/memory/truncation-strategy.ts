/**
 * Truncation Strategy for Context Window Management
 * 
 * Inspired by NanoChat's smart truncation in core_eval.py (lines 200-350)
 * Implements importance-weighted selection with budget enforcement
 * 
 * Key patterns from NanoChat:
 * - Preserve recent context (tail preservation)
 * - Fill remaining budget with high-importance historical turns
 * - Maintain chronological order (critical for coherence!)
 * - Greedy knapsack algorithm for selection
 */

import type { MemoryRecord } from './types'
import { TokenCounter } from './token-counter'

export interface TruncationConfig {
  tokenBudget: number              // Maximum tokens allowed
  minRecentTurns: number           // Always keep last N turns (NanoChat: min_context_length)
  importanceThreshold: number      // Minimum importance to consider (0-1)
  systemMessage?: string           // System prompt (counts toward budget)
  preserveFirstTurn?: boolean      // Keep first turn (conversation starter)
}

export interface ScoredTurn {
  turn: MemoryRecord
  tokens: number
  importance: number
  index: number                    // Original position in conversation
}

export interface TruncationStats {
  inputTurns: number
  inputTokens: number
  outputTurns: number
  outputTokens: number
  budgetUsage: number              // Percentage
  recentTurnsKept: number
  historicalTurnsKept: number
  turnsDropped: number
  tokensDropped: number
}

/**
 * TruncationStrategy implements smart context selection
 * Pattern from NanoChat core_eval.py: truncate_sequence()
 */
export class TruncationStrategy {
  private tokenCounter: TokenCounter

  constructor(tokenCounter: TokenCounter) {
    this.tokenCounter = tokenCounter
  }

  /**
   * Main selection algorithm
   * 
   * Pattern from NanoChat core_eval.py + chat_web.py:
   * 1. Reserve budget for system message
   * 2. Always include recent context (preserve tail)
   * 3. Fill remaining budget with important historical turns
   * 4. Maintain chronological order
   * 
   * @returns Selected turns in chronological order
   */
  select(
    allTurns: MemoryRecord[],
    tokenCounts: number[],
    importanceScores: number[],
    config: TruncationConfig
  ): MemoryRecord[] {
    if (allTurns.length === 0) {
      return []
    }

    // Validate inputs
    if (allTurns.length !== tokenCounts.length || allTurns.length !== importanceScores.length) {
      throw new Error('Arrays must have same length: allTurns, tokenCounts, importanceScores')
    }

    const selected: ScoredTurn[] = []
    let budgetUsed = 0
    let availableBudget = config.tokenBudget

    // STEP 1: Reserve budget for system message (NanoChat: special tokens)
    if (config.systemMessage) {
      const systemTokens = this.tokenCounter.countMessage('system', config.systemMessage)
      budgetUsed += systemTokens
      availableBudget -= systemTokens

      console.log(`   📝 System message: ${systemTokens} tokens reserved`)
    }

    // STEP 2: Always include recent context (NanoChat tail preservation)
    const minRecentCount = Math.min(config.minRecentTurns, allTurns.length)
    const recentTurns: ScoredTurn[] = []

    for (let i = allTurns.length - minRecentCount; i < allTurns.length; i++) {
      const scoredTurn: ScoredTurn = {
        turn: allTurns[i],
        tokens: tokenCounts[i],
        importance: importanceScores[i],
        index: i
      }
      recentTurns.push(scoredTurn)
      budgetUsed += tokenCounts[i]
    }

    // Emergency: recent turns exceed remaining budget!
    if (budgetUsed >= config.tokenBudget) {
      console.warn(`⚠️  Recent ${minRecentCount} turns exceed budget (${budgetUsed}/${config.tokenBudget})`)
      return this.emergencyTruncate(recentTurns, availableBudget)
    }

    selected.push(...recentTurns)

    // STEP 3: Handle first turn preservation (conversation starter)
    const historicalStartIndex = config.preserveFirstTurn ? 1 : 0
    const historicalEndIndex = allTurns.length - minRecentCount

    if (config.preserveFirstTurn && allTurns.length > minRecentCount) {
      const firstTurn: ScoredTurn = {
        turn: allTurns[0],
        tokens: tokenCounts[0],
        importance: importanceScores[0],
        index: 0
      }

      if (budgetUsed + firstTurn.tokens <= config.tokenBudget) {
        selected.push(firstTurn)
        budgetUsed += firstTurn.tokens
      } else {
        console.warn(`⚠️  Cannot preserve first turn (would exceed budget)`)
      }
    }

    // STEP 4: Greedy knapsack for historical turns (NanoChat: importance sampling)
    const remainingBudget = config.tokenBudget - budgetUsed

    if (historicalEndIndex > historicalStartIndex) {
      const historicalTurns = allTurns.slice(historicalStartIndex, historicalEndIndex)

      const candidates: ScoredTurn[] = historicalTurns
        .map((turn, relativeIndex) => {
          const absoluteIndex = historicalStartIndex + relativeIndex
          return {
            turn,
            tokens: tokenCounts[absoluteIndex],
            importance: importanceScores[absoluteIndex],
            index: absoluteIndex
          }
        })
        .filter(st => st.importance >= config.importanceThreshold)
        .sort((a, b) => b.importance - a.importance)  // Descending by importance

      console.log(`   🎯 Historical candidates: ${candidates.length} (above threshold ${config.importanceThreshold})`)

      let budget = remainingBudget
      for (const candidate of candidates) {
        if (candidate.tokens <= budget) {
          selected.push(candidate)
          budget -= candidate.tokens
          budgetUsed += candidate.tokens
        }
      }

      console.log(`   ✅ Selected ${selected.length - recentTurns.length} historical turns`)
    }

    // STEP 5: Restore chronological order (CRITICAL for conversation coherence!)
    selected.sort((a, b) => a.index - b.index)

    // Log truncation statistics
    const stats = this.calculateStats(
      allTurns,
      tokenCounts,
      selected,
      config.tokenBudget
    )
    this.logStats(stats)

    return selected.map(st => st.turn)
  }

  /**
   * Emergency truncation when even recent turns exceed budget
   * Pattern from NanoChat: when tail alone is too long
   */
  private emergencyTruncate(
    recentTurns: ScoredTurn[],
    budget: number
  ): MemoryRecord[] {
    let used = 0
    const kept: ScoredTurn[] = []

    // Keep most recent turns that fit (reverse greedy)
    for (let i = recentTurns.length - 1; i >= 0; i--) {
      if (used + recentTurns[i].tokens <= budget) {
        kept.unshift(recentTurns[i])
        used += recentTurns[i].tokens
      } else {
        break
      }
    }

    console.warn(`   🚨 Emergency truncation: kept ${kept.length}/${recentTurns.length} recent turns`)
    console.warn(`   🚨 Budget usage: ${used}/${budget} tokens (${(used / budget * 100).toFixed(1)}%)`)

    return kept.map(st => st.turn)
  }

  /**
   * Calculate detailed truncation statistics
   */
  private calculateStats(
    allTurns: MemoryRecord[],
    allTokenCounts: number[],
    selectedTurns: ScoredTurn[],
    budget: number
  ): TruncationStats {
    const inputTokens = allTokenCounts.reduce((sum, t) => sum + t, 0)
    const outputTokens = selectedTurns.reduce((sum, st) => sum + st.tokens, 0)

    // Count recent vs historical
    const minRecentIndex = allTurns.length - 3  // Assumes minRecentTurns=3

    const recentTurnsKept = selectedTurns.filter(st => st.index >= minRecentIndex).length
    const historicalTurnsKept = selectedTurns.filter(st => st.index < minRecentIndex).length

    return {
      inputTurns: allTurns.length,
      inputTokens,
      outputTurns: selectedTurns.length,
      outputTokens,
      budgetUsage: (outputTokens / budget) * 100,
      recentTurnsKept,
      historicalTurnsKept,
      turnsDropped: allTurns.length - selectedTurns.length,
      tokensDropped: inputTokens - outputTokens
    }
  }

  /**
   * Log truncation statistics (NanoChat pattern: verbose logging)
   */
  private logStats(stats: TruncationStats): void {
    console.log(`\n   📊 Truncation statistics:`)
    console.log(`   ├─ Input:  ${stats.inputTurns} turns, ${stats.inputTokens} tokens`)
    console.log(`   ├─ Output: ${stats.outputTurns} turns, ${stats.outputTokens} tokens`)
    console.log(`   ├─ Budget: ${stats.budgetUsage.toFixed(1)}% used`)
    console.log(`   ├─ Recent: ${stats.recentTurnsKept} turns kept`)
    console.log(`   ├─ Historical: ${stats.historicalTurnsKept} turns kept`)
    console.log(`   └─ Dropped: ${stats.turnsDropped} turns, ${stats.tokensDropped} tokens\n`)
  }

  /**
   * Simulate truncation without actually selecting
   * Useful for testing and budget estimation
   */
  simulate(
    allTurns: MemoryRecord[],
    tokenCounts: number[],
    importanceScores: number[],
    config: TruncationConfig
  ): TruncationStats {
    const selected = this.select(allTurns, tokenCounts, importanceScores, config)
    const selectedIndices = new Set(allTurns.map((turn, i) =>
      selected.includes(turn) ? i : -1
    ).filter(i => i >= 0))

    const selectedTurns: ScoredTurn[] = Array.from(selectedIndices).map(i => ({
      turn: allTurns[i],
      tokens: tokenCounts[i],
      importance: importanceScores[i],
      index: i
    }))

    return this.calculateStats(allTurns, tokenCounts, selectedTurns, config.tokenBudget)
  }

  /**
   * Find optimal threshold for target turn count
   * Binary search to find importance threshold that yields ~N turns
   */
  findOptimalThreshold(
    allTurns: MemoryRecord[],
    tokenCounts: number[],
    importanceScores: number[],
    config: Omit<TruncationConfig, 'importanceThreshold'>,
    targetTurns: number,
    tolerance: number = 2
  ): number {
    let low = 0.0
    let high = 1.0
    let bestThreshold = 0.5
    let bestDiff = Infinity

    for (let i = 0; i < 10; i++) {  // Max 10 iterations
      const mid = (low + high) / 2
      const testConfig = { ...config, importanceThreshold: mid }
      const selected = this.select(allTurns, tokenCounts, importanceScores, testConfig)
      const diff = Math.abs(selected.length - targetTurns)

      if (diff < bestDiff) {
        bestDiff = diff
        bestThreshold = mid
      }

      if (diff <= tolerance) {
        return mid
      }

      if (selected.length > targetTurns) {
        low = mid  // Threshold too low, increase it
      } else {
        high = mid  // Threshold too high, decrease it
      }
    }

    return bestThreshold
  }
}

/**
 * Preset configurations for different scenarios
 */
export const TRUNCATION_PRESETS = {
  // GPT-4 standard (8K context)
  gpt4Standard: {
    tokenBudget: 6000,           // 8192 - 2192 reserved
    minRecentTurns: 3,
    importanceThreshold: 0.4,
    preserveFirstTurn: true
  },

  // GPT-4 Turbo (128K context)
  gpt4Turbo: {
    tokenBudget: 120000,         // 128K - 8K reserved
    minRecentTurns: 5,
    importanceThreshold: 0.3,    // Lower threshold (more room)
    preserveFirstTurn: true
  },

  // GPT-3.5 (4K context)
  gpt35Standard: {
    tokenBudget: 2500,           // 4096 - 1596 reserved
    minRecentTurns: 2,
    importanceThreshold: 0.5,    // Higher threshold (less room)
    preserveFirstTurn: false     // Sacrifice first turn if needed
  },

  // Conservative (maximize quality over quantity)
  conservative: {
    tokenBudget: 4000,
    minRecentTurns: 2,
    importanceThreshold: 0.6,    // High bar
    preserveFirstTurn: false
  },

  // Aggressive (maximize quantity over quality)
  aggressive: {
    tokenBudget: 8000,
    minRecentTurns: 5,
    importanceThreshold: 0.2,    // Low bar
    preserveFirstTurn: true
  }
} as const
