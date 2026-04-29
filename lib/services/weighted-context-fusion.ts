/**
 * Weighted Context Fusion Service
 * 
 * Dynamically weights different context sources based on query intent and content.
 * This ensures the LLM receives the most relevant context mix (ideas, documents, memories).
 */

import type { IntentCategory } from './intent-classifier'
// import type { HybridContextResult } from './hybrid-context-retrieval'

export interface ContextWeights {
  ideaWeight: number
  documentWeight: number
  conversationWeight: number
  semanticWeight: number
}

export interface FusedContext {
  context: string
  weights: ContextWeights
  tokenCount: number
  sources: {
    ideas: number
    documents: number
    memories: number
    semantic: number
  }
}

/**
 * Compute dynamic context weights based on query characteristics
 */
export function computeContextWeights(params: {
  query: string
  intent: IntentCategory
  hasIdeas: boolean
  hasDocuments: boolean
}): ContextWeights {
  const { query, intent, hasIdeas, hasDocuments } = params
  
  console.log('   📊 Computing weights with:', { hasIdeas, hasDocuments, intent })

  // Base weights (will be normalized)
  let ideaWeight = 0.3
  let documentWeight = 0.3
  let conversationWeight = 0.2
  let semanticWeight = 0.2

  // Adjust based on query content
  const lowerQuery = query.toLowerCase()

  if (lowerQuery.includes('idea') || lowerQuery.includes('concept')) {
    ideaWeight += 0.4
    console.log('   🔍 Query mentions "idea" → boosting idea weight')
  }

  if (
    lowerQuery.includes('paper') ||
    lowerQuery.includes('document') ||
    lowerQuery.includes('research')
  ) {
    documentWeight += 0.4
    console.log('   📄 Query mentions documents → boosting document weight')
  }

  if (
    lowerQuery.includes('implement') ||
    lowerQuery.includes('build') ||
    lowerQuery.includes('create')
  ) {
    // Implementation queries need both ideas and technical docs
    ideaWeight += 0.2
    documentWeight += 0.2
    console.log('   🛠️ Query mentions implementation → boosting idea+doc weights')
  }

  if (lowerQuery.includes('what') && lowerQuery.includes('my')) {
    // "What was my idea?" - strongly favor idea context
    ideaWeight += 0.5
    conversationWeight += 0.2
    console.log('   💭 Query asks about user\'s own content → boosting idea+conversation')
  }

  // Adjust based on intent
  switch (intent) {
    case 'Idea':
      ideaWeight += 0.3
      conversationWeight += 0.2
      break
    case 'Coding':
      documentWeight += 0.3
      ideaWeight += 0.2
      break
    case 'Research':
      documentWeight += 0.4
      semanticWeight += 0.2
      break
    case 'Instruction':
      conversationWeight += 0.3
      ideaWeight += 0.1
      break
    case 'General':
      // General queries need balanced context
      conversationWeight += 0.2
      break
  }

  // Zero out weights if source is unavailable
  if (!hasIdeas) {
    conversationWeight += ideaWeight * 0.5
    semanticWeight += ideaWeight * 0.5
    ideaWeight = 0
  }

  if (!hasDocuments) {
    semanticWeight += documentWeight * 0.5
    conversationWeight += documentWeight * 0.5
    documentWeight = 0
  }

  // Normalize weights to sum to 1.0
  const total = ideaWeight + documentWeight + conversationWeight + semanticWeight
  if (total > 0) {
    ideaWeight /= total
    documentWeight /= total
    conversationWeight /= total
    semanticWeight /= total
  }

  return {
    ideaWeight,
    documentWeight,
    conversationWeight,
    semanticWeight,
  }
}

/**
 * Fuse multiple context sources with dynamic weighting
 */
export function fuseContextSources(params: {
  hybridContext: {
    topicMemories: Array<{ content: string; importance: number; is_idea: boolean }>
    semanticMemories: string[]
    documentContext: string
  }
  weights: ContextWeights
  maxTokens: number
}): FusedContext {
  const { hybridContext, weights, maxTokens } = params

  // Separate idea memories from general conversation
  const ideaMemories = hybridContext.topicMemories.filter(m => m.is_idea)
  const conversationMemories = hybridContext.topicMemories.filter(m => !m.is_idea)

  // Estimate tokens (rough heuristic: 1 token ≈ 4 characters)
  const estimateTokens = (text: string | undefined | null) => {
    if (!text) return 0
    return Math.ceil(text.length / 4)
  }

  // Allocate token budget per source
  const budgets = {
    ideas: Math.floor(maxTokens * weights.ideaWeight),
    documents: Math.floor(maxTokens * weights.documentWeight),
    conversation: Math.floor(maxTokens * weights.conversationWeight),
    semantic: Math.floor(maxTokens * weights.semanticWeight),
  }

  console.log('   📊 Context budgets:', JSON.stringify(budgets, null, 2))

  // Build context sections
  const sections: string[] = []
  let totalTokens = 0
  const sources = { ideas: 0, documents: 0, memories: 0, semantic: 0 }

  // 1. Ideas (highest priority for "what was my idea?" queries)
  if (budgets.ideas > 0 && ideaMemories.length > 0) {
    const ideaTexts: string[] = []
    let ideaTokens = 0

    for (const memory of ideaMemories.sort((a, b) => b.importance - a.importance)) {
      const text = memory.content
      if (!text) continue // Skip memories with no content
      const tokens = estimateTokens(text)
      if (ideaTokens + tokens <= budgets.ideas) {
        ideaTexts.push(text)
        ideaTokens += tokens
        sources.ideas++
      } else {
        break
      }
    }

    if (ideaTexts.length > 0) {
      sections.push(`[USER IDEAS]\n${ideaTexts.join('\n\n')}`)
      totalTokens += ideaTokens
    }
  }

  // 2. Documents
  if (budgets.documents > 0 && hybridContext.documentContext && hybridContext.documentContext.length > 0) {
    const docText = hybridContext.documentContext.substring(
      0,
      budgets.documents * 4 // Convert tokens to chars
    )
    if (docText.length > 0) {
      sections.push(`[DOCUMENTS]\n${docText}`)
      totalTokens += estimateTokens(docText)
      sources.documents++
    }
  }

  // 3. Conversation memories
  if (budgets.conversation > 0 && conversationMemories.length > 0) {
    const memoryTexts: string[] = []
    let memoryTokens = 0

    for (const memory of conversationMemories.sort((a, b) => b.importance - a.importance)) {
      const text = memory.content
      if (!text) continue // Skip memories with no content
      const tokens = estimateTokens(text)
      if (memoryTokens + tokens <= budgets.conversation) {
        memoryTexts.push(text)
        memoryTokens += tokens
        sources.memories++
      } else {
        break
      }
    }

    if (memoryTexts.length > 0) {
      sections.push(`[CONVERSATION HISTORY]\n${memoryTexts.join('\n\n')}`)
      totalTokens += memoryTokens
    }
  }

  // 4. Semantic memories (Mem0 / idea anchors)
  if (budgets.semantic > 0 && hybridContext.semanticMemories.length > 0) {
    const semanticText = hybridContext.semanticMemories
      .join('\n\n')
      .substring(0, budgets.semantic * 4)
    if (semanticText.length > 0) {
      sections.push(`[SEMANTIC CONTEXT]\n${semanticText}`)
      totalTokens += estimateTokens(semanticText)
      sources.semantic = hybridContext.semanticMemories.length
    }
  }

  const finalContext = sections.join('\n\n---\n\n')

  console.log('   ✅ Fused context:', {
    totalTokens,
    sections: sections.length,
    sources,
  })

  return {
    context: finalContext,
    weights,
    tokenCount: totalTokens,
    sources,
  }
}
