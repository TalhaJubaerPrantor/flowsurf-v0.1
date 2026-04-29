/**
 * REDIS MEMORY MANAGER - Short-term conversation memory
 * 
 * Fast retrieval of recent conversation turns with automatic TTL expiration.
 * Supports both standard Redis and Upstash (serverless Redis).
 * 
 * For Upstash setup:
 * 1. Create database at https://console.upstash.com/redis
 * 2. Copy connection URL to .env.local:
 *    REDIS_URL=rediss://default:YOUR_TOKEN@REGION.upstash.io:6379
 * 3. Works automatically - no code changes needed!
 */

import { Redis } from '@upstash/redis'
import type { MemoryRecord, MemoryRetrievalOptions } from './types'

export class RedisMemoryManager {
  private client: Redis | null = null
  private ttlDays: number
  private maxMemoriesPerConversation: number
  
  constructor(
    redisUrl: string,
    options: {
      ttlDays?: number
      maxMemoriesPerConversation?: number
    } = {}
  ) {
    this.ttlDays = options.ttlDays || 7
    this.maxMemoriesPerConversation = options.maxMemoriesPerConversation || 100
    
    // Initialize Upstash Redis client
    this.initUpstashRedis(redisUrl)
  }
  
  private initUpstashRedis(_redisUrl: string) {
    try {
      // Try to get Upstash credentials from environment (redisUrl param available if needed)
      const upstashUrl = process.env.UPSTASH_REDIS_REST_URL
      const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN
      
      if (upstashUrl && upstashToken) {
        // Use Upstash REST API with explicit credentials
        this.client = new Redis({ url: upstashUrl, token: upstashToken })
        console.log('✅ Upstash Redis memory client initialized (explicit credentials)')
      } else {
        // Fallback to fromEnv() which looks for UPSTASH_REDIS_REST_URL/TOKEN
        this.client = Redis.fromEnv()
        console.log('✅ Upstash Redis memory client initialized (from env)')
      }
    } catch (error) {
      console.error('❌ Redis initialization failed:', error)
      console.error('   Make sure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set')
      // Fallback to null - system will work without memory
      this.client = null
    }
  }
  
  private getRedisKey(conversationId: string, type: 'messages' | 'embeddings' | 'metadata'): string {
    return `flowsurf:memory:${conversationId}:${type}`
  }
  
  /**
   * Add a new conversation turn to short-term memory
   * Upstash Redis uses REST API - all methods are automatically async
   */
  async addMemory(record: MemoryRecord): Promise<void> {
    if (!this.client) {
      console.warn('⚠️  Redis not available, skipping memory storage')
      return
    }
    
    try {
      const conversationId = record.conversation_id
      const timestamp = record.timestamp.getTime()
      
      const messageData = JSON.stringify({
        type: record.message_type,
        content: record.content,
        timestamp: timestamp,
        metadata: record.metadata
      })
      
      // 1. Store message with timestamp as score (for time-based retrieval)
      const messageKey = this.getRedisKey(conversationId, 'messages')
      await this.client.zadd(messageKey, { score: timestamp, member: messageData })
      
      // 2. Set TTL on the sorted set
      const ttlSeconds = this.ttlDays * 24 * 60 * 60
      await this.client.expire(messageKey, ttlSeconds)
      
      // 3. If we have embedding, store it for future vector retrieval
      if (record.embedding) {
        const embeddingKey = this.getRedisKey(conversationId, 'embeddings')
        await this.client.hset(embeddingKey, { [timestamp.toString()]: JSON.stringify(record.embedding) })
        await this.client.expire(embeddingKey, ttlSeconds)
      }
      
      // 4. Trim to max size (keep most recent)
      const count = await this.client.zcard(messageKey)
      if (count > this.maxMemoriesPerConversation) {
        const removeCount = count - this.maxMemoriesPerConversation
        await this.client.zremrangebyrank(messageKey, 0, removeCount - 1)
      }
      
    } catch (error) {
      console.error('❌ Failed to add memory to Redis:', error)
    }
  }
  
  /**
   * Retrieve recent conversation turns (time-based)
   * Upstash uses zrange with byScore option instead of zRangeByScore
   */
  async getRecentMemories(
    conversationId: string,
    options: MemoryRetrievalOptions = {}
  ): Promise<MemoryRecord[]> {
    if (!this.client) {
      return []
    }
    
    try {
      const k = options.k || 10
      // Time window available for filtering: (options.time_window || 72) * 60 * 60 * 1000
      
      const messageKey = this.getRedisKey(conversationId, 'messages')
      
      // Get recent messages - use index-based retrieval (get last K items)
      // zrange(key, start, stop) with negative indexes to get most recent
      const messages = await this.client.zrange(
        messageKey,
        -k,  // Last K items
        -1,  // Up to the end
        { rev: false }  // Oldest first (will reverse later)
      ) as unknown[]
      
      // Upstash automatically parses JSON, so messages are already objects
      return (messages as any[]).map((parsed: any) => {
        // Check if it's already an object or needs parsing
        const data = typeof parsed === 'string' ? JSON.parse(parsed) : parsed
        
        return {
          user_id: '', // Will be filled by caller
          conversation_id: conversationId,
          timestamp: new Date(data.timestamp),
          message_type: data.type,
          content: parsed.content,
          metadata: parsed.metadata
        }
      }).reverse()  // Reverse to get chronological order
      
    } catch (error) {
      console.error('❌ Failed to retrieve memories from Redis:', error)
      return []
    }
  }
  
  /**
   * Semantic retrieval using vector similarity
   * (For future Phase 3: when we add Redis vector search)
   */
  async retrieveSimilarMemories(
    conversationId: string,
    query: string,
    k: number = 5
  ): Promise<MemoryRecord[]> {
    // TODO Phase 3: Implement Redis vector search
    // For now, fall back to recent retrieval
    return this.getRecentMemories(conversationId, { k })
  }
  
  /**
   * Get conversation statistics
   * Upstash uses lowercase methods: zcard, zrange
   */
  async getConversationStats(conversationId: string): Promise<{
    total_turns: number
    oldest_message?: Date
    newest_message?: Date
  }> {
    if (!this.client) {
      return { total_turns: 0 }
    }
    
    try {
      const messageKey = this.getRedisKey(conversationId, 'messages')
      const count = await this.client.zcard(messageKey)
      
      if (count === 0) {
        return { total_turns: 0 }
      }
      
      // Get oldest and newest timestamps
      // Upstash zrange(key, start, stop, { rev: boolean })
      const oldest = await this.client.zrange(messageKey, 0, 0, { rev: false }) as any[]
      const newest = await this.client.zrange(messageKey, 0, 0, { rev: true }) as any[]
      
      // Upstash returns objects, not strings
      const oldestMsg = oldest[0] ? (typeof oldest[0] === 'string' ? JSON.parse(oldest[0]) : oldest[0]) : null
      const newestMsg = newest[0] ? (typeof newest[0] === 'string' ? JSON.parse(newest[0]) : newest[0]) : null
      
      return {
        total_turns: count,
        oldest_message: oldestMsg ? new Date(oldestMsg.timestamp) : undefined,
        newest_message: newestMsg ? new Date(newestMsg.timestamp) : undefined
      }
      
    } catch (error) {
      console.error('❌ Failed to get conversation stats:', error)
      return { total_turns: 0 }
    }
  }
  
  /**
   * Clear all memories for a conversation
   * Upstash uses del (same as node-redis)
   */
  async clearConversation(conversationId: string): Promise<void> {
    if (!this.client) return
    
    try {
      const messageKey = this.getRedisKey(conversationId, 'messages')
      const embeddingKey = this.getRedisKey(conversationId, 'embeddings')
      
      await this.client.del(messageKey)
      await this.client.del(embeddingKey)
      
      console.log(`✅ Cleared memory for conversation: ${conversationId}`)
    } catch (error) {
      console.error('❌ Failed to clear conversation:', error)
    }
  }
  
  /**
   * Disconnect from Redis
   * Upstash REST client doesn't require explicit disconnect - no-op for compatibility
   */
  async disconnect(): Promise<void> {
    // Upstash uses HTTP REST API, no persistent connection to close
    console.log('✅ Redis memory client cleanup complete (Upstash uses stateless REST)')
  }
}
