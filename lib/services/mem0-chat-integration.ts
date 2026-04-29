/**
 * Mem0 Chat Integration Service
 * 
 * Direct integration of Mem0 API for all chat nodes.
 * Calls Mem0 cloud API directly without intermediate Python service.
 * 
 * Features:
 * - Memory context retrieval before sending queries
 * - Automatic conversation recording after responses
 * - User and canvas isolation via namespaces
 * - Intelligent memory search and filtering
 * - Built-in error handling with graceful fallbacks
 * 
 * Usage:
 * ```ts
 * import { mem0ChatIntegration } from '@/lib/services/mem0-chat-integration'
 * 
 * // Get context before chat
 * const context = await mem0ChatIntegration.getContextForChat({
 *   userId: 'user-123',
 *   canvasId: 'canvas-456',
 *   chatNodeId: 'node-789',
 *   query: 'What did we discuss before?'
 * })
 * 
 * // Record conversation after getting response
 * await mem0ChatIntegration.recordChatTurn({
 *   userId: 'user-123',
 *   canvasId: 'canvas-456',
 *   chatNodeId: 'node-789',
 *   userMessage: 'Help with Python',
 *   assistantMessage: 'Sure! Python is...'
 * })
 * ```
 */

import Mem0DirectClient from './mem0-direct-client'
import { createServiceRoleClient } from '@/lib/supabase/server'

// Types
interface Memory {
  id?: string
  memory?: string
  created_at?: string
  hash?: string
}

export interface ChatContextParams {
  userId: string
  canvasId: string
  chatNodeId: string
  query: string
  maxResults?: number
}

export interface ChatContextResult {
  contextText: string
  memories: Memory[]
  success: boolean
  error?: string
}

export interface RecordChatTurnParams {
  userId: string
  canvasId: string
  chatNodeId: string
  userMessage: string
  assistantMessage: string
}

export interface RecordChatTurnResult {
  success: boolean
  error?: string
}

export interface ChatMemoryStats {
  userId: string
  canvasId: string
  chatNodeId: string
  totalMemories: number
  recentMemories: Memory[]
  success: boolean
  error?: string
}

class Mem0ChatIntegration {
  private client: Mem0DirectClient
  private readonly CONTEXT_MEMORY_LIMIT = 5
  private readonly SEARCH_RESULT_LIMIT = 10

  constructor() {
    this.client = new Mem0DirectClient()
  }

  /**
   * Create a user namespace combining userId, canvasId, and chatNodeId
   * This ensures memory isolation per chat node within a canvas
   */
  private createNamespace(userId: string, canvasId: string, chatNodeId: string): string {
    return `${userId}|${canvasId}|${chatNodeId}`
  }

  /**
   * Get relevant context from previous conversations
   * This should be called BEFORE sending a query to the LLM
   * 
   * Falls back to database retrieval if Mem0 returns 0 results (handles indexing latency)
   * 
   * @param params - Chat context parameters
   * @returns Context text formatted for LLM injection + memories list
   */
  async getContextForChat(params: ChatContextParams): Promise<ChatContextResult> {
    try {
      const { userId, canvasId, chatNodeId, query, maxResults = this.CONTEXT_MEMORY_LIMIT } = params
      const namespace = this.createNamespace(userId, canvasId, chatNodeId)

      console.log(`🧠 Getting memory context for chat`)
      console.log(`   Namespace: ${namespace}`)
      console.log(`   Query: ${query.substring(0, 100)}...`)

      // Search for relevant memories using direct Mem0 API
      let { context, memories } = await this.client.getContext({
        query,
        user_id: namespace,
        limit: maxResults
      })

      console.log(`   📚 Found ${memories.length} relevant memories`)

      // FALLBACK: If Mem0 returns 0 results, fetch recent messages from DB
      // This handles Mem0 indexing latency and ensures users still get context
      if (memories.length === 0) {
        console.log(`   ⚠️  Mem0 returned 0 results, falling back to recent conversation from DB...`)
        const dbContext = await this.getRecentConversationFromDB(userId, canvasId, chatNodeId, maxResults)
        
        if (dbContext.messages.length > 0) {
          // Format DB messages into context
          context = '## Recent Conversation Context:\n'
          dbContext.messages.forEach((msg) => {
            context += `${msg.role === 'user' ? '👤' : '🤖'} ${msg.content.substring(0, 100)}...\n`
          })
          
          // Convert DB messages to memory-like format for consistency
          memories = dbContext.messages.map((msg, idx) => ({
            id: `db-${idx}`,
            memory: `[${msg.role.toUpperCase()}] ${msg.content}`
          }))
          
          console.log(`   ✅ Retrieved ${memories.length} recent messages from DB as fallback`)
        }
      }

      return {
        contextText: context,
        memories,
        success: true
      }
    } catch (error) {
      console.error('Error getting chat context:', error)
      return {
        contextText: '',
        memories: [],
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  /**
   * Fallback: Get recent conversation messages from database
   * Used when Mem0 search returns 0 results (handles indexing latency)
   */
  private async getRecentConversationFromDB(
    userId: string,
    canvasId: string,
    chatNodeId: string,
    limit: number
  ): Promise<{ messages: Array<{ role: string; content: string }> }> {
    try {
      const supabase = createServiceRoleClient()

      // Fetch recent messages, order by creation time descending, limit
      const { data, error } = await supabase
        .from('conversation_memory')
        .select('role, content, created_at')
        .eq('user_id', userId)
        .eq('canvas_id', canvasId)
        .eq('chat_node_id', chatNodeId)
        .order('created_at', { ascending: false })
        .limit(limit * 2) // Fetch more to account for user+assistant pairs

      if (error) {
        console.warn(`⚠️  DB fallback failed: ${error.message}`)
        return { messages: [] }
      }

      // Reverse to get chronological order (oldest first)
      const messages = (data || [])
        .reverse()
        .map(row => ({
          role: row.role as string,
          content: row.content as string
        }))

      console.log(`   📖 DB fallback retrieved ${messages.length} messages`)
      return { messages }
    } catch (error) {
      console.warn(`⚠️  DB fallback error: ${error}`)
      return { messages: [] }
    }
  }

  /**
   * Record a conversation turn (user message + assistant response)
   * This should be called AFTER getting an LLM response
   * 
   * Mem0 will automatically:
   * - Extract entities and relationships
   * - Categorize the interaction
   * - Store in long-term memory for future retrieval
   * 
   * @param params - Chat turn parameters
   * @returns Success status
   */
  async recordChatTurn(params: RecordChatTurnParams): Promise<RecordChatTurnResult> {
    try {
      const { userId, canvasId, chatNodeId, userMessage, assistantMessage } = params
      const namespace = this.createNamespace(userId, canvasId, chatNodeId)

      console.log(`💾 Recording chat turn to memory`)
      console.log(`   Namespace: ${namespace}`)
      console.log(`   User msg: ${userMessage.substring(0, 50)}...`)
      console.log(`   Response: ${assistantMessage.substring(0, 50)}...`)

      // Record the conversation using direct Mem0 API
      await this.client.addMemory({
        messages: [
          { role: 'user', content: userMessage },
          { role: 'assistant', content: assistantMessage }
        ],
        user_id: namespace,
        metadata: {
          canvasId,
          chatNodeId,
          timestamp: new Date().toISOString(),
          source: 'chat-integration'
        }
      })
      
      // Also persist raw turns into Postgres `conversation_memory` using service role
      try {
        const supabase = createServiceRoleClient()

        // Insert user turn
        await supabase.from('conversation_memory').insert({
          chat_node_id: chatNodeId,
          canvas_id: canvasId,
          user_id: userId,
          role: 'user',
          content: userMessage,
          created_at: new Date().toISOString()
        })

        // Insert assistant turn
        await supabase.from('conversation_memory').insert({
          chat_node_id: chatNodeId,
          canvas_id: canvasId,
          user_id: userId,
          role: 'assistant',
          content: assistantMessage,
          created_at: new Date().toISOString()
        })
      } catch (dbErr) {
        console.warn('Failed to persist conversation to Postgres:', dbErr)
      }
      console.log(`   ✅ Recorded successfully`)

      return { success: true }
    } catch (error) {
      console.error('Error recording chat turn:', error)
      // Return success: false but don't crash the chat
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  /**
   * Get all memories for a specific chat node
   * Useful for debugging, memory management, or showing memory history
   * 
   * @param userId - User ID
   * @param canvasId - Canvas ID
   * @param chatNodeId - Chat node ID
   * @param pageSize - Number of memories to retrieve
   * @returns List of memories with success status
   */
  async getChatNodeMemories(
    userId: string,
    canvasId: string,
    chatNodeId: string,
    _pageSize: number = 20
  ): Promise<ChatMemoryStats> {
    try {
      const namespace = this.createNamespace(userId, canvasId, chatNodeId)

      console.log(`📖 Retrieving memories for chat node`)
      console.log(`   Namespace: ${namespace}`)

      const memories = await this.client.getMemories(namespace)

      console.log(`   📚 Retrieved ${memories.length} memories`)

      return {
        userId,
        canvasId,
        chatNodeId,
        totalMemories: memories.length,
        recentMemories: memories.slice(0, 5),
        success: true
      }
    } catch (error) {
      console.error('Error retrieving chat node memories:', error)
      return {
        userId,
        canvasId,
        chatNodeId,
        totalMemories: 0,
        recentMemories: [],
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  /**
   * Clear all memories for a specific user
   * Useful for privacy/reset scenarios
   * 
   * @param userId - User ID to clear memories for
   * @returns Success status
   */
  async clearUserMemories(userId: string): Promise<{ success: boolean; error?: string }> {
    try {
      console.log(`🗑️  Clearing all memories for user: ${userId}`)

      await this.client.deleteAllMemories(userId)

      console.log(`   ✅ Cleared successfully`)

      return { success: true }
    } catch (error) {
      console.error('Error clearing user memories:', error)
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  /**
   * Search across all user memories
   * Useful for global memory search feature
   * 
   * @param userId - User ID
   * @param query - Search query
   * @param limit - Max results to return
   * @returns List of matching memories
   */
  async searchUserMemories(
    userId: string,
    query: string,
    limit: number = 10
  ): Promise<{ memories: Memory[]; success: boolean; error?: string }> {
    try {
      console.log(`🔍 Searching memories for user: ${userId}`)
      console.log(`   Query: ${query}`)

      const memories = await this.client.searchMemories({
        query,
        user_id: userId,
        limit
      })

      console.log(`   📚 Found ${memories.length} matching memories`)

      return {
        memories,
        success: true
      }
    } catch (error) {
      console.error('Error searching user memories:', error)
      return {
        memories: [],
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  /**
   * Check if Mem0 service is healthy and accessible
   * 
   * @returns Health status
   */
  async healthCheck(): Promise<boolean> {
    try {
      return await this.client.healthCheck()
    } catch {
      return false
    }
  }
}

// Export singleton instance
export const mem0ChatIntegration = new Mem0ChatIntegration()

// Export class for testing or custom instances
export default Mem0ChatIntegration
