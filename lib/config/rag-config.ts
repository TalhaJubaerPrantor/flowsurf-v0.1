/**
 * RAG Pipeline Configuration Constants
 * 
 * Centralized configuration for the RAG pipeline to ensure consistency
 * across all services. Updated December 2025 for production optimization.
 */

// =============================================================================
// EMBEDDING CONFIGURATION
// =============================================================================

/**
 * OpenAI Embedding Model Configuration
 * 
 * UPGRADED: text-embedding-3-large for production quality
 * - Dimensions: 2000 (reduced from 3072 due to pgvector HNSW limit)
 * - Accuracy: ~5% better retrieval accuracy than text-embedding-3-small
 * - Cost: 2x compared to small model
 * - Note: OpenAI allows dimension reduction which maintains quality
 */
export const EMBEDDING_CONFIG = {
    model: 'text-embedding-3-large' as const,
    dimensions: 2000,  // HNSW max limit (reduced from 3072)
    // Fallback for compatibility during migration
    legacyModel: 'text-embedding-3-small' as const,
    legacyDimensions: 1536,
} as const;

// =============================================================================
// CHUNKING CONFIGURATION
// =============================================================================

/**
 * Document Chunking Configuration
 * 
 * Optimized for semantic coherence and retrieval quality
 */
export const CHUNKING_CONFIG = {
    // Target chunk size in tokens
    targetChunkSize: 512,
    // Minimum chunk size to avoid tiny fragments
    minChunkSize: 256,
    // Maximum chunk size before forced splitting
    maxChunkSize: 1024,
    // Overlap between consecutive chunks (tokens)
    overlapSize: 128,
    // Overlap strategy
    overlapStrategy: 'sliding' as const,
    // Semantic splitting threshold (95th percentile)
    semanticThreshold: 0.95,
} as const;

// =============================================================================
// LLM CONFIGURATION
// =============================================================================

/**
 * LLM Provider Configuration
 * 
 * Standardized on OpenAI GPT-5-mini
 */
export const LLM_CONFIG = {
    provider: 'openai' as const,
    primaryModel: 'gpt-5-mini' as const,
    fallbackModel: 'gpt-5-mini' as const,
    maxTokens: 2048,
    temperature: 0.7,
    topP: 0.9,
} as const;

// =============================================================================
// CACHE CONFIGURATION
// =============================================================================

/**
 * Multi-Level Cache Configuration
 */
export const CACHE_CONFIG = {
    // L1: Query Embedding Cache
    queryEmbedding: {
        ttlSeconds: 86400, // 24 hours
        maxSize: 100000,
        similarityThreshold: 0.98,
    },
    // L2: Retrieval Results Cache
    retrievalResults: {
        ttlSeconds: 3600, // 1 hour
        maxSize: 50000,
    },
    // L3: Hot Document Cache
    hotDocuments: {
        ttlSeconds: 21600, // 6 hours
        maxSize: 10000,
        accessCountThreshold: 10,
    },
    // L4: Response Cache
    responses: {
        ttlSeconds: 1800, // 30 minutes
        maxSize: 25000,
    },
} as const;

// =============================================================================
// RETRIEVAL CONFIGURATION
// =============================================================================

/**
 * Vector Retrieval Configuration
 */
export const RETRIEVAL_CONFIG = {
    // Default number of documents to retrieve
    defaultTopK: 10,
    // Similarity threshold (0-1)
    similarityThreshold: 0.7,
    // Maximum candidates for reranking
    maxCandidates: 50,
} as const;

// =============================================================================
// RERANKING CONFIGURATION (FlashRank)
// =============================================================================

/**
 * FlashRank Reranker Configuration
 * 
 * Lightweight, fast reranking for production
 */
export const RERANKER_CONFIG = {
    model: 'ms-marco-MiniLM-L-12-v2' as const,
    maxCandidates: 50,
    outputCandidates: 10,
    timeoutMs: 300,
    // Contextual compression
    compression: {
        enabled: true,
        maxTokensPerChunk: 256,
        finalChunkCount: 5,
    },
} as const;

// =============================================================================
// PERFORMANCE TARGETS (SLA)
// =============================================================================

/**
 * Performance SLA Targets
 */
export const PERFORMANCE_TARGETS = {
    // End-to-end latency (P95)
    endToEndLatencyMs: 2000,
    // Vector retrieval latency (P95)
    vectorRetrievalLatencyMs: 200,
    // Reranking latency (P95)
    rerankingLatencyMs: 300,
    // LLM generation latency (P95)
    llmGenerationLatencyMs: 1500,
    // Embedding generation latency (P95)
    embeddingLatencyMs: 100,
} as const;

// =============================================================================
// LIGHTRAG CONFIGURATION
// =============================================================================

/**
 * LightRAG Knowledge Graph RAG Configuration
 * 
 * LightRAG provides graph-based RAG with entity extraction and multi-mode queries.
 * This replaces the traditional vector-only RAG for improved context retrieval.
 */
export const LIGHTRAG_CONFIG = {
    // Service URL (can be overridden by env var)
    serviceUrl: process.env.LIGHTRAG_URL || 'http://localhost:8002',

    // Default query mode for different query types
    queryModes: {
        factual: 'local' as const,     // Entity-centric for specific facts
        summary: 'global' as const,    // Community summaries for broad themes
        balanced: 'hybrid' as const,   // Both local and global
        highQuality: 'mix' as const,   // KG + vector + reranking
        fallback: 'naive' as const,    // Plain vector search
    },

    // Query parameters
    defaultTopK: 10,
    enableReranking: true,

    // Graph storage backend
    graphStorage: process.env.GRAPH_STORAGE || 'NetworkXStorage', // or 'Neo4JStorage'

    // Chunking (handled by LightRAG)
    chunkTokenSize: 1200,
    chunkOverlapTokenSize: 100,
} as const;

// =============================================================================
// KREUZBERG CONFIGURATION
// =============================================================================

/**
 * Kreuzberg Document Extraction Configuration
 * 
 * Kreuzberg provides unified document extraction with OCR support.
 * This replaces Docling/LlamaParse for document parsing.
 */
export const KREUZBERG_CONFIG = {
    // Service URL (can be overridden by env var)
    serviceUrl: process.env.KREUZBERG_URL || 'http://localhost:8001',

    // OCR configuration
    ocr: {
        backend: 'tesseract' as const, // tesseract, easyocr, paddleocr
        language: 'eng',
        enableByDefault: false,        // Only enable for scanned docs
        forceOcr: false,
    },

    // Chunking configuration (for client-side RAG compatibility)
    chunking: {
        enabled: true,
        chunkSize: 512,
        chunkOverlap: 50,
        strategy: 'fixed' as const, // fixed or semantic
    },

    // Extraction settings
    maxFileSizeMB: 100,
    timeoutMs: 300000, // 5 minutes for large docs
} as const;

// =============================================================================
// FEATURE FLAGS
// =============================================================================

/**
 * Feature flags for gradual rollout
 */
export const RAG_FEATURE_FLAGS = {
    // Use LightRAG for document indexing (instead of direct embedding)
    useLightRAGIndexing: process.env.USE_LIGHTRAG_INDEXING === 'true',

    // Use LightRAG for querying (instead of hybrid_search)
    useLightRAGQuerying: process.env.USE_LIGHTRAG_QUERYING === 'true',

    // Use Kreuzberg for document extraction (instead of Docling)
    useKreuzberg: process.env.USE_KREUZBERG !== 'false', // Default enabled

    // Fallback to legacy services if new ones fail
    enableLegacyFallback: process.env.ENABLE_LEGACY_FALLBACK !== 'false',
} as const;

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Create a zero-filled embedding array for fallback/error cases
 */
export function createEmptyEmbedding(): number[] {
    return new Array(EMBEDDING_CONFIG.dimensions).fill(0);  // 2000 dimensions
}

/**
 * Validate embedding dimensions
 */
export function validateEmbeddingDimensions(embedding: number[]): boolean {
    return embedding.length === EMBEDDING_CONFIG.dimensions;
}

// Export type for embedding model
export type EmbeddingModel = typeof EMBEDDING_CONFIG.model | typeof EMBEDDING_CONFIG.legacyModel;
