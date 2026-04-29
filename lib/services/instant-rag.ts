/**
 * Instant RAG Service - NO Embeddings Required
 * 
 * Uses BM25 keyword search for immediate "Ready for Chat" (~50ms).
 * This replaces embedding-based in-memory RAG for Phase 1.
 * 
 * Strategy:
 * - Phase 1: BM25 keyword retrieval (instant, no API calls)
 * - Phase 2: Vector embeddings (background, better quality)
 */

// Local definition of PDFChunk since client-chunking.ts is deprecated
export interface PDFChunk {
    chunkId: string
    text: string
    pageNumber: number
    pageNumbers: number[]
}

export interface InstantIndexedDocument {
    documentId: string
    fileName: string
    chunks: PDFChunk[]
    // BM25 index data
    termFreqs: Map<string, Map<number, number>>[]  // term -> chunkIdx -> freq
    docLengths: number[]
    avgDocLength: number
    idf: Map<string, number>
    indexedAt: Date
    status: 'indexing' | 'ready' | 'error'
}

export interface InstantCitation {
    index: number
    chunkId: string
    pageNumber: number
    pageNumbers: number[]
    textPreview: string
    score: number
}

export interface InstantRAGResponse {
    answer: string
    citations: InstantCitation[]
    retrievalTimeMs: number
    source: 'bm25' | 'in-memory' | 'persistent'  // For compatibility
}

/**
 * Tokenize text for BM25
 */
function tokenize(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter(t => t.length > 2 && !STOPWORDS.has(t))
}

const STOPWORDS = new Set([
    'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can',
    'was', 'one', 'our', 'out', 'have', 'been', 'were', 'has', 'this',
    'that', 'with', 'from', 'they', 'will', 'would', 'there', 'their',
    'what', 'about', 'which', 'when', 'your', 'said', 'each', 'she',
    'how', 'him', 'her', 'its', 'being', 'into', 'more', 'some',
    'could', 'them', 'than', 'then', 'other', 'these', 'only', 'also'
])

/**
 * BM25 parameters
 */
const K1 = 1.2
const B = 0.75

/**
 * Instant RAG Service using BM25
 */
export class InstantRAGService {
    private documentStore: Map<string, InstantIndexedDocument> = new Map()

    /**
     * Index a document for instant retrieval (NO API calls!)
     * Typically completes in 10-50ms
     */
    indexDocument(
        documentId: string,
        fileName: string,
        chunks: PDFChunk[]
    ): void {
        const startTime = performance.now()
        console.log(`⚡ InstantRAG: Indexing ${chunks.length} chunks...`)

        // Build BM25 index
        const termFreqs: Map<string, number>[] = []
        const docLengths: number[] = []
        const globalTermDocs = new Map<string, number>()  // term -> numDocs containing it

        // First pass: count term frequencies per doc
        for (let i = 0; i < chunks.length; i++) {
            const tokens = tokenize(chunks[i].text)
            docLengths.push(tokens.length)

            const termFreq = new Map<string, number>()
            const seenTerms = new Set<string>()

            for (const token of tokens) {
                termFreq.set(token, (termFreq.get(token) || 0) + 1)
                seenTerms.add(token)
            }

            termFreqs.push(termFreq)

            // Count docs per term for IDF
            for (const term of seenTerms) {
                globalTermDocs.set(term, (globalTermDocs.get(term) || 0) + 1)
            }
        }

        // Calculate average doc length
        const avgDocLength = docLengths.reduce((a, b) => a + b, 0) / docLengths.length

        // Calculate IDF for each term
        const idf = new Map<string, number>()
        const N = chunks.length
        for (const [term, docFreq] of globalTermDocs.entries()) {
            idf.set(term, Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1))
        }

        const duration = performance.now() - startTime

        this.documentStore.set(documentId, {
            documentId,
            fileName,
            chunks,
            termFreqs: termFreqs as any,  // Store raw termFreqs for simplicity
            docLengths,
            avgDocLength,
            idf,
            indexedAt: new Date(),
            status: 'ready'
        })

        console.log(`⚡ InstantRAG: Indexed in ${duration.toFixed(0)}ms (no API calls!)`)
    }

    /**
     * Check if document is ready
     */
    isReady(documentId: string): boolean {
        return this.documentStore.get(documentId)?.status === 'ready'
    }

    /**
     * BM25 retrieval (instant, no API calls)
     */
    retrieveChunks(
        documentId: string,
        query: string,
        topK: number = 5
    ): Array<PDFChunk & { score: number }> {
        const doc = this.documentStore.get(documentId)
        if (!doc || doc.status !== 'ready') {
            throw new Error(`Document ${documentId} not ready`)
        }

        const queryTokens = tokenize(query)
        const scores: { idx: number; score: number }[] = []

        // Score each chunk using BM25
        for (let i = 0; i < doc.chunks.length; i++) {
            let score = 0
            const docLen = doc.docLengths[i]
            const termFreq = (doc.termFreqs as unknown as Map<string, number>[])[i]

            for (const term of queryTokens) {
                const tf = termFreq?.get(term) || 0
                const idf = doc.idf.get(term) || 0

                if (tf > 0) {
                    // BM25 formula
                    const numerator = tf * (K1 + 1)
                    const denominator = tf + K1 * (1 - B + B * docLen / doc.avgDocLength)
                    score += idf * (numerator / denominator)
                }
            }

            if (score > 0) {
                scores.push({ idx: i, score })
            }
        }

        // Sort by score descending
        scores.sort((a, b) => b.score - a.score)

        // Return top K
        return scores.slice(0, topK).map(({ idx, score }) => ({
            ...doc.chunks[idx],
            score
        }))
    }

    /**
     * Query with simple prompt-based generation
     * Uses GPT-4o-mini for fast responses
     */
    async query(
        documentId: string,
        query: string,
        history: { role: 'user' | 'assistant'; content: string }[] = []
    ): Promise<InstantRAGResponse> {
        const retrievalStart = performance.now()
        const relevantChunks = this.retrieveChunks(documentId, query, 5)
        const retrievalTimeMs = performance.now() - retrievalStart

        console.log(`⚡ InstantRAG: Retrieved ${relevantChunks.length} chunks in ${retrievalTimeMs.toFixed(0)}ms`)

        // Build context
        const context = relevantChunks
            .map((chunk, idx) => `[${idx + 1}] (Page ${chunk.pageNumber}):\n${chunk.text}`)
            .join('\n\n---\n\n')

        // Build prompt
        const systemPrompt = `You answer questions based on document excerpts.
Rules:
1. Use ONLY the provided context
2. Cite sources inline as [1], [2], etc.
3. Be concise
4. If answer not found, say so`

        const userPrompt = `Context:\n${context}\n\n---\n\nQuestion: ${query}`

        // Call OpenAI
        const apiKey = process.env.OPENAI_API_KEY ||
            (typeof window !== 'undefined' && (window as any).OPENAI_API_KEY)

        if (!apiKey) {
            throw new Error('OpenAI API key not found')
        }

        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: 'gpt-4o-mini',
                messages: [
                    { role: 'system', content: systemPrompt },
                    ...history.slice(-4),
                    { role: 'user', content: userPrompt }
                ],
                max_tokens: 1000,
                temperature: 0.3
            })
        })

        if (!response.ok) {
            throw new Error(`OpenAI error: ${await response.text()}`)
        }

        const data = await response.json()
        const answer = data.choices[0]?.message?.content || ''

        // Build citations
        const citations: InstantCitation[] = relevantChunks.map((chunk, idx) => ({
            index: idx + 1,
            chunkId: chunk.chunkId,
            pageNumber: chunk.pageNumber,
            pageNumbers: chunk.pageNumbers,
            textPreview: chunk.text.slice(0, 150) + '...',
            score: chunk.score
        }))

        return {
            answer,
            citations,
            retrievalTimeMs,
            source: 'bm25'
        }
    }

    /**
     * Clear document
     */
    clear(documentId: string): void {
        this.documentStore.delete(documentId)
    }
}

// Singleton
let instance: InstantRAGService | null = null

export function getInstantRAG(): InstantRAGService {
    if (!instance) {
        instance = new InstantRAGService()
    }
    return instance
}
