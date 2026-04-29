/**
 * Hybrid Context Retrieval Service
 * 
 * Combines:
 * 1. Topic-aware retrieval from conversation_turns (entity-based)
 * 2. Semantic search from Mem0 (similarity-based)
 * 3. Document search from Supabase (keyword/semantic)
 * 
 * This fixes the context loss bug by retrieving memories based on
 * topic continuity and entity matching, not just semantic similarity.
 */

import { createServiceRoleClient } from '@/lib/supabase/server'
import { mem0ChatIntegration } from './mem0-chat-integration'
import type { IntentCategory } from './intent-classifier'

interface Entity {
  name: string
  type: string
  canonical_form?: string
  description?: string
  confidence?: number
}

interface TopicMemory {
  id: string
  role: 'user' | 'assistant'
  content: string
  topic_cluster: string
  entities: Entity[]
  keywords: string[]
  importance: number
  is_idea: boolean
  is_question: boolean
  is_instruction: boolean
  created_at: string
}

export interface HybridContextResult {
  topicMemories: TopicMemory[]
  semanticMemories: string[]
  documentContext: string
  totalRelevanceScore: number
  metadata: {
    topicCount: number
    semanticCount: number
    documentCount: number
    dominantTopic?: string
  }
}

export class HybridContextRetrievalService {
  private supabase = createServiceRoleClient()

  /**
   * Retrieve context using hybrid approach:
   * 1. Get current topic cluster from recent messages
   * 2. Retrieve topic-related memories from conversation_turns
   * 3. Get semantic memories from Mem0
   * 4. Weight and combine results
   */
  async retrieveHybridContext(params: {
    userId: string
    canvasId: string
    chatNodeId: string
    query: string
    intent: IntentCategory
    maxTopicMemories?: number
    maxSemanticMemories?: number
  }): Promise<HybridContextResult> {
    const {
      userId,
      canvasId,
      chatNodeId,
      query,
      intent,
      maxTopicMemories = 10,
      maxSemanticMemories = 10,
    } = params

    try {
      console.log(`\n🔍 === HYBRID CONTEXT RETRIEVAL ===`)
      console.log(`   Query: ${query.substring(0, 80)}...`)
      console.log(`   Intent: ${intent}`)

      // Step 1: Get recent topic cluster
      const recentMemories = await this.getRecentMemories({
        userId,
        canvasId,
        chatNodeId,
        limit: 5 // Increased from 3 to catch more context
      })

      const currentTopic = this.extractDominantTopic(recentMemories)
      console.log(`   Current topic: ${currentTopic || 'none detected'}`)

      // Step 1b: If no clear topic or topic is 'general', search for query-relevant topics
      let relevantTopics: string[] = currentTopic ? [currentTopic] : []

      if (!currentTopic || currentTopic === 'general') {
        // Search for topics that match query keywords
        const queryKeywords = query.toLowerCase().match(/\b(idea|startup|project|cost|implement|pdf|chat|app)\b/g) || []
        if (queryKeywords.length > 0) {
          const allTopics = await this.getAllUserTopics({ userId, canvasId, chatNodeId })
          const matchingTopics = allTopics.filter(topic =>
            queryKeywords.some(kw => topic.toLowerCase().includes(kw))
          )
          if (matchingTopics.length > 0) {
            relevantTopics = [...relevantTopics, ...matchingTopics]
            console.log(`   🔍 Found query-relevant topics: ${matchingTopics.join(', ')}`)
          }
        }
      }

      // Step 2: Extract entities from query for entity-based matching
      const queryEntities = this.extractSimpleEntities(query)
      console.log(`   Query entities: ${queryEntities.join(', ') || 'none'}`)

      // Step 3: Expand query using entity graph (semantic linkage)
      // expandedQuery = query (expansion disabled)
      let expandedQuery = query
      /*
      if (queryEntities.length > 0) {
        try {
          expandedQuery = await expandQueryWithGraph(
            query,
            queryEntities,
            userId,
            canvasId,
            chatNodeId
          )
          if (expandedQuery !== query) {
            console.log(`   🔗 Query expanded with graph links: ${expandedQuery.substring(query.length, query.length + 50)}...`)
          }
        } catch (err) {
          console.warn('   Entity graph expansion failed (non-blocking):', err)
        }
      }
      */

      // Step 4: Retrieve idea anchors for current topic
      const ideaAnchors: any[] = []
      /*
      const ideaAnchors = currentTopic
        ? await getIdeaAnchors(userId, canvasId, chatNodeId, [currentTopic])
        : []
      
      if (ideaAnchors.length > 0) {
        console.log(`   💡 Found ${ideaAnchors.length} idea anchor(s) for topic`)
      }
      */

      // Step 5: Retrieve topic-related memories (from all relevant topics)
      let topicMemories: TopicMemory[] = []

      if (relevantTopics.length > 0) {
        for (const topic of relevantTopics) {
          const memories = await this.retrieveByTopic({
            userId,
            canvasId,
            chatNodeId,
            topicCluster: topic,
            limit: Math.ceil(maxTopicMemories / relevantTopics.length)
          })
          topicMemories.push(...memories)
        }

        // Deduplicate by id and sort by importance
        const seen = new Set<string>()
        topicMemories = topicMemories
          .filter(m => {
            if (seen.has(m.id)) return false
            seen.add(m.id)
            return true
          })
          .sort((a, b) => b.importance - a.importance)
          .slice(0, maxTopicMemories)
      }

      console.log(`   Topic memories: ${topicMemories.length}${relevantTopics.length > 1 ? ` (from ${relevantTopics.length} topics)` : ''}`)

      // Debug: Log retrieved memories to verify content
      if (topicMemories.length > 0) {
        console.log(`   📝 Sample memory content (first):`, topicMemories[0].content?.substring(0, 100) || 'EMPTY')
      }

      // Step 6: Get semantic memories from Mem0 using expanded query
      let semanticMemories: string[] = []
      try {
        const mem0Result = await mem0ChatIntegration.getContextForChat({
          userId,
          canvasId,
          chatNodeId,
          query: expandedQuery, // Use expanded query for better semantic matching
          maxResults: 3
        })
        semanticMemories = mem0Result.contextText ? [mem0Result.contextText] : []
        console.log(`   Semantic memories: ${semanticMemories.length}`)
      } catch (err) {
        console.warn('   Mem0 retrieval failed, using topic-only:', err)
      }

      // Step 7: Score and rank topic memories by relevance
      const scoredMemories = this.scoreMemoriesByRelevance({
        memories: topicMemories,
        query: expandedQuery, // Score against expanded query
        queryEntities,
        currentTopic
      })

      // Step 8: Prepend idea anchors to context (these are canonical idea nodes)
      const anchorContext = ideaAnchors.map(anchor =>
        `[IDEA ANCHOR: ${anchor.topic_cluster}] ${anchor.summary} [Entities: ${anchor.entities.join(', ')}]`
      ).join('\n\n')

      // Step 9: Compute total relevance score
      const totalRelevanceScore = scoredMemories.reduce((sum, m) => sum + m.relevanceScore, 0)

      console.log(`   Total relevance: ${totalRelevanceScore.toFixed(2)}`)
      console.log(`   ✅ Hybrid retrieval complete`)

      return {
        topicMemories: scoredMemories.map(m => m.memory),
        semanticMemories: anchorContext ? [anchorContext, ...semanticMemories] : semanticMemories,
        documentContext: '', // Filled by context orchestrator
        totalRelevanceScore,
        metadata: {
          topicCount: topicMemories.length,
          semanticCount: semanticMemories.length + (anchorContext ? 1 : 0),
          documentCount: 0,
          dominantTopic: currentTopic || undefined
        }
      }
    } catch (error) {
      console.error('Hybrid context retrieval failed:', error)
      return {
        topicMemories: [],
        semanticMemories: [],
        documentContext: '',
        totalRelevanceScore: 0,
        metadata: {
          topicCount: 0,
          semanticCount: 0,
          documentCount: 0
        }
      }
    }
  }

  /**
   * Get all unique topic clusters for a user/canvas/chatNode
   */
  private async getAllUserTopics(params: {
    userId: string
    canvasId: string
    chatNodeId: string
  }): Promise<string[]> {
    const { userId, canvasId, chatNodeId } = params

    const { data, error } = await this.supabase
      .from('conversation_turns')
      .select('metadata')
      .eq('user_id', userId)
      .eq('canvas_id', canvasId)
      .eq('chat_node_id', chatNodeId)
      .not('metadata->>topic_cluster', 'is', null)
      .order('created_at', { ascending: false })
      .limit(50) // Get recent topics

    if (error) {
      console.error('Failed to get user topics:', error)
      return []
    }

    const topics = new Set<string>()
    for (const row of data || []) {
      const topic = row.metadata?.topic_cluster
      if (topic && topic !== 'general') {
        topics.add(topic)
      }
    }

    return Array.from(topics)
  }

  /**
   * Get recent memories to detect current topic
   */
  private async getRecentMemories(params: {
    userId: string
    canvasId: string
    chatNodeId: string
    limit: number
  }): Promise<TopicMemory[]> {
    const { userId, canvasId, chatNodeId, limit } = params

    const { data, error } = await this.supabase
      .from('conversation_turns')
      .select('*')
      .eq('user_id', userId)
      .eq('canvas_id', canvasId)
      .eq('chat_node_id', chatNodeId)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error) {
      console.error('Failed to get recent memories:', error)
      return []
    }

    return (data || []).map((row: any) => this.parseTopicMemory(row))
  }

  /**
   * Retrieve memories by topic cluster and/or entities
   */
  private async retrieveByTopic(params: {
    userId: string
    canvasId: string
    chatNodeId: string
    topicCluster: string
    entities?: string[]
    limit?: number
  }): Promise<TopicMemory[]> {
    const { userId, canvasId, chatNodeId, topicCluster, entities, limit = 10 } = params

    let query = this.supabase
      .from('conversation_turns')
      .select('*')
      .eq('user_id', userId)
      .eq('canvas_id', canvasId)
      .eq('chat_node_id', chatNodeId)
      .eq('metadata->>topic_cluster', topicCluster)

    // Filter by entities if provided
    if (entities && entities.length > 0) {
      // Use JSONB contains operator to match entities
      query = query.contains('metadata->entities', entities.map(e => ({ name: e })))
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error) {
      console.error('Failed to retrieve by topic:', error)
      return []
    }

    return (data || []).map((row: any) => this.parseTopicMemory(row))
  }

  /**
   * Extract dominant topic from recent memories
   */
  private extractDominantTopic(memories: TopicMemory[]): string | null {
    if (memories.length === 0) return null

    // Count topic occurrences
    const topicCounts = new Map<string, number>()
    for (const memory of memories) {
      const topic = memory.topic_cluster
      if (topic) {
        topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1)
      }
    }

    // Return most frequent topic
    let maxCount = 0
    let dominantTopic: string | null = null
    for (const [topic, count] of topicCounts) {
      if (count > maxCount) {
        maxCount = count
        dominantTopic = topic
      }
    }

    return dominantTopic
  }

  /**
   * Extract simple entities from query (nouns, capitalized words)
   */
  private extractSimpleEntities(query: string): string[] {
    // Simple heuristic: capitalized words and important nouns
    const words = query.split(/\s+/)
    const entities: string[] = []

    for (const word of words) {
      const cleaned = word.replace(/[^\w]/g, '')
      // Capitalized words or known important terms
      if (/^[A-Z]/.test(cleaned) && cleaned.length > 2) {
        entities.push(cleaned.toLowerCase())
      }
    }

    return entities
  }

  /**
   * Score memories by relevance to query
   */
  private scoreMemoriesByRelevance(params: {
    memories: TopicMemory[]
    query: string
    queryEntities: string[]
    currentTopic: string | null
  }): Array<{ memory: TopicMemory; relevanceScore: number }> {
    const { memories, query, queryEntities, currentTopic } = params

    const scored = memories.map(memory => {
      let score = memory.importance // Base score from importance (0-1)

      // Boost for topic match
      if (currentTopic && memory.topic_cluster === currentTopic) {
        score += 0.3
      }

      // Boost for entity overlap
      const memoryEntityNames = memory.entities.map(e => e.name.toLowerCase())
      const entityOverlap = queryEntities.filter(qe =>
        memoryEntityNames.some(me => me.includes(qe) || qe.includes(me))
      ).length
      score += entityOverlap * 0.2

      // Boost for keyword overlap
      const queryLower = query.toLowerCase()
      const keywordOverlap = memory.keywords.filter(k =>
        queryLower.includes(k.toLowerCase())
      ).length
      score += keywordOverlap * 0.1

      // Boost for idea/instruction flags
      if (memory.is_idea) score += 0.2
      if (memory.is_instruction) score += 0.15

      // Recency decay (older = less relevant)
      const ageMinutes = (Date.now() - new Date(memory.created_at).getTime()) / (1000 * 60)
      const recencyFactor = Math.exp(-ageMinutes / 1440) // Decay over 24h
      score *= (0.5 + 0.5 * recencyFactor) // 0.5-1.0 multiplier

      return { memory, relevanceScore: score }
    })

    // Sort by relevance score descending
    return scored.sort((a, b) => b.relevanceScore - a.relevanceScore)
  }

  /**
   * Parse database row into TopicMemory
   */
  private parseTopicMemory(row: any): TopicMemory {
    const metadata = row.metadata || {}
    // Use content_clean (processed text) or fall back to content_raw
    const content = row.content_clean || row.content_raw || row.content || ''
    return {
      id: row.id,
      role: row.role,
      content,
      topic_cluster: metadata.topic_cluster || '',
      entities: metadata.entities || [],
      keywords: metadata.keywords || [],
      importance: metadata.importance || 0,
      is_idea: metadata.is_idea || false,
      is_question: metadata.is_question || false,
      is_instruction: metadata.is_instruction || false,
      created_at: row.created_at
    }
  }

  /**
   * Format topic memories for LLM context
   */
  formatTopicMemoriesForContext(memories: TopicMemory[]): string {
    if (memories.length === 0) return ''

    const formatted = memories.map(m => {
      const flags = []
      if (m.is_idea) flags.push('💡 Idea')
      if (m.is_question) flags.push('❓ Question')
      if (m.is_instruction) flags.push('📋 Instruction')

      const flagStr = flags.length > 0 ? ` [${flags.join(', ')}]` : ''
      const entities = m.entities.length > 0
        ? `\nEntities: ${m.entities.map(e => e.name).join(', ')}`
        : ''

      return `**${m.role === 'user' ? 'You' : 'Assistant'}**${flagStr}:\n${m.content}${entities}`
    })

    return formatted.join('\n\n---\n\n')
  }
}

// Singleton instance
let instance: HybridContextRetrievalService | null = null

export function getHybridContextRetrieval(): HybridContextRetrievalService {
  if (!instance) {
    instance = new HybridContextRetrievalService()
  }
  return instance
}
