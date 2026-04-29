/**
 * COREFERENCE RESOLUTION SERVICE
      }
    ],
      // GPT-5-mini enforces default sampling; avoid passing temperature
      max_completion_tokens: 2000
    })
 *   λ₁·sim(e_query, e_r) +
 *   λ₂·sim(e_query, last_assistant_msg) +
 *   λ₃·graph_connectivity(r, current_topic)
 * ]
 * 
 * Where:
 * - λ₁ = 0.5 (semantic similarity weight)
 * - λ₂ = 0.3 (recency weight)
 * - λ₃ = 0.2 (graph connectivity weight)
 */

import OpenAI from 'openai'
import { createServiceRoleClient } from '@/lib/supabase/server'
// import { getRecentEntities } from './entity-extraction-service'
import { captureAIGeneration, captureAIEmbedding } from '@/lib/integrations/posthog-client'

// Lazy initialization to support environment variable loading in tests
let openaiInstance: OpenAI | null = null

function getOpenAI(): OpenAI {
  if (!openaiInstance) {
    openaiInstance = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY!
    })
  }
  return openaiInstance
}

// Helper to get Supabase client (uses service role to bypass RLS)
function getSupabase() {
  return createServiceRoleClient()
}

// =====================================================
// TYPES
// =====================================================

export interface CoreferenceResolution {
  originalQuery: string
  rewrittenQuery: string
  pronouns: PronounResolution[]
  confidence: number
  method: 'semantic_similarity' | 'graph_connectivity' | 'recency' | 'hybrid'
}

export interface PronounResolution {
  pronoun: string
  position: number
  resolvedEntity: string
  entityId?: string
  confidence: number
}

// Pronouns to detect
const PRONOUNS = [
  'it', 'its', 'that', 'this', 'these', 'those',
  'he', 'him', 'his', 'she', 'her', 'hers',
  'they', 'them', 'their', 'theirs'
]

// =====================================================
// PRONOUN DETECTION
// =====================================================

/**
 * Detect pronouns in query
 */
function detectPronouns(query: string): { pronoun: string; position: number }[] {
  const words = query.toLowerCase().split(/\s+/)
  const found: { pronoun: string; position: number }[] = []

  words.forEach((word, idx) => {
    const cleanWord = word.replace(/[.,!?;:]/, '')
    if (PRONOUNS.includes(cleanWord)) {
      found.push({ pronoun: cleanWord, position: idx })
    }
  })

  return found
}

// =====================================================
// SEMANTIC SIMILARITY RESOLUTION
// =====================================================

/**
 * Resolve pronoun using semantic similarity
 * Implements: argmax sim(e_query, e_entity)
 */
async function resolveBySemanticSimilarity(
  query: string,
  conversationId: string,
  topicCluster?: string
): Promise<PronounResolution | null> {
  const supabase = getSupabase()

  try {
    // Generate query embedding
    const queryEmbedding = await generateEmbedding(query)

    // Get recent entities from current topic
    let entityQuery = supabase
      .from('conversation_entities')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('last_mentioned_at', { ascending: false })
      .limit(20)

    if (topicCluster) {
      entityQuery = entityQuery.eq('topic_cluster', topicCluster)
    }

    const { data: entities } = await entityQuery

    if (!entities || entities.length === 0) {
      return null
    }

    // Calculate similarities
    const scores = entities.map(entity => ({
      entity,
      similarity: cosineSimilarity(queryEmbedding, entity.embedding)
    }))

    // Get top match
    scores.sort((a, b) => b.similarity - a.similarity)
    const best = scores[0]

    console.log(`   🎯 Top entity matches:`)
    scores.slice(0, 3).forEach((s, i) => {
      console.log(`      ${i + 1}. ${s.entity.entity_name} (${s.similarity.toFixed(3)})`)
    })

    if (best.similarity > 0.6) {
      return {
        pronoun: 'it', // Will be replaced with actual detected pronoun
        position: 0,
        resolvedEntity: best.entity.entity_name,
        entityId: best.entity.id,
        confidence: best.similarity
      }
    }

    return null
  } catch (error) {
    console.error('❌ Semantic similarity resolution failed:', error)
    return null
  }
}

/**
 * Resolve using GPT-5-mini for complex cases
 */
async function resolveByLLM(
  query: string,
  conversationContext: string,
  recentEntities: any[],
  userId?: string
): Promise<PronounResolution | null> {
  try {
    const traceId = `trace-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const startTime = Date.now()

    const entityList = recentEntities
      .slice(0, 10)
      .map(e => `- ${e.entity_name} (${e.entity_type}): ${e.description || 'no description'}`)
      .join('\n')

    const prompt = `You are a coreference resolution expert. Resolve pronouns to entities.

Recent conversation context:
${conversationContext}

Recent entities mentioned:
${entityList}

Current query: "${query}"

Identify which entity the pronoun in the query refers to. Return JSON only:
{
  "pronoun": "it",
  "resolved_entity": "Jarvis",
  "confidence": 0.95,
  "reasoning": "User asked about Iron Man, assistant mentioned Jarvis, now asking 'how to build it' clearly refers to Jarvis"
}

If no pronoun or unclear, return: {"pronoun": null, "resolved_entity": null, "confidence": 0}`

    const response = await getOpenAI().chat.completions.create({
      model: 'gpt-5-mini',
      messages: [
        {
          role: 'system',
          content: 'You are an expert at resolving references. Return only valid JSON.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      // Increase allowed completion length for complex coreference resolution
      max_completion_tokens: 2000
    })

    const latency = Date.now() - startTime
    const inputTokens = Math.ceil((conversationContext.length + entityList.length + prompt.length) / 4) + 100
    const outputTokens = response.usage?.completion_tokens || Math.ceil((response.choices[0].message.content || '').length / 4)
    const cost = (inputTokens * 0.25 + outputTokens * 2.00) / 1_000_000

    // Capture to PostHog
    try {
      if (userId) {
        await captureAIGeneration({
          $ai_model: 'gpt-5-mini',
          $ai_input_tokens: inputTokens,
          $ai_output_tokens: outputTokens,
          $ai_latency: latency,
          $ai_total_cost_usd: cost,
          user_id: userId,
          trace_id: traceId,
          mode: 'coreference-resolution'
        }, userId)
      }
    } catch (e: any) {
      console.error('Coreference resolution failed to capture event:', e)
    }

    const content = response.choices[0].message.content?.trim() || '{}'
    const jsonContent = content
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim()

    const result = JSON.parse(jsonContent)

    if (result.pronoun && result.resolved_entity && result.confidence > 0.6) {
      return {
        pronoun: result.pronoun,
        position: 0,
        resolvedEntity: result.resolved_entity,
        confidence: result.confidence
      }
    }

    return null
  } catch (error) {
    console.error('❌ LLM-based resolution failed:', error)
    return null
  }
}

// =====================================================
// MAIN COREFERENCE RESOLUTION
// =====================================================

/**
 * Main entry point: Resolve coreferences in query
 */
export async function resolveCoreferences(
  query: string,
  conversationId: string,
  conversationContext: string,
  topicCluster?: string
): Promise<CoreferenceResolution> {
  console.log('\n🔗 COREFERENCE RESOLUTION')
  console.log(`   Query: "${query}"`)

  // 1. Detect pronouns
  const pronouns = detectPronouns(query)

  if (pronouns.length === 0) {
    console.log('   ✅ No pronouns detected - query is explicit')
    return {
      originalQuery: query,
      rewrittenQuery: query,
      pronouns: [],
      confidence: 1.0,
      method: 'semantic_similarity'
    }
  }

  console.log(`   🔍 Detected pronouns: ${pronouns.map(p => p.pronoun).join(', ')}`)

  // 2. Get recent entities
  // const recentEntities = await getRecentEntities(conversationId, 10)
  const recentEntities: any[] = []

  if (recentEntities.length === 0) {
    console.log('   ⚠️  No entities in memory - cannot resolve')
    return {
      originalQuery: query,
      rewrittenQuery: query,
      pronouns: [],
      confidence: 0,
      method: 'semantic_similarity'
    }
  }

  console.log(`   📚 Recent entities: ${recentEntities.map(e => e.entity_name).join(', ')}`)

  // 3. Try semantic similarity first (fast)
  let resolution = await resolveBySemanticSimilarity(query, conversationId, topicCluster)

  // 4. Fallback to LLM if needed (more accurate but slower)
  if (!resolution || resolution.confidence < 0.7) {
    console.log('   🤖 Using LLM for complex resolution...')
    resolution = await resolveByLLM(query, conversationContext, recentEntities)
  }

  if (!resolution) {
    console.log('   ❌ Could not resolve pronoun')
    return {
      originalQuery: query,
      rewrittenQuery: query,
      pronouns: [],
      confidence: 0,
      method: 'semantic_similarity'
    }
  }

  // 5. Rewrite query
  const rewrittenQuery = rewriteQueryWithEntity(
    query,
    pronouns[0].pronoun,
    resolution.resolvedEntity
  )

  console.log(`   ✅ Resolved: "${pronouns[0].pronoun}" → "${resolution.resolvedEntity}"`)
  console.log(`   📝 Rewritten: "${rewrittenQuery}"`)

  // 6. Store coreference link
  await storeCoreference(
    conversationId,
    pronouns[0].pronoun,
    resolution.resolvedEntity,
    resolution.entityId,
    resolution.confidence,
    topicCluster || 'unknown'
  )

  return {
    originalQuery: query,
    rewrittenQuery,
    pronouns: [resolution],
    confidence: resolution.confidence,
    method: 'hybrid'
  }
}

// =====================================================
// QUERY REWRITING
// =====================================================

/**
 * Rewrite query by replacing pronoun with entity name
 */
function rewriteQueryWithEntity(
  query: string,
  pronoun: string,
  entityName: string
): string {
  // Simple replacement (can be made more sophisticated)
  const regex = new RegExp(`\\b${pronoun}\\b`, 'gi')
  return query.replace(regex, entityName)
}

// =====================================================
// STORAGE
// =====================================================

/**
 * Store coreference resolution in database
 */
async function storeCoreference(
  conversationId: string,
  pronoun: string,
  resolvedEntityName: string,
  resolvedEntityId: string | undefined,
  confidence: number,
  topicCluster: string
): Promise<void> {
  const supabase = getSupabase()

  try {
    await supabase
      .from('conversation_coreferences')
      .insert({
        conversation_id: conversationId,
        message_id: `msg_${Date.now()}`,
        pronoun,
        resolved_entity_id: resolvedEntityId,
        resolved_entity_name: resolvedEntityName,
        confidence,
        topic_cluster: topicCluster,
        resolution_method: 'hybrid'
      })

    console.log(`   💾 Stored coreference: ${pronoun} → ${resolvedEntityName}`)
  } catch (error) {
    console.error('❌ Failed to store coreference:', error)
  }
}

// =====================================================
// UTILITIES
// =====================================================

async function generateEmbedding(text: string, userId?: string): Promise<number[]> {
  try {
    const traceId = `trace-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const startTime = Date.now()

    const response = await getOpenAI().embeddings.create({
      model: 'text-embedding-3-large',  // UPGRADED from text-embedding-3-small
      input: text,
      dimensions: 2000  // HNSW max limit (reduced from 3072)
    })

    const latency = Date.now() - startTime
    const inputTokens = Math.ceil(text.length / 4)
    const cost = (inputTokens * 0.13) / 1_000_000

    // Capture to PostHog
    try {
      if (userId) {
        await captureAIEmbedding({
          $ai_model: 'text-embedding-3-large',
          $ai_input_tokens: inputTokens,
          $ai_latency: latency,
          $ai_total_cost_usd: cost,
          user_id: userId,
          trace_id: traceId,
          mode: 'coreference-embedding'
        }, userId)
      }
    } catch (error) {
      console.error('[CoreferenceEmbedding] Failed to capture event:', error)
    }

    return response.data[0].embedding
  } catch (error) {
    console.error('❌ Embedding generation failed:', error)
    return new Array(2000).fill(0)  // HNSW max limit
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length !== b.length) return 0

  let dotProduct = 0
  let normA = 0
  let normB = 0

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB)
  return denominator === 0 ? 0 : dotProduct / denominator
}
