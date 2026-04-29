/**
 * In-Memory RAG Service
 * 
 * Provides instant "Ready for Chat" capability using browser-based RAG.
 * Uses OpenAI embeddings for semantic similarity search.
 * 
 * This is Phase 1 of the two-phase processing:
 * - Phase 1 (this): Fast, in-memory, client-side
 * - Phase 2: Persistent, server-side, Supabase pgvector
 * 
 * @module in-memory-rag
 */

// Local definition of PDFChunk since client-chunking.ts is deprecated
export interface PDFChunk {
    chunkId: string
    text: string
    pageNumber: number
    pageNumbers: number[]
}
import OpenAI from 'openai'
import { captureAIGeneration, captureAIEmbedding } from '@/lib/integrations/posthog-client'

/**
 * Generate a unique trace ID for request correlation
 */
function generateTraceId(): string {
    return `trace-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
}

/**
 * Indexed document stored in memory
 */
export interface IndexedDocument {
    documentId: string
    fileName: string
    chunks: PDFChunk[]
    embeddings: number[][]
    indexedAt: Date
    status: 'indexing' | 'ready' | 'error'
    errorMessage?: string
}

/**
 * Citation pointing to source location
 */
export interface Citation {
    /** Citation index (1, 2, 3...) */
    index: number
    /** Chunk ID for reference */
    chunkId: string
    /** Primary page number */
    pageNumber: number
    /** All pages this chunk spans */
    pageNumbers: number[]
    /** Preview of the source text */
    textPreview: string
    /** Relevance score (0-1) */
    relevanceScore: number
}

/**
 * Response from RAG query
 */
export interface RAGResponse {
    answer: string
    citations: Citation[]
    source: 'in-memory' | 'persistent'
    tokensUsed?: { prompt: number; completion: number }
}

/**
 * Message for conversation history
 */
export interface ChatMessage {
    role: 'user' | 'assistant' | 'system'
    content: string
}

/**
 * Compute cosine similarity between two vectors
 */
function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
        throw new Error('Vectors must have same length')
    }

    let dotProduct = 0
    let normA = 0
    let normB = 0

    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i]
        normA += a[i] * a[i]
        normB += b[i] * b[i]
    }

    const magnitude = Math.sqrt(normA) * Math.sqrt(normB)

    if (magnitude === 0) return 0

    return dotProduct / magnitude
}

/**
 * In-Memory RAG Service for instant chat
 * 
 * @example
 * ```typescript
 * const rag = new InMemoryRAGService()
 * await rag.indexDocument(chunks)
 * const response = await rag.query(documentId, "What is this about?")
 * console.log(response.answer)
 * ```
 */
export class InMemoryRAGService {
    private documentStore: Map<string, IndexedDocument> = new Map()
    private openai: OpenAI | null = null
    // UPGRADED: Using text-embedding-3-large with reduced dimensions
    private embeddingModel = 'text-embedding-3-large'
    private embeddingDimensions = 2000  // HNSW max limit
    private chatModel = 'gpt-5-mini'

    constructor() {
        // OpenAI client will be initialized on first use
        // This allows the service to be imported without requiring API key immediately
    }

    /**
     * Initialize OpenAI client
     * Uses NEXT_PUBLIC_OPENAI_API_KEY for client-side access
     */
    private getOpenAI(): OpenAI {
        if (!this.openai) {
            const apiKey = typeof window !== 'undefined'
                ? (window as unknown as { OPENAI_API_KEY?: string }).OPENAI_API_KEY ||
                process.env.OPENAI_API_KEY
                : process.env.OPENAI_API_KEY

            if (!apiKey) {
                throw new Error('OpenAI API key not found.')
            }

            this.openai = new OpenAI({
                apiKey,
                dangerouslyAllowBrowser: true // Required for client-side usage
            })
        }
        return this.openai
    }

    /**
     * Generate embeddings for texts in batches
     * Captures embedding events to PostHog for cost tracking
     */
    private async generateEmbeddings(texts: string[], traceId?: string): Promise<number[][]> {
        const openai = this.getOpenAI()
        const batchSize = 100 // OpenAI allows up to 2048
        const embeddings: number[][] = []
        const userId = 'system-in-memory-rag'
        const operationTraceId = traceId || generateTraceId()

        for (let i = 0; i < texts.length; i += batchSize) {
            const batch = texts.slice(i, i + batchSize)
            const startTime = Date.now()

            const response = await openai.embeddings.create({
                model: this.embeddingModel,
                input: batch,
                dimensions: this.embeddingDimensions  // 2000 dims
            })

            const latency = Date.now() - startTime

            // Estimate tokens (roughly 1 token per 4 characters)
            const estimatedInputTokens = Math.ceil(
                batch.reduce((sum, text) => sum + text.length, 0) / 4
            )

            // Calculate cost for text-embedding-3-large ($0.13 per 1M tokens)
            const cost = (estimatedInputTokens * 0.13) / 1_000_000

            // Capture embedding event for analytics
            try {
                await captureAIEmbedding({
                    $ai_model: this.embeddingModel,
                    $ai_input_tokens: estimatedInputTokens,
                    $ai_latency: latency,
                    $ai_total_cost_usd: cost,
                    user_id: userId,
                    trace_id: operationTraceId,
                    batch_size: batch.length
                }, userId)
            } catch (error) {
                console.error('[InMemoryRAG] Failed to capture embedding event:', error)
            }

            for (const item of response.data) {
                embeddings.push(item.embedding)
            }
        }

        return embeddings
    }

    /**
     * Index a document for RAG queries
     * 
     * @param documentId - Unique document ID
     * @param fileName - Original file name
     * @param chunks - Text chunks from client-side chunking
     */
    async indexDocument(
        documentId: string,
        fileName: string,
        chunks: PDFChunk[]
    ): Promise<void> {
        const traceId = generateTraceId()

        // Mark as indexing
        this.documentStore.set(documentId, {
            documentId,
            fileName,
            chunks,
            embeddings: [],
            indexedAt: new Date(),
            status: 'indexing'
        })

        try {
            // Generate embeddings for all chunks
            const texts = chunks.map(chunk => chunk.text)
            const embeddings = await this.generateEmbeddings(texts, traceId)

            // Update with embeddings
            this.documentStore.set(documentId, {
                documentId,
                fileName,
                chunks,
                embeddings,
                indexedAt: new Date(),
                status: 'ready'
            })

            console.log(`✅ Indexed ${chunks.length} chunks for document ${documentId}`)
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Unknown error'

            this.documentStore.set(documentId, {
                documentId,
                fileName,
                chunks,
                embeddings: [],
                indexedAt: new Date(),
                status: 'error',
                errorMessage
            })

            console.error(`❌ Failed to index document ${documentId}:`, error)
            throw error
        }
    }

    /**
     * Check if a document is ready for queries
     */
    isReady(documentId: string): boolean {
        const doc = this.documentStore.get(documentId)
        return doc?.status === 'ready'
    }

    /**
     * Check if a document is currently indexing
     */
    isIndexing(documentId: string): boolean {
        const doc = this.documentStore.get(documentId)
        return doc?.status === 'indexing'
    }

    /**
     * Get document status
     */
    getStatus(documentId: string): IndexedDocument['status'] | 'not_found' {
        const doc = this.documentStore.get(documentId)
        return doc?.status ?? 'not_found'
    }

    /**
     * Retrieve top-K most relevant chunks for a query
     */
    async retrieveChunks(
        documentId: string,
        query: string,
        topK: number = 5
    ): Promise<Array<PDFChunk & { similarity: number }>> {
        const doc = this.documentStore.get(documentId)

        if (!doc || doc.status !== 'ready') {
            throw new Error(`Document ${documentId} not ready for queries`)
        }

        // Generate query embedding
        const [queryEmbedding] = await this.generateEmbeddings([query])

        // Calculate similarities
        const chunksWithScores = doc.chunks.map((chunk, index) => ({
            ...chunk,
            similarity: cosineSimilarity(queryEmbedding, doc.embeddings[index])
        }))

        // Sort by similarity and return top K
        return chunksWithScores
            .sort((a, b) => b.similarity - a.similarity)
            .slice(0, topK)
    }

    /**
     * Query the RAG system with full response generation
     * Captures chat completion events to PostHog for cost tracking
     * 
     * @param documentId - Document to query
     * @param query - User's question
     * @param history - Conversation history for context
     * @returns Generated response with citations
     */
    async query(
        documentId: string,
        query: string,
        history: ChatMessage[] = []
    ): Promise<RAGResponse> {
        const openai = this.getOpenAI()
        const traceId = generateTraceId()
        const userId = 'system-in-memory-rag'

        // Retrieve relevant chunks
        const relevantChunks = await this.retrieveChunks(documentId, query, 5)

        // Build context from chunks
        const contextParts = relevantChunks.map((chunk, index) =>
            `[Source ${index + 1}, Page ${chunk.pageNumber}]:\n${chunk.text}`
        )
        const context = contextParts.join('\n\n---\n\n')

        // Build system prompt
        const systemPrompt = `You are a helpful assistant that answers questions based on the provided document context.

IMPORTANT RULES:
1. Answer ONLY based on the provided document context
2. Cite your sources using [1], [2], etc. notation inline in your answer
3. Always include at least one citation when referencing information
4. If the answer cannot be found in the context, say so clearly
5. Be concise but thorough

DOCUMENT CONTEXT:
${context}`

        // Build messages
        const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
            { role: 'system', content: systemPrompt },
            ...history.slice(-6).map(msg => ({
                role: msg.role as 'user' | 'assistant',
                content: msg.content
            })),
            { role: 'user', content: query }
        ]

        // Generate response with tracing
        const startTime = Date.now()
        const response = await openai.chat.completions.create({
            model: this.chatModel,
            messages,
            temperature: 0.3,
            max_tokens: 1500
        })
        const latency = Date.now() - startTime

        const answer = response.choices[0]?.message?.content || 'Unable to generate response'

        // Capture chat completion event for analytics
        const inputTokens = response.usage?.prompt_tokens || 0
        const outputTokens = response.usage?.completion_tokens || 0

        // Calculate cost for gpt-5-mini (input: $0.25, output: $2.00 per 1M tokens)
        const costPerMillion = { input: 0.25, output: 2.00 }
        const cost = (inputTokens * costPerMillion.input + outputTokens * costPerMillion.output) / 1_000_000

        try {
            await captureAIGeneration({
                $ai_model: this.chatModel,
                $ai_input_tokens: inputTokens,
                $ai_output_tokens: outputTokens,
                $ai_latency: latency,
                $ai_total_cost_usd: cost,
                user_id: userId,
                trace_id: traceId
            }, userId)
        } catch (error) {
            console.error('[InMemoryRAG] Failed to capture chat event:', error)
        }

        // Build citations from used chunks
        const citations: Citation[] = relevantChunks.map((chunk, index) => ({
            index: index + 1,
            chunkId: chunk.chunkId,
            pageNumber: chunk.pageNumber,
            pageNumbers: chunk.pageNumbers,
            textPreview: chunk.text.slice(0, 150) + (chunk.text.length > 150 ? '...' : ''),
            relevanceScore: chunk.similarity
        }))

        return {
            answer,
            citations,
            source: 'in-memory',
            tokensUsed: {
                prompt: response.usage?.prompt_tokens || 0,
                completion: response.usage?.completion_tokens || 0
            }
        }
    }

    /**
     * Clear a document from memory
     */
    clear(documentId: string): void {
        this.documentStore.delete(documentId)
        console.log(`🗑️ Cleared document ${documentId} from memory`)
    }

    /**
     * Clear all documents from memory
     */
    clearAll(): void {
        this.documentStore.clear()
        console.log('🗑️ Cleared all documents from memory')
    }

    /**
     * Get list of indexed documents
     */
    getIndexedDocuments(): Array<{ documentId: string; fileName: string; status: string; chunkCount: number }> {
        return Array.from(this.documentStore.values()).map(doc => ({
            documentId: doc.documentId,
            fileName: doc.fileName,
            status: doc.status,
            chunkCount: doc.chunks.length
        }))
    }
}

// Singleton instance for global access
let inMemoryRAGInstance: InMemoryRAGService | null = null

/**
 * Get the global InMemoryRAGService instance
 */
export function getInMemoryRAG(): InMemoryRAGService {
    if (!inMemoryRAGInstance) {
        inMemoryRAGInstance = new InMemoryRAGService()
    }
    return inMemoryRAGInstance
}
