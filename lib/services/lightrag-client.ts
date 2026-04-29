import { trace, context, SpanStatusCode } from "@opentelemetry/api";

/**
 * LightRAG Client - TypeScript wrapper for LightRAG knowledge graph RAG service
 *
 * Provides type-safe interface to the LightRAG Python service for document
 * indexing with entity extraction and multi-mode querying.
 *
 * @module lightrag-client
 *
 * @example
 * ```typescript
    * import { lightragClient } from './lightrag-client';
 *
 * // Index a document
 * await lightragClient.insert({
        *   content: 'Document text...',
        *   documentId: 'doc_123'
 * });
 *
 * // Query with knowledge graph
 * const result = await lightragClient.query({
            *   query: 'What are the main concepts?',
            *   mode: 'hybrid'
 * });
 * ```
 */

// =====================================================
// TYPES
// =====================================================

export type QueryMode = 'local' | 'global' | 'hybrid' | 'mix' | 'naive';

export interface InsertParams {
    /** Document text content */
    content: string;
    /** Optional document ID (auto-generated if not provided) */
    documentId?: string;
    /** Additional metadata */
    metadata?: Record<string, unknown>;
}

export interface InsertCustomParams {
    /** Document text content */
    content: string;
    /** Pre-computed chunks with metadata */
    chunks: Record<string, any>[];
    /** Optional document ID */
    documentId?: string;
    /** Additional metadata for the document */
    metadata?: Record<string, unknown>;
}

export interface QueryParams {
    /** The query/question */
    query: string;
    /**
     * Query mode:
     * - local: Entity-centric search (specific facts)
     * - global: Community-level search (broad themes)
     * - hybrid: Both local and global
     * - mix: KG + vector + reranking (highest quality)
     * - naive: Plain vector search (fallback)
     */
    mode?: QueryMode;
    /** Number of results to return */
    topK?: number;
    /** Filter by specific document IDs */
    documentIds?: string[];
    /** Enable streaming response */
    stream?: boolean;
    /** Only return context without generating response */
    onlyContext?: boolean;
    /** Conversation history for context */
    conversationHistory?: Array<{ role: string; content: string }>;
}

export interface SourceInfo {
    /** Source document ID */
    document_id?: string;
    /** Related entity name */
    entity?: string;
    /** Related relation */
    relation?: string;
    /** Preview of source text */
    chunk_preview?: string;
    /** Relevance score */
    relevance: number;
}

export interface InsertResponse {
    /** Whether insertion succeeded */
    success: boolean;
    /** Document ID (provided or generated) */
    document_id: string;
    /** Number of entities extracted */
    entities_extracted: number;
    /** Number of relations extracted */
    relations_extracted: number;
    /** Number of chunks created */
    chunks_created: number;
    /** Processing time in milliseconds */
    processing_time_ms: number;
    /** Error message if failed */
    error?: string;
}

export interface QueryResponse {
    /** Whether query succeeded */
    success: boolean;
    /** Generated answer */
    answer: string;
    /** Retrieved context text */
    context?: string;
    /** Source citations */
    sources: SourceInfo[];
    /** Query mode used */
    mode_used: string;
    /** Processing time in milliseconds */
    processing_time_ms: number;
    /** Whether smart router was used */
    router_used?: boolean;
    /** Rich metadata from retrieval internal stages */
    metadata?: Record<string, any>;
    /** Error message if failed */
    error?: string;
}

export interface HealthResponse {
    /** Service status */
    status: 'healthy' | 'degraded' | 'unhealthy';
    /** Service version */
    version: string;
    /** Whether LightRAG is available */
    lightrag_available: boolean;
    /** Whether RAG is initialized */
    rag_initialized: boolean;
    /** Graph storage backend */
    graph_storage: string;
    /** Uptime in seconds */
    uptime_seconds: number;
}

export interface StatsResponse {
    /** Documents indexed */
    documents_indexed: number;
    /** Queries processed */
    queries_processed: number;
    /** Entities extracted */
    entities_extracted: number;
    /** Relations extracted */
    relations_extracted: number;
    /** Average indexing time */
    average_indexing_time_ms: number;
    /** Average query time */
    average_query_time_ms: number;
    /** Uptime in hours */
    uptime_hours: number;
}

export interface StreamChunk {
    /** Text content */
    content?: string;
    /** Whether streaming is done */
    done?: boolean;
    /** Error if occurred */
    error?: string;
}

// =====================================================
// CLIENT CLASS
// =====================================================

export class LightRAGClient {
    private baseUrl: string;
    private timeout: number;

    constructor(baseUrl?: string) {
        // Determine base URL based on environment
        if (baseUrl) {
            this.baseUrl = baseUrl;
        } else if (typeof window !== 'undefined') {
            // Client-side
            this.baseUrl =
                process.env.NEXT_PUBLIC_LIGHTRAG_URL || 'http://127.0.0.1:8002';
        } else {
            // Server-side
            this.baseUrl = process.env.LIGHTRAG_URL || 'http://127.0.0.1:8002';
        }

        this.timeout = 120000; // 2 minutes for queries
    }

    /**
     * Check if LightRAG service is healthy
     */
    async getServiceHealth(): Promise<HealthResponse> {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        try {
            console.log(`🔍 [LightRAGClient] Checking health at ${this.baseUrl}/health`);
            const response = await fetch(`${this.baseUrl}/health`, {
                method: 'GET',
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                console.warn(`⚠️ [LightRAGClient] Health check failed: ${response.status} ${response.statusText}`);
                throw new Error(`Health check failed: ${response.statusText}`);
            }

            const health = await response.json();
            console.log(`✅ [LightRAGClient] Health status: ${health.status}, Initialized: ${health.rag_initialized}`);
            return health;
        } catch (error) {
            clearTimeout(timeoutId);
            console.error(`❌ [LightRAGClient] Health check error at ${this.baseUrl}:`, error instanceof Error ? error.message : error);
            return {
                status: 'unhealthy',
                version: 'unknown',
                lightrag_available: false,
                rag_initialized: false,
                graph_storage: 'unknown',
                uptime_seconds: 0,
            };
        }
    }

    /**
     * Check if service is available and RAG is initialized
     */
    async isAvailable(): Promise<boolean> {
        try {
            const health = await this.getServiceHealth();
            // Case 1: health.status must be 'healthy'
            // Case 2: health.rag_initialized should be true OR undefined (legacy/alternative response)
            // It only fails if explicitly false.
            const statusHealthy = health.status === 'healthy';
            const initialized = health.rag_initialized !== false;

            const available = statusHealthy && initialized;

            if (!available) {
                console.log(`⚠️ [LightRAGClient] Service is NOT available (Status: ${health.status}, Initialized: ${health.rag_initialized})`);
            } else if (health.rag_initialized === undefined) {
                console.log(`ℹ️ [LightRAGClient] Service reports healthy but initialized is undefined. Assuming ready.`);
            }

            return available;
        } catch (err) {
            console.error(`❌ [LightRAGClient] availability check failed:`, err);
            return false;
        }
    }

    /**
     * Index a document into the knowledge graph
     *
     * This will:
     * 1. Chunk the content
     * 2. Extract entities and relations using LLM
     * 3. Build knowledge graph
     * 4. Generate embeddings
     *
     * @param params - Insert parameters
     * @returns Insert response with stats
     */
    async insert(params: InsertParams): Promise<InsertResponse> {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 300000); // 5 min for indexing

        try {
            const response = await fetch(`${this.baseUrl}/insert`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    content: params.content,
                    document_id: params.documentId,
                    metadata: params.metadata,
                }),
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Insert failed: ${response.status} - ${errorText}`);
            }

            return await response.json();
        } catch (error) {
            clearTimeout(timeoutId);

            return {
                success: false,
                document_id: params.documentId || 'unknown',
                entities_extracted: 0,
                relations_extracted: 0,
                chunks_created: 0,
                processing_time_ms: 0,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    /**
     * Insert a document with custom chunks
     */
    async insertCustom(params: InsertCustomParams): Promise<InsertResponse> {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 300000);

        try {
            const response = await fetch(`${this.baseUrl}/insert/custom`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    content: params.content,
                    chunks: params.chunks,
                    document_id: params.documentId,
                    metadata: params.metadata,
                }),
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Custom insert failed: ${response.status} - ${errorText}`);
            }

            return await response.json();
        } catch (error) {
            clearTimeout(timeoutId);
            return {
                success: false,
                document_id: params.documentId || 'unknown',
                entities_extracted: 0,
                relations_extracted: 0,
                chunks_created: 0,
                processing_time_ms: 0,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    /**
     * Insert multiple documents (batch indexing)
     *
     * Documents are processed in background for faster response.
     */
    async insertBatch(
        documents: InsertParams[]
    ): Promise<{ success: boolean; document_ids: string[]; message: string }> {
        try {
            const response = await fetch(`${this.baseUrl}/insert/batch`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    documents: documents.map((doc) => ({
                        content: doc.content,
                        document_id: doc.documentId,
                        metadata: doc.metadata,
                    })),
                }),
            });

            if (!response.ok) {
                throw new Error(`Batch insert failed: ${response.statusText}`);
            }

            return await response.json();
        } catch (error) {
            return {
                success: false,
                document_ids: [],
                message: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    /**
     * Query the knowledge graph
     *
     * @param params - Query parameters
     * @returns Generated response with sources
     */
    async query(params: QueryParams): Promise<QueryResponse> {
        const tracer = trace.getTracer('flowsurf');
        const rootSpan = tracer.startSpan('VectorIndexRetriever.retrieve', {
            attributes: {
                'openinference.span.kind': 'RETRIEVER',
                'input.value': params.query,
            }
        });

        const activeCtx = trace.setSpan(context.active(), rootSpan);

        // Nesting: VectorIndexRetriever._retrieve
        const innerSpan = tracer.startSpan('VectorIndexRetriever._retrieve', {
            attributes: { 'openinference.span.kind': 'RETRIEVER' }
        }, activeCtx);
        const innerCtx = trace.setSpan(activeCtx, innerSpan);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);

        try {
            console.log(`📡 [LightRAG Client] Sending query request to backend...`);
            const response = await context.with(innerCtx, () =>
                fetch(`${this.baseUrl}/query`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        query: params.query,
                        mode: params.mode ?? 'hybrid',
                        top_k: params.topK ?? 10,
                        stream: false,
                        only_context: params.onlyContext ?? false,
                        document_ids: params.documentIds,
                        conversation_history: params.conversationHistory,
                    }),
                    signal: controller.signal,
                })
            );

            clearTimeout(timeoutId);

            if (!response.ok) {
                const errorText = await response.text();
                // console.error(`❌ [LightRAG Client] Backend query failed: ${response.status}`);
                // Debug response body
                console.error(`❌ [LightRAG Client] Backend query failed: ${response.status} | Body: ${errorText}`);

                throw new Error(`Query failed: ${response.status} - ${errorText}`);
            }

            const result: QueryResponse = await response.json();
            console.log(`✅ [LightRAG Client] Backend query successful`);

            // Store retrieved documents in span attributes for Arize Phoenix
            if (result && result.success && Array.isArray(result.sources)) {
                innerSpan.setAttribute('retrieval.documents', JSON.stringify(result.sources.map(s => ({
                    document_content: s.chunk_preview || (s.entity && `Entity: ${s.entity}`) || (s.relation && `Relation: ${s.relation}`) || 'No content preview',
                    document_metadata: {
                        document_id: s.document_id,
                        relevance: s.relevance,
                        type: s.entity ? 'entity' : s.relation ? 'relation' : 'chunk'
                    }
                }))));
            }

            innerSpan.setStatus({ code: SpanStatusCode.OK });
            return result;
        } catch (error) {
            clearTimeout(timeoutId);
            console.error(`❌ [LightRAG Client] Error during query:`, error);
            innerSpan.recordException(error as Error);
            innerSpan.setStatus({ code: SpanStatusCode.ERROR });

            // Re-throw so the caller can handle it
            throw error;
        } finally {
            innerSpan.end();
            rootSpan.end();
        }
    }

    /**
     * Query with streaming response
     *
     * @param params - Query parameters
     * @yields Stream chunks with content
     */
    async * queryStream(params: QueryParams): AsyncGenerator<StreamChunk> {
        try {
            const response = await fetch(`${this.baseUrl}/query/stream`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    query: params.query,
                    mode: params.mode ?? 'hybrid',
                    top_k: params.topK ?? 10,
                    document_ids: params.documentIds,
                }),
            });

            if (!response.ok) {
                yield { error: `Stream failed: ${response.statusText}` };
                return;
            }

            const reader = response.body?.getReader();
            if (!reader) {
                yield { error: 'No response body' };
                return;
            }

            const decoder = new TextDecoder();
            let buffer = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() || '';

                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        try {
                            const data = JSON.parse(line.slice(6));
                            yield data;
                            if (data.done) return;
                        } catch {
                            // Skip invalid JSON
                        }
                    }
                }
            }
        } catch (error) {
            yield {
                error: error instanceof Error ? error.message : 'Stream error',
            };
        }
    }

    /**
     * Delete a document from the knowledge graph
     *
     * This removes the document and rebuilds affected entities/relations.
     */
    async deleteDocument(documentId: string): Promise<{ success: boolean; message: string }> {
        try {
            const response = await fetch(
                `${this.baseUrl}/document/${encodeURIComponent(documentId)}`,
                {
                    method: 'DELETE',
                }
            );

            if (!response.ok) {
                throw new Error(`Delete failed: ${response.statusText}`);
            }

            return await response.json();
        } catch (error) {
            return {
                success: false,
                message: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    /**
     * Reinitialize the RAG instance
     *
     * Use this if the service is in a degraded state.
     */
    async reinitialize(): Promise<{ success: boolean }> {
        try {
            const response = await fetch(`${this.baseUrl}/reinitialize`, {
                method: 'POST',
            });
            return await response.json();
        } catch {
            return { success: false };
        }
    }

    /**
     * Get service statistics
     */
    async getStats(): Promise<StatsResponse | null> {
        try {
            const response = await fetch(`${this.baseUrl}/stats`);
            if (!response.ok) return null;
            return await response.json();
        } catch {
            return null;
        }
    }

    /**
     * Set request timeout
     */
    setTimeout(timeout: number): void {
        this.timeout = timeout;
    }

    /**
     * Convenience method for high-quality queries
     *
     * Uses 'mix' mode with reranking for best results.
     */
    async queryBest(
        query: string,
        options?: Omit<QueryParams, 'query' | 'mode'>
    ): Promise<QueryResponse> {
        return this.query({
            query,
            mode: 'mix',
            ...options,
        });
    }

    /**
     * Convenience method for fast queries
     *
     * Uses 'naive' mode for fastest response.
     */
    async queryFast(
        query: string,
        options?: Omit<QueryParams, 'query' | 'mode'>
    ): Promise<QueryResponse> {
        return this.query({
            query,
            mode: 'naive',
            ...options,
        });
    }
}

// Export singleton instance
export const lightragClient = new LightRAGClient();

// Export class for custom instances
export { LightRAGClient as default };
