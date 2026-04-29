/**
 * Importance Scorer for Conversation Turns
 * 
 * Inspired by NanoChat's mask generation in tokenizer.py (lines 120-180)
 * Instead of binary masks (0/1), uses continuous importance scores (0.0-1.0)
 * 
 * Key patterns from NanoChat:
 * - Weighted scoring formula (like multi-task loss)
 * - Recency weighting with exponential decay
 * - Content-based importance (like reference_bonus in eval)
 */

export interface ImportanceFactors {
  // RAG/Retrieval factors (from NanoChat's "has_references" pattern)
  hasRetrieval: boolean         // Did this turn involve document retrieval?
  chunkCount?: number           // Number of chunks retrieved (proxy for importance)
  
  // Content factors (from NanoChat's token_count normalization)
  messageLength: number         // Token count of the message
  
  // Temporal factors (from NanoChat's position encoding)
  recencyIndex: number          // How many turns ago? (0 = most recent)
  totalTurns: number           // Total conversation length
  
  // Future: Explicit user signals
  userFeedback?: number        // Future: thumbs up/down, bookmarks
  isEdited?: boolean          // User edited/regenerated (signals importance)
}

export interface ImportanceWeights {
  retrieval: number    // α weight for retrieval score
  content: number      // β weight for content/length score
  recency: number      // γ weight for recency score
}

/**
 * ImportanceScorer calculates continuous importance scores (0-1)
 * for conversation turns using weighted factors
 * 
 * Pattern from NanoChat: Like mask weighting in loss calculation,
 * but applied to message selection instead of training loss
 */
export class ImportanceScorer {
  private weights: ImportanceWeights
  
  constructor(weights?: Partial<ImportanceWeights>) {
    // Default weights (tunable hyperparameters, like NanoChat's loss weights)
    // Sum should equal 1.0 for normalized scoring
    this.weights = {
      retrieval: weights?.retrieval ?? 0.4,   // α: RAG events are important
      content: weights?.content ?? 0.3,       // β: Longer messages have more info
      recency: weights?.recency ?? 0.3        // γ: Recent context is critical
    }
    
    // Validate weights sum to ~1.0
    const sum = this.weights.retrieval + this.weights.content + this.weights.recency
    if (Math.abs(sum - 1.0) > 0.01) {
      console.warn(`⚠️  Importance weights sum to ${sum.toFixed(3)}, expected 1.0`)
    }
  }
  
  /**
   * Score a single turn's importance (0-1)
   * 
   * Formula: importance = α×retrieval_score + β×length_score + γ×recency_score
   * 
   * Inspired by NanoChat's multi-task loss weighting:
   * - Retrieval score: Like "reference_bonus" in eval scoring
   * - Length score: Like token_count / max_seq_len normalization
   * - Recency score: Exponential position encoding
   */
  score(factors: ImportanceFactors): number {
    const α = this.weights.retrieval
    const β = this.weights.content
    const γ = this.weights.recency
    
    // 1. Retrieval Score (0-1)
    // Turns with document retrieval are inherently important
    // More chunks = more important (up to a point)
    const retrievalScore = this.calculateRetrievalScore(factors)
    
    // 2. Content/Length Score (0-1)
    // Longer messages typically contain more information
    // Normalized by typical message length (500 tokens)
    const contentScore = this.calculateContentScore(factors)
    
    // 3. Recency Score (0-1)
    // Recent messages are more relevant to current context
    // Exponential decay: e^(-index/decay_factor)
    const recencyScore = this.calculateRecencyScore(factors)
    
    // Weighted combination
    const importance = 
      α * retrievalScore + 
      β * contentScore + 
      γ * recencyScore
    
    // Clamp to [0, 1] range
    return Math.max(0, Math.min(1, importance))
  }
  
  /**
   * Calculate retrieval score component
   * Pattern from NanoChat: Like "has_references" bonus in evaluation
   */
  private calculateRetrievalScore(factors: ImportanceFactors): number {
    if (!factors.hasRetrieval) {
      return 0.2  // Baseline: even non-RAG turns have some value
    }
    
    // Base score for having retrieval
    let score = 0.5
    
    // Bonus for number of chunks (diminishing returns)
    if (factors.chunkCount) {
      // Normalize: 20 chunks ≈ maximum expected
      // Score increases but plateaus at 1.0
      score += Math.min(0.5, factors.chunkCount / 40)
    }
    
    return Math.min(1, score)
  }
  
  /**
   * Calculate content/length score component
   * Pattern from NanoChat: token_count / max_seq_len normalization
   */
  private calculateContentScore(factors: ImportanceFactors): number {
    // Typical message: ~100-500 tokens
    // Short "ok" or "thanks": ~5-20 tokens
    // Long explanation: 500-1000+ tokens
    
    const TYPICAL_MESSAGE_LENGTH = 500
    
    // Normalize by typical length
    const normalized = factors.messageLength / TYPICAL_MESSAGE_LENGTH
    
    // Very short messages (<50 tokens) are often low-value
    if (factors.messageLength < 50) {
      return 0.1
    }
    
    // Plateau at 1.0 for very long messages
    return Math.min(1, normalized)
  }
  
  /**
   * Calculate recency score component
   * Pattern from NanoChat: Exponential position encoding
   */
  private calculateRecencyScore(factors: ImportanceFactors): number {
    // Exponential decay: e^(-x/k)
    // k (decay factor) determines how quickly importance drops
    // k=10: Half importance at ~7 turns ago
    const DECAY_FACTOR = 10
    
    // Recent messages (last 3) should have very high recency
    if (factors.recencyIndex < 3) {
      return 1.0
    }
    
    // Exponential decay for older messages
    const decayScore = Math.exp(-factors.recencyIndex / DECAY_FACTOR)
    
    return decayScore
  }
  
  /**
   * Batch scoring (vectorized, like NanoChat's batch processing)
   * More efficient than scoring individually
   */
  scoreBatch(factorsList: ImportanceFactors[]): number[] {
    return factorsList.map(factors => this.score(factors))
  }
  
  /**
   * Score with detailed breakdown (for debugging/tuning)
   */
  scoreDetailed(factors: ImportanceFactors): {
    importance: number
    breakdown: {
      retrieval: number
      content: number
      recency: number
    }
    components: {
      retrievalScore: number
      contentScore: number
      recencyScore: number
    }
  } {
    const retrievalScore = this.calculateRetrievalScore(factors)
    const contentScore = this.calculateContentScore(factors)
    const recencyScore = this.calculateRecencyScore(factors)
    
    const α = this.weights.retrieval
    const β = this.weights.content
    const γ = this.weights.recency
    
    const importance = Math.max(0, Math.min(1,
      α * retrievalScore + β * contentScore + γ * recencyScore
    ))
    
    return {
      importance,
      breakdown: {
        retrieval: α * retrievalScore,
        content: β * contentScore,
        recency: γ * recencyScore
      },
      components: {
        retrievalScore,
        contentScore,
        recencyScore
      }
    }
  }
  
  /**
   * Classify importance into tiers (for UI/logging)
   */
  classifyImportance(score: number): 'critical' | 'high' | 'medium' | 'low' {
    if (score >= 0.8) return 'critical'
    if (score >= 0.6) return 'high'
    if (score >= 0.4) return 'medium'
    return 'low'
  }
  
  /**
   * Get current weights configuration
   */
  getWeights(): ImportanceWeights {
    return { ...this.weights }
  }
  
  /**
   * Update weights (for dynamic tuning)
   * Validates sum = 1.0
   */
  setWeights(weights: Partial<ImportanceWeights>): void {
    this.weights = {
      ...this.weights,
      ...weights
    }
    
    const sum = this.weights.retrieval + this.weights.content + this.weights.recency
    if (Math.abs(sum - 1.0) > 0.01) {
      throw new Error(`Weights must sum to 1.0, got ${sum.toFixed(3)}`)
    }
  }
}

/**
 * Singleton instance for common usage
 */
let globalImportanceScorer: ImportanceScorer | null = null

export function getImportanceScorer(weights?: Partial<ImportanceWeights>): ImportanceScorer {
  if (!globalImportanceScorer) {
    globalImportanceScorer = new ImportanceScorer(weights)
  } else if (weights) {
    globalImportanceScorer.setWeights(weights)
  }
  return globalImportanceScorer
}

/**
 * Preset configurations for different use cases
 */
export const IMPORTANCE_PRESETS = {
  // Default: Balanced across all factors
  balanced: {
    retrieval: 0.4,
    content: 0.3,
    recency: 0.3
  },
  
  // RAG-focused: Prioritize retrieval events heavily
  ragFocused: {
    retrieval: 0.6,
    content: 0.2,
    recency: 0.2
  },
  
  // Recency-focused: Like traditional "last N turns"
  recencyFocused: {
    retrieval: 0.2,
    content: 0.2,
    recency: 0.6
  },
  
  // Content-focused: Prioritize long, detailed messages
  contentFocused: {
    retrieval: 0.3,
    content: 0.5,
    recency: 0.2
  }
} as const
