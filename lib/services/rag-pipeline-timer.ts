/**
 * RAG Pipeline Timer Service
 * 
 * Provides detailed timing for all RAG pipeline stages:
 * - Document extraction
 * - Chunking (semantic)
 * - Embedding generation
 * - Vector storage
 * - Query processing
 * - Retrieval
 * - Re-ranking
 * - Response generation
 */

export interface TimingEntry {
    stage: string;
    startTime: number;
    endTime?: number;
    durationMs?: number;
    metadata?: Record<string, unknown>;
}

export interface PipelineTimings {
    documentId: string;
    fileName?: string;
    startTime: number;
    endTime?: number;
    totalDurationMs?: number;
    stages: TimingEntry[];
}

/**
 * RAG Pipeline Timer for performance monitoring
 */
export class RAGPipelineTimer {
    private timings: Map<string, PipelineTimings> = new Map();

    /**
     * Start timing a new document processing pipeline
     */
    startPipeline(documentId: string, fileName?: string): void {
        this.timings.set(documentId, {
            documentId,
            fileName,
            startTime: performance.now(),
            stages: []
        });
        console.log(`\n⏱️  ═══════════════════════════════════════════`);
        console.log(`⏱️  PIPELINE START: ${fileName || documentId}`);
        console.log(`⏱️  ═══════════════════════════════════════════\n`);
    }

    /**
     * Start timing a specific stage
     */
    startStage(documentId: string, stage: string, metadata?: Record<string, unknown>): void {
        const pipeline = this.timings.get(documentId);
        if (!pipeline) {
            console.warn(`⚠️ Pipeline not found for ${documentId}`);
            return;
        }

        pipeline.stages.push({
            stage,
            startTime: performance.now(),
            metadata
        });

        console.log(`⏱️  [START] ${stage}${metadata ? ` (${JSON.stringify(metadata)})` : ''}`);
    }

    /**
     * End timing a specific stage
     */
    endStage(documentId: string, stage: string, metadata?: Record<string, unknown>): number {
        const pipeline = this.timings.get(documentId);
        if (!pipeline) {
            console.warn(`⚠️ Pipeline not found for ${documentId}`);
            return 0;
        }

        const stageEntry = pipeline.stages.find(s => s.stage === stage && !s.endTime);
        if (!stageEntry) {
            console.warn(`⚠️ Stage "${stage}" not found for ${documentId}`);
            return 0;
        }

        stageEntry.endTime = performance.now();
        stageEntry.durationMs = stageEntry.endTime - stageEntry.startTime;

        if (metadata) {
            stageEntry.metadata = { ...stageEntry.metadata, ...metadata };
        }

        const duration = stageEntry.durationMs;
        const formattedDuration = this.formatDuration(duration);

        console.log(`⏱️  [DONE]  ${stage}: ${formattedDuration}${metadata ? ` (${JSON.stringify(metadata)})` : ''}`);

        return duration;
    }

    /**
     * End the entire pipeline and log summary
     */
    endPipeline(documentId: string): PipelineTimings | null {
        const pipeline = this.timings.get(documentId);
        if (!pipeline) {
            console.warn(`⚠️ Pipeline not found for ${documentId}`);
            return null;
        }

        pipeline.endTime = performance.now();
        pipeline.totalDurationMs = pipeline.endTime - pipeline.startTime;

        // Log summary
        console.log(`\n⏱️  ═══════════════════════════════════════════`);
        console.log(`⏱️  PIPELINE COMPLETE: ${pipeline.fileName || documentId}`);
        console.log(`⏱️  ───────────────────────────────────────────`);

        for (const stage of pipeline.stages) {
            const duration = stage.durationMs ?? 0;
            const pct = pipeline.totalDurationMs ? ((duration / pipeline.totalDurationMs) * 100).toFixed(1) : '0';
            console.log(`⏱️  ${stage.stage.padEnd(30)} ${this.formatDuration(duration).padStart(10)} (${pct}%)`);
        }

        console.log(`⏱️  ───────────────────────────────────────────`);
        console.log(`⏱️  TOTAL: ${this.formatDuration(pipeline.totalDurationMs)}`);
        console.log(`⏱️  ═══════════════════════════════════════════\n`);

        return pipeline;
    }

    /**
     * Format duration in human-readable format
     */
    private formatDuration(ms: number): string {
        if (ms < 1000) return `${ms.toFixed(0)}ms`;
        if (ms < 60000) return `${(ms / 1000).toFixed(2)}s`;
        return `${(ms / 60000).toFixed(2)}m`;
    }

    /**
     * Get timings for a document
     */
    getTimings(documentId: string): PipelineTimings | undefined {
        return this.timings.get(documentId);
    }

    /**
     * Clear timings for a document
     */
    clear(documentId: string): void {
        this.timings.delete(documentId);
    }
}

// Singleton
let timerInstance: RAGPipelineTimer | null = null;

export function getRAGPipelineTimer(): RAGPipelineTimer {
    if (!timerInstance) {
        timerInstance = new RAGPipelineTimer();
    }
    return timerInstance;
}

// Convenience functions for common stages
export const RAG_STAGES = {
    // Document Processing
    PDF_EXTRACTION: 'PDF Extraction',
    TEXT_PARSING: 'Text Parsing',

    // Chunking
    CHUNKING_SEMANTIC: 'Semantic Chunking',
    CHUNKING_SIMPLE: 'Simple Chunking',

    // Indexing
    EMBEDDING_GENERATION: 'Embedding Generation',
    EMBEDDING_BATCH: 'Embedding Batch',
    VECTOR_STORAGE: 'Vector Storage (Supabase)',

    // In-Memory RAG
    IN_MEMORY_INDEX: 'In-Memory Indexing',

    // Query Processing
    QUERY_CLASSIFICATION: 'Query Classification',
    QUERY_EXPANSION: 'Query Expansion',
    QUERY_EMBEDDING: 'Query Embedding',

    // Retrieval
    CACHE_LOOKUP: 'Cache Lookup',
    VECTOR_SEARCH: 'Vector Search',
    KEYWORD_SEARCH: 'Keyword Search',
    HYBRID_FUSION: 'Hybrid Fusion (RRF)',

    // Re-ranking
    RERANKING: 'Re-ranking',
    CONTEXTUAL_COMPRESSION: 'Contextual Compression',

    // Generation
    LLM_GENERATION: 'LLM Generation',
    RESPONSE_STREAMING: 'Response Streaming',

    // Status transitions
    STATUS_READY_FOR_CHAT: 'Status: Ready for Chat',
    STATUS_EMBEDDINGS_COMPLETE: 'Status: Embeddings Complete'
} as const;

export default RAGPipelineTimer;
