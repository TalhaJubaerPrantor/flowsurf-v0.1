/**
 * MMR (Maximal Marginal Relevance) Service
 * 
 * Balances retrieval relevance with result diversity to minimize redundancy.
 * 
 * WHY: Standard retrieval often returns similar/overlapping chunks. MMR ensures
 * we get diverse information coverage while maintaining relevance.
 * 
 * ALGORITHM:
 * 1. Start with the most relevant chunk
 * 2. For each remaining slot, pick the chunk that:
 *    - Is still relevant to the query (high similarity)
 *    - Is different from already-selected chunks (low similarity to selected)
 * 
 * Formula: MMR = λ * Sim(query, doc) - (1-λ) * max(Sim(doc, selected))
 */

/**
 * Configuration for MMR reranking
 */
export interface MMRConfig {
    /** Lambda parameter (0-1). Higher = more relevance, Lower = more diversity. Default: 0.7 */
    lambda: number;
    /** Number of results to return. Default: 10 */
    topK: number;
}

const DEFAULT_CONFIG: MMRConfig = {
    lambda: 0.7, // Favor relevance slightly over diversity
    topK: 10,
};

/**
 * Calculate cosine similarity between two vectors
 */
function cosineSimilarity(a: number[], b: number[]): number {
    if (!a || !b || a.length !== b.length) return 0;

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }

    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Chunk with embedding for MMR calculation
 */
export interface ChunkWithEmbedding {
    content: string;
    embedding: number[];
    combined_score?: number;
    similarity?: number;
    [key: string]: any; // Allow additional properties
}

/**
 * Apply MMR reranking to a set of chunks
 * 
 * @param queryEmbedding - The query embedding vector
 * @param chunks - Array of chunks with embeddings
 * @param config - MMR configuration
 * @returns Reranked chunks with diversity
 */
export function applyMMR<T extends ChunkWithEmbedding>(
    queryEmbedding: number[],
    chunks: T[],
    config: Partial<MMRConfig> = {}
): T[] {
    const finalConfig = { ...DEFAULT_CONFIG, ...config };

    if (!chunks || chunks.length === 0) return [];
    if (chunks.length <= finalConfig.topK) {
        // Not enough chunks to need diversity filtering
        return chunks;
    }

    console.log(`\n🎯 === MMR DIVERSITY RERANKING ===`);
    console.log(`   Lambda (relevance weight): ${finalConfig.lambda}`);
    console.log(`   Candidates: ${chunks.length}, Selecting: ${finalConfig.topK}`);

    const startTime = Date.now();

    // Calculate query similarity for all chunks
    const queryScores = chunks.map(chunk =>
        cosineSimilarity(queryEmbedding, chunk.embedding)
    );

    // Track which chunks are selected
    const selected: T[] = [];
    const selectedIndices = new Set<number>();
    const remaining = new Set<number>(chunks.map((_, i) => i));

    // First pick: highest query similarity
    let bestIdx = 0;
    let bestScore = queryScores[0];
    for (let i = 1; i < chunks.length; i++) {
        if (queryScores[i] > bestScore) {
            bestScore = queryScores[i];
            bestIdx = i;
        }
    }
    selected.push(chunks[bestIdx]);
    selectedIndices.add(bestIdx);
    remaining.delete(bestIdx);

    // Iteratively select remaining chunks using MMR
    while (selected.length < finalConfig.topK && remaining.size > 0) {
        let bestMMRScore = -Infinity;
        let bestCandidateIdx = -1;

        for (const candidateIdx of remaining) {
            const candidate = chunks[candidateIdx];

            // Query relevance term
            const queryRelevance = queryScores[candidateIdx];

            // Diversity term: max similarity to any already-selected chunk
            let maxSimToSelected = 0;
            for (const selectedIdx of selectedIndices) {
                const sim = cosineSimilarity(candidate.embedding, chunks[selectedIdx].embedding);
                maxSimToSelected = Math.max(maxSimToSelected, sim);
            }

            // MMR formula: λ * relevance - (1-λ) * redundancy
            const mmrScore = finalConfig.lambda * queryRelevance -
                (1 - finalConfig.lambda) * maxSimToSelected;

            if (mmrScore > bestMMRScore) {
                bestMMRScore = mmrScore;
                bestCandidateIdx = candidateIdx;
            }
        }

        if (bestCandidateIdx === -1) break;

        selected.push(chunks[bestCandidateIdx]);
        selectedIndices.add(bestCandidateIdx);
        remaining.delete(bestCandidateIdx);
    }

    const timeTaken = Date.now() - startTime;
    console.log(`   ✅ MMR reranking complete in ${timeTaken}ms`);
    console.log(`   📊 Selected ${selected.length} diverse chunks\n`);

    return selected;
}

/**
 * Simple diversity filter without requiring embeddings
 * Uses content similarity (Jaccard) to remove near-duplicates
 * 
 * @param chunks - Array of chunks with content
 * @param similarityThreshold - Threshold above which chunks are considered duplicates (default: 0.8)
 * @returns Deduplicated chunks
 */
export function removeDuplicateChunks<T extends { content: string }>(
    chunks: T[],
    similarityThreshold: number = 0.8
): T[] {
    if (!chunks || chunks.length <= 1) return chunks;

    const result: T[] = [chunks[0]];

    for (let i = 1; i < chunks.length; i++) {
        const candidate = chunks[i];
        let isDuplicate = false;

        for (const selected of result) {
            const similarity = jaccardSimilarity(
                tokenize(candidate.content),
                tokenize(selected.content)
            );

            if (similarity > similarityThreshold) {
                isDuplicate = true;
                break;
            }
        }

        if (!isDuplicate) {
            result.push(candidate);
        }
    }

    if (result.length < chunks.length) {
        console.log(`   🧹 Removed ${chunks.length - result.length} duplicate chunks`);
    }

    return result;
}

/**
 * Tokenize text into words for Jaccard similarity
 */
function tokenize(text: string): Set<string> {
    return new Set(
        text.toLowerCase()
            .replace(/[^\w\s]/g, ' ')
            .split(/\s+/)
            .filter(t => t.length > 2)
    );
}

/**
 * Calculate Jaccard similarity between two token sets
 */
function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
    const intersection = new Set([...a].filter(x => b.has(x)));
    const union = new Set([...a, ...b]);
    return union.size === 0 ? 0 : intersection.size / union.size;
}
