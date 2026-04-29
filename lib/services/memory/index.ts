/**
 * FLOWSURF MEMORY SYSTEM
 * 
 * Two-layer conversation memory modeled after ChatGPT/Claude:
 * - Short-term: Redis (7-day TTL, fast retrieval)
 * - Long-term: PostgreSQL (compressed summaries, permanent)
 * 
 * Usage:
 * ```ts
 * import { memoryManager } from '@/lib/services/memory'
 * 
 * // Add a conversation turn
 * await memoryManager.addTurn(chatNodeId, userId, canvasId, 'user', message)
 * 
 * // Get context for prompt
 * const context = await memoryManager.getConversationContext(chatNodeId, userId)
 * const { short_term_context, long_term_context } = memoryManager.buildContextString(context)
 * ```
 */

export * from './types'
export { RedisMemoryManager } from './redis-memory'
export { HybridMemoryManager } from './hybrid-memory'

// Singleton instance for global use
import { HybridMemoryManager } from './hybrid-memory'

let memoryManagerInstance: HybridMemoryManager | null = null

export function getMemoryManager(): HybridMemoryManager {
  if (!memoryManagerInstance) {
    const redisUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_URL || 'redis://localhost:6379'
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
    
    memoryManagerInstance = new HybridMemoryManager(
      redisUrl,
      supabaseUrl,
      supabaseKey,
      {
        ttlDays: 7,
        maxMemoriesPerConversation: 100
      }
    )
  }
  
  return memoryManagerInstance
}

// Export singleton for convenience
export const memoryManager = getMemoryManager()
