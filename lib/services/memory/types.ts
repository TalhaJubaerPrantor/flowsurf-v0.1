/**
 * FLOWSURF MEMORY SYSTEM - TYPE DEFINITIONS
 * 
 * Two-layer memory architecture modeled after ChatGPT/Claude:
 * 1. Short-term: Redis (fast, recent, TTL 7 days)
 * 2. Long-term: PostgreSQL (compressed summaries, permanent)
 */

export interface MemoryRecord {
  user_id: string
  conversation_id: string  // chat_node_id
  timestamp: Date
  message_type: 'user' | 'assistant' | 'system'
  content: string
  embedding?: number[]  // Optional for short-term, required for long-term
  summary?: string  // Generated during compression
  metadata: {
    canvas_id: string
    topic?: string
    importance?: number  // 0-1, higher = more likely to persist
    entities?: string[]  // Extracted entities (people, places, concepts)
    sentiment?: 'positive' | 'negative' | 'neutral'
    // RAG-specific metadata
    chunk_count?: number  // How many chunks were retrieved
    strategy?: string  // Retrieval strategy used ('light', 'moderate', 'comprehensive')
    [key: string]: unknown  // Allow additional custom metadata
  }
}

export interface ConversationContext {
  short_term: MemoryRecord[]  // Recent turns from Redis
  long_term: MemorySummary[]  // Compressed historical context
  total_turns: number
  session_start?: Date
}

export interface MemorySummary {
  id: string
  user_id: string
  conversation_id: string
  summary: string  // LLM-generated summary of clustered messages
  embedding: number[]  // Averaged embedding for retrieval
  importance: number  // Calculated importance score
  time_range: {
    start: Date
    end: Date
  }
  message_count: number  // How many messages compressed
  topics: string[]
  created_at: Date
}

export interface MemoryRetrievalOptions {
  k?: number  // Number of memories to retrieve
  time_window?: number  // Hours to look back (for short-term)
  min_importance?: number  // Minimum importance score (for long-term)
  include_long_term?: boolean  // Whether to retrieve compressed summaries
}

export interface MemoryConfig {
  redis: {
    url: string
    ttl_days: number  // Default 7
    max_memories_per_conversation: number  // Default 100
  }
  postgres: {
    table: 'conversation_memory_summaries'
  }
  summarization: {
    batch_size: number  // Default 500 messages/day
    min_messages_for_summary: number  // Default 10
    importance_threshold: number  // Default 0.7 for pinning
  }
}
