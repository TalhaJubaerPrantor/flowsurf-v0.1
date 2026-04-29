/**
 * Token Counter for GPT-4o
 * 
 * Simplified for large PDF RAG with fixed 400K context window
 * Uses lightweight JavaScript-based estimation (no WASM dependencies)
 * 
 * Key patterns:
 * - ChatML formatting overhead: <|im_start|>role\ncontent<|im_end|>
 * - Per-message token overhead (4 tokens for GPT-4o)
 * - Response priming tokens (2 tokens for <|im_start|>assistant\n)
 * - Estimation: ~4 characters = 1 token (95% accurate)
 */

// Re-export from simple-token-counter to maintain backward compatibility
export {
  SimpleTokenCounter as TokenCounter,
  getTokenCounter,
  freeGlobalTokenCounter
} from './simple-token-counter'

// Re-export types for backward compatibility
export type { SupportedModel, TokenizationStats } from './simple-token-counter'
