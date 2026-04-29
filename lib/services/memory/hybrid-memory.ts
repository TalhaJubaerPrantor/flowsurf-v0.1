/**
 * HYBRID MEMORY MANAGER - Orchestrates short-term + long-term memory
 * 
 * This is the main interface used by the chat service.
 * Combines Redis (recent) with PostgreSQL (compressed summaries).
 * NOW WITH NANOCHAT-STYLE CONTEXT WINDOW MANAGEMENT!
 */

import { RedisMemoryManager } from './redis-memory'
import { createClient } from '@supabase/supabase-js'
import { ContextWindowManager, createContextWindowManager } from './context-window-manager'
import type { MemoryRecord, ConversationContext, MemoryRetrievalOptions, MemorySummary } from './types'

export class HybridMemoryManager {
  private redisMemory: RedisMemoryManager
  private supabase: ReturnType<typeof createClient>
  private contextManager: ContextWindowManager
  
  constructor(
    redisUrl: string,
    supabaseUrl: string,
    supabaseKey: string,
    options?: {
      ttlDays?: number
      maxMemoriesPerConversation?: number
    }
  ) {
    this.redisMemory = new RedisMemoryManager(redisUrl, options)
    this.supabase = createClient(supabaseUrl, supabaseKey)
    
    // ⭐ NEW: Initialize NanoChat-style context manager with 400K context
    this.contextManager = createContextWindowManager()
    
    console.log(`✅ HybridMemoryManager initialized with NanoChat context management`)
  }
  
  /**
   * Add a conversation turn to memory
   * Stores in Redis for fast retrieval, will be compressed to PostgreSQL later
   */
  async addTurn(
    conversationId: string,
    userId: string,
    canvasId: string,
    messageType: 'user' | 'assistant',
    content: string,
    metadata?: {
      topic?: string
      importance?: number
      entities?: string[]
    }
  ): Promise<void> {
    const record: MemoryRecord = {
      user_id: userId,
      conversation_id: conversationId,
      timestamp: new Date(),
      message_type: messageType,
      content,
      metadata: {
        canvas_id: canvasId,
        ...metadata
      }
    }
    
    // Store in Redis (short-term)
    await this.redisMemory.addMemory(record)
    
    // Also store in PostgreSQL conversation_memory table for persistence
    // This serves as backup and source for long-term compression
    try {
      await this.supabase
        .from('conversation_memory')
        .insert({
          chat_node_id: conversationId,
          canvas_id: canvasId,
          user_id: userId,
          role: messageType,
          content: content,
          query_type: metadata?.topic,
          importance: metadata?.importance,
          entities: metadata?.entities,
          created_at: new Date().toISOString()
        } as any)
    } catch (error) {
      console.error('⚠️  Failed to persist memory to PostgreSQL:', error)
      // Non-fatal - Redis is primary store
    }
  }
  
  /**
   * Retrieve conversation context (short-term + long-term)
   * This is called at the start of each chat interaction
   * NOW WITH NANOCHAT-STYLE TOKEN-AWARE TRUNCATION!
   */
  async getConversationContext(
    conversationId: string,
    userId: string,
    options: MemoryRetrievalOptions = {}
  ): Promise<ConversationContext> {
    const {
      k = 100,  // ⭐ Changed: Fetch more turns, let context manager decide
      time_window = 168,  // 7 days (changed from 72)
      include_long_term = true,
      min_importance = 0.5
    } = options
    
    // 1. Get ALL recent turns from Redis (up to 100)
    const allTurns = await this.redisMemory.getRecentMemories(
      conversationId,
      { k, time_window }
    )
    
    // Fill in user_id for all memories
    allTurns.forEach(m => m.user_id = userId)
    
    // ⭐ NEW: Apply NanoChat-style smart truncation
    console.log(`\n🧠 Applying NanoChat context selection...`)
    const { selected: selectedTurns, stats, warnings } = await this.contextManager.selectContext(allTurns)
    
    // Log token efficiency
    console.log(`   📊 Context efficiency:`)
    console.log(`      Budget usage: ${stats.budgetUsagePercent.toFixed(1)}%`)
    console.log(`      Avg tokens/turn: ${stats.avgTokensPerTurn.toFixed(0)}`)
    console.log(`      Turns selected: ${stats.selectedTurns}/${stats.totalTurns}`)
    console.log(`      Tokens: ${stats.selectedTokens}/${stats.budgetAvailable}`)
    
    if (warnings.length > 0) {
      warnings.forEach(w => console.warn(`   ⚠️  ${w}`))
    }
    
    // 2. Get long-term summaries from PostgreSQL (if enabled)
    let longTermSummaries: MemorySummary[] = []
    if (include_long_term) {
      try {
        const { data, error } = await this.supabase
          .from('conversation_memory_summaries')
          .select('*')
          .eq('user_id', userId)
          .eq('conversation_id', conversationId)
          .gte('importance', min_importance)
          .order('created_at', { ascending: false })
          .limit(3)  // Top 3 most important summaries
        
        if (data && !error) {
          longTermSummaries = data.map((d: any) => ({
            id: d.id,
            user_id: d.user_id,
            conversation_id: d.conversation_id,
            summary: d.summary,
            embedding: d.embedding || [],
            importance: d.importance || 0.5,
            time_range: {
              start: new Date(d.time_range_start),
              end: new Date(d.time_range_end)
            },
            message_count: d.message_count || 0,
            topics: d.topics || [],
            created_at: new Date(d.created_at)
          }))
        }
      } catch (error) {
        console.error('⚠️  Failed to retrieve long-term summaries:', error)
        // Non-fatal
      }
    }
    
    // 3. Get conversation stats
    const redisStats = await this.redisMemory.getConversationStats(conversationId)
    
    return {
      short_term: selectedTurns,  // ⭐ Smartly truncated!
      long_term: longTermSummaries,
      total_turns: redisStats.total_turns,
      session_start: redisStats.oldest_message
    }
  }
  
  /**
   * Build context string for prompt injection
   * Formats memory in a way GPT-4 can understand
   */
  buildContextString(context: ConversationContext): {
    short_term_context: string
    long_term_context: string
  } {
    // Format short-term (recent conversation)
    const shortTermContext = context.short_term.length > 0
      ? context.short_term
          .map(m => `${m.message_type === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
          .join('\n')
      : ''
    
    // Format long-term (compressed summaries)
    const longTermContext = context.long_term.length > 0
      ? context.long_term
          .map((s, i) => `[Memory ${i + 1}] (${s.message_count} messages, importance: ${s.importance.toFixed(2)})\n${s.summary}`)
          .join('\n\n')
      : ''
    
    return {
      short_term_context: shortTermContext,
      long_term_context: longTermContext
    }
  }
  
  /**
   * Clear all memory for a conversation
   */
  async clearConversation(conversationId: string): Promise<void> {
    await this.redisMemory.clearConversation(conversationId)
    
    // Also clear from PostgreSQL
    try {
      await this.supabase
        .from('conversation_memory')
        .delete()
        .eq('chat_node_id', conversationId)
    } catch (error) {
      console.error('⚠️  Failed to clear PostgreSQL memory:', error)
    }
  }
  
  /**
   * Disconnect from all backends
   */
  async disconnect(): Promise<void> {
    await this.redisMemory.disconnect()
    this.contextManager.destroy()  // ⭐ NEW: Cleanup tiktoken resources
  }
}
