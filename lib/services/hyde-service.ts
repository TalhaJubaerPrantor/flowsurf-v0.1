/**
 * HyDE (Hypothetical Document Embeddings) Service
 * 
 * Generates a synthetic/hypothetical answer to a query, then uses that
 * answer's embedding to search for similar real documents.
 * 
 * WHY: For ambiguous or abstract queries, the query embedding may not
 * align well with document embeddings. By generating what an ideal answer
 * might look like, we can find documents that contain similar information.
 * 
 * EXAMPLE:
 * Query: "What causes climate change?"
 * Hypothetical answer: "Climate change is primarily caused by greenhouse gas
 *   emissions from burning fossil fuels, deforestation, and industrial processes..."
 * This hypothetical answer's embedding will match documents about climate change
 * better than the short question alone.
 */

import OpenAI from 'openai';
import { captureAIGeneration, captureAIEmbedding } from '@/lib/integrations/posthog-client';

/**
 * Generate a unique trace ID for request correlation
 */
function generateTraceId(): string {
  return `trace-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
}

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

export interface HyDEConfig {
    /** Model to use for generating hypothetical documents (default: gpt-4o-mini) */
    model: string;
    /** Maximum tokens for the hypothetical document (default: 200) */
    maxTokens: number;
    /** Number of hypothetical documents to generate (default: 1) */
    numHypothetical: number;
    /** Embedding model for the hypothetical document (default: text-embedding-3-large) */
    embeddingModel: string;
    /** Embedding dimensions (default: 2000) */
    embeddingDimensions: number;
}

const DEFAULT_CONFIG: HyDEConfig = {
    model: 'gpt-5-mini',
    maxTokens: 200,
    numHypothetical: 1,
    embeddingModel: 'text-embedding-3-large',
    embeddingDimensions: 2000,
};

export interface HyDEResult {
    originalQuery: string;
    hypotheticalDocument: string;
    embedding: number[];
    generationTimeMs: number;
    embeddingTimeMs: number;
}

/**
 * Generate a hypothetical document that would answer the query
 * 
 * @param query - The user's query
 * @param config - HyDE configuration
 * @returns The hypothetical document and its embedding
 */
export async function generateHypotheticalDocument(
    query: string,
    config: Partial<HyDEConfig> = {}
): Promise<HyDEResult> {
    const finalConfig = { ...DEFAULT_CONFIG, ...config };
    const traceId = generateTraceId()
    const userId = 'system-hyde'

    console.log(`\n🌟 === HyDE (Hypothetical Document Embeddings) ===`);
    console.log(`   Query: "${query.substring(0, 50)}..."`);

    const genStartTime = Date.now();

    // Generate a hypothetical answer/document
    const response = await openai.chat.completions.create({
        model: finalConfig.model,
        messages: [
            {
                role: 'system',
                content: `You are an expert writer. Given a question, write a detailed, factual paragraph that would be found in a document answering this question.

Rules:
- Write as if this is an excerpt from an authoritative document
- Be specific and detailed
- Include facts, figures, and examples where appropriate
- Do NOT say "this is a hypothetical" or similar
- Just write the content directly as if it's from a real document
- Keep it to ${finalConfig.maxTokens} tokens or less`
            },
            {
                role: 'user',
                content: query
            }
        ],
        max_tokens: finalConfig.maxTokens,
        temperature: 0.3, // Low temperature for factual content
    });

    const hypotheticalDocument = response.choices[0]?.message?.content?.trim() || '';
    const genTime = Date.now() - genStartTime;

    // Capture chat completion event to PostHog
    const inputTokens = response.usage?.prompt_tokens || 0
    const outputTokens = response.usage?.completion_tokens || 0
    const costPerMillion = { input: 0.25, output: 2.00 } // gpt-5-mini pricing
    const genCost = (inputTokens * costPerMillion.input + outputTokens * costPerMillion.output) / 1_000_000

    try {
        await captureAIGeneration({
            $ai_model: finalConfig.model,
            $ai_input_tokens: inputTokens,
            $ai_output_tokens: outputTokens,
            $ai_latency: genTime,
            $ai_total_cost_usd: genCost,
            user_id: userId,
            trace_id: traceId
        }, userId)
    } catch (error) {
        console.error('[HyDE] Failed to capture generation event:', error)
    }

    console.log(`   📝 Generated hypothetical doc in ${genTime}ms (${hypotheticalDocument.length} chars)`);
    console.log(`   Preview: "${hypotheticalDocument.substring(0, 100)}..."`);

    // Generate embedding for the hypothetical document
    const embStartTime = Date.now();
    const embeddingResponse = await openai.embeddings.create({
        model: finalConfig.embeddingModel,
        input: hypotheticalDocument,
        dimensions: finalConfig.embeddingDimensions,
    });

    const embedding = embeddingResponse.data[0].embedding;
    const embTime = Date.now() - embStartTime;

    // Capture embedding event to PostHog
    const estimatedEmbTokens = Math.ceil(hypotheticalDocument.length / 4)
    const embCost = (estimatedEmbTokens * 0.13) / 1_000_000 // text-embedding-3-large pricing

    try {
        await captureAIEmbedding({
            $ai_model: finalConfig.embeddingModel,
            $ai_input_tokens: estimatedEmbTokens,
            $ai_latency: embTime,
            $ai_total_cost_usd: embCost,
            user_id: userId,
            trace_id: traceId
        }, userId)
    } catch (error) {
        console.error('[HyDE] Failed to capture embedding event:', error)
    }

    console.log(`   ✅ Generated embedding in ${embTime}ms (${embedding.length} dims)`);

    return {
        originalQuery: query,
        hypotheticalDocument,
        embedding,
        generationTimeMs: genTime,
        embeddingTimeMs: embTime,
    };
}

/**
 * Generate multiple hypothetical documents and average their embeddings
 * Useful for more robust retrieval on complex queries
 */
export async function generateMultipleHyDEEmbeddings(
    query: string,
    numDocuments: number = 3,
    config: Partial<HyDEConfig> = {}
): Promise<number[]> {
    const results = await Promise.all(
        Array(numDocuments).fill(null).map(() =>
            generateHypotheticalDocument(query, config)
        )
    );

    // Average the embeddings
    const dimensions = results[0].embedding.length;
    const avgEmbedding = new Array(dimensions).fill(0);

    for (const result of results) {
        for (let i = 0; i < dimensions; i++) {
            avgEmbedding[i] += result.embedding[i] / numDocuments;
        }
    }

    console.log(`   📊 Averaged ${numDocuments} hypothetical document embeddings`);

    return avgEmbedding;
}

/**
 * Combine query embedding with HyDE embedding
 * Uses weighted average to balance original query intent with hypothetical content
 */
export function combineQueryAndHyDEEmbeddings(
    queryEmbedding: number[],
    hydeEmbedding: number[],
    hydeWeight: number = 0.5
): number[] {
    if (queryEmbedding.length !== hydeEmbedding.length) {
        throw new Error('Embedding dimensions must match');
    }

    const combined = new Array(queryEmbedding.length);
    for (let i = 0; i < queryEmbedding.length; i++) {
        combined[i] = (1 - hydeWeight) * queryEmbedding[i] + hydeWeight * hydeEmbedding[i];
    }

    return combined;
}

/**
 * Check if HyDE should be used based on query characteristics
 */
export function shouldUseHyDE(query: string): boolean {
    // Check env var first
    if (process.env.ENABLE_HYDE !== 'true') return false;

    // HyDE is most useful for:
    // 1. Questions (contains ? or starts with who/what/when/where/why/how)
    // 2. Abstract/conceptual queries
    // 3. Queries that are not just keyword searches

    const isQuestion = query.includes('?') ||
        /^(what|who|when|where|why|how|which|can|does|is|are|will)\s/i.test(query);

    // Skip for very short queries (likely keywords)
    if (query.length < 15) return false;

    // Skip for very long queries (already specific)
    if (query.length > 300) return false;

    return isQuestion;
}
