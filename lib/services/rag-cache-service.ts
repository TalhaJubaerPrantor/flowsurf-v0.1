/**
 * RAG Cache Service
 * 
 * Multi-level caching for RAG pipeline performance optimization.
 * Uses Upstash Redis for serverless, low-latency caching.
 * 
 * Cache Levels:
 * - L1: Query Embedding Cache (24h TTL) - Avoid re-computing embeddings
 * - L2: Retrieval Results Cache (1h TTL) - Cache top-K results
 * - L3: Hot Document Cache (6h TTL) - Frequently accessed chunks
 * - L4: Response Cache (30min TTL) - Stable query responses
 */

import { Redis } from '@upstash/redis';
import { CACHE_CONFIG, EMBEDDING_CONFIG } from '@/lib/config/rag-config';
import crypto from 'crypto';

// Types
export interface CachedEmbedding {
    embedding: number[];
    model: string;
    dimensions: number;
    cachedAt: number;
}

export interface CachedRetrievalResult {
    chunks: RetrievedChunk[];
    query: string;
    nodeIds: string[];
    cachedAt: number;
}

export interface RetrievedChunk {
    content: string;
    metadata: Record<string, unknown>;
    page_number: number;
    similarity: number;
    node_id?: string;
}

export interface CacheStats {
    hits: number;
    misses: number;
    hitRate: number;
}

// Lazy Redis initialization
let redisClient: Redis | null = null;

function getRedis(): Redis | null {
    if (redisClient) return redisClient;

    try {
        const url = process.env.UPSTASH_REDIS_REST_URL;
        const token = process.env.UPSTASH_REDIS_REST_TOKEN;

        if (url && token) {
            redisClient = new Redis({ url, token });
            console.log('✅ RAG Cache: Redis client initialized');
            return redisClient;
        } else {
            // Try fromEnv as fallback
            redisClient = Redis.fromEnv();
            console.log('✅ RAG Cache: Redis client initialized from env');
            return redisClient;
        }
    } catch (_error) {
        console.warn('⚠️ RAG Cache: Redis not available, caching disabled');
        return null;
    }
}

/**
 * RAG Cache Service Class
 */
export class RAGCacheService {
    private prefix = 'rag:cache';
    private stats = { l1Hits: 0, l1Misses: 0, l2Hits: 0, l2Misses: 0, l3Hits: 0, l3Misses: 0, l4Hits: 0, l4Misses: 0 };

    // ==========================================================================
    // L1: Query Embedding Cache
    // ==========================================================================

    /**
     * Generate cache key for query embedding
     */
    private getEmbeddingKey(query: string): string {
        const hash = crypto.createHash('sha256').update(query.toLowerCase().trim()).digest('hex');
        return `${this.prefix}:l1:emb:${hash}`;
    }

    /**
     * Get cached embedding for query
     */
    async getCachedEmbedding(query: string): Promise<number[] | null> {
        const redis = getRedis();
        if (!redis) return null;

        try {
            const key = this.getEmbeddingKey(query);
            const cached = await redis.get<CachedEmbedding>(key);

            if (cached && cached.embedding) {
                this.stats.l1Hits++;
                console.log(`✅ L1 Cache HIT: Query embedding (${query.slice(0, 30)}...)`);
                return cached.embedding;
            }

            this.stats.l1Misses++;
            return null;
        } catch (error) {
            console.error('❌ L1 Cache error:', error);
            return null;
        }
    }

    /**
     * Cache query embedding
     */
    async cacheEmbedding(query: string, embedding: number[]): Promise<void> {
        const redis = getRedis();
        if (!redis) return;

        try {
            const key = this.getEmbeddingKey(query);
            const data: CachedEmbedding = {
                embedding,
                model: EMBEDDING_CONFIG.model,
                dimensions: EMBEDDING_CONFIG.dimensions,
                cachedAt: Date.now(),
            };

            await redis.set(key, data, { ex: CACHE_CONFIG.queryEmbedding.ttlSeconds });
            console.log(`💾 L1 Cache SET: Query embedding (${query.slice(0, 30)}...)`);
        } catch (error) {
            console.error('❌ L1 Cache set error:', error);
        }
    }

    // ==========================================================================
    // L2: Retrieval Results Cache
    // ==========================================================================

    /**
     * Generate cache key for retrieval results
     */
    private getRetrievalKey(query: string, nodeIds: string[], canvasId: string): string {
        const sortedNodeIds = [...nodeIds].sort().join(',');
        const combined = `${query.toLowerCase().trim()}:${sortedNodeIds}:${canvasId}`;
        const hash = crypto.createHash('sha256').update(combined).digest('hex');
        return `${this.prefix}:l2:ret:${hash}`;
    }

    /**
     * Get cached retrieval results
     */
    async getCachedRetrieval(
        query: string,
        nodeIds: string[],
        canvasId: string
    ): Promise<RetrievedChunk[] | null> {
        const redis = getRedis();
        if (!redis) return null;

        try {
            const key = this.getRetrievalKey(query, nodeIds, canvasId);
            const cached = await redis.get<CachedRetrievalResult>(key);

            if (cached && cached.chunks) {
                this.stats.l2Hits++;
                console.log(`✅ L2 Cache HIT: Retrieval results (${cached.chunks.length} chunks)`);
                return cached.chunks;
            }

            this.stats.l2Misses++;
            return null;
        } catch (error) {
            console.error('❌ L2 Cache error:', error);
            return null;
        }
    }

    /**
     * Cache retrieval results
     */
    async cacheRetrieval(
        query: string,
        nodeIds: string[],
        canvasId: string,
        chunks: RetrievedChunk[]
    ): Promise<void> {
        const redis = getRedis();
        if (!redis) return;

        try {
            const key = this.getRetrievalKey(query, nodeIds, canvasId);
            const data: CachedRetrievalResult = {
                chunks,
                query,
                nodeIds,
                cachedAt: Date.now(),
            };

            await redis.set(key, data, { ex: CACHE_CONFIG.retrievalResults.ttlSeconds });
            console.log(`💾 L2 Cache SET: Retrieval results (${chunks.length} chunks)`);
        } catch (error) {
            console.error('❌ L2 Cache set error:', error);
        }
    }

    /**
     * Invalidate retrieval cache for specific nodes (when documents update)
     */
    async invalidateRetrievalForNodes(nodeIds: string[]): Promise<void> {
        const redis = getRedis();
        if (!redis) return;

        try {
            // Note: In production, you'd use Redis SCAN to find and delete matching keys
            // For now, we rely on TTL expiration
            console.log(`🗑️ L2 Cache: Invalidation requested for nodes: ${nodeIds.join(', ')}`);
        } catch (error) {
            console.error('❌ L2 Cache invalidation error:', error);
        }
    }

    // ==========================================================================
    // L3: Hot Document Cache
    // ==========================================================================

    /**
     * Get hot document key
     */
    private getHotDocKey(nodeId: string, chunkIndex: number): string {
        return `${this.prefix}:l3:hot:${nodeId}:${chunkIndex}`;
    }

    /**
     * Get access count key
     */
    private getAccessCountKey(nodeId: string): string {
        return `${this.prefix}:l3:access:${nodeId}`;
    }

    /**
     * Track document access and potentially promote to hot cache
     */
    async trackDocumentAccess(nodeId: string, chunks: RetrievedChunk[]): Promise<void> {
        const redis = getRedis();
        if (!redis) return;

        try {
            const countKey = this.getAccessCountKey(nodeId);
            const count = await redis.incr(countKey);
            await redis.expire(countKey, CACHE_CONFIG.hotDocuments.ttlSeconds);

            // If document is accessed frequently, cache its chunks
            if (count >= CACHE_CONFIG.hotDocuments.accessCountThreshold) {
                for (let i = 0; i < chunks.length; i++) {
                    const hotKey = this.getHotDocKey(nodeId, i);
                    await redis.set(hotKey, chunks[i], { ex: CACHE_CONFIG.hotDocuments.ttlSeconds });
                }
                console.log(`🔥 L3 Cache: Promoted ${nodeId} to hot cache (access count: ${count})`);
            }
        } catch (error) {
            console.error('❌ L3 Cache tracking error:', error);
        }
    }

    /**
     * Get hot cached chunks for a node
     */
    async getHotChunks(nodeId: string, maxChunks: number = 10): Promise<RetrievedChunk[]> {
        const redis = getRedis();
        if (!redis) return [];

        try {
            const chunks: RetrievedChunk[] = [];

            for (let i = 0; i < maxChunks; i++) {
                const hotKey = this.getHotDocKey(nodeId, i);
                const chunk = await redis.get<RetrievedChunk>(hotKey);
                if (chunk) {
                    chunks.push(chunk);
                    this.stats.l3Hits++;
                } else {
                    break; // No more chunks cached
                }
            }

            if (chunks.length > 0) {
                console.log(`✅ L3 Cache HIT: Hot chunks for ${nodeId} (${chunks.length} chunks)`);
            } else {
                this.stats.l3Misses++;
            }

            return chunks;
        } catch (error) {
            console.error('❌ L3 Cache error:', error);
            return [];
        }
    }

    // ==========================================================================
    // L4: Response Cache (for stable queries)
    // ==========================================================================

    /**
     * Get response cache key
     */
    private getResponseKey(query: string, contextHash: string): string {
        const hash = crypto.createHash('sha256').update(`${query}:${contextHash}`).digest('hex');
        return `${this.prefix}:l4:resp:${hash}`;
    }

    /**
     * Get cached response
     */
    async getCachedResponse(query: string, contextHash: string): Promise<string | null> {
        const redis = getRedis();
        if (!redis) return null;

        try {
            const key = this.getResponseKey(query, contextHash);
            const cached = await redis.get<{ response: string; cachedAt: number }>(key);

            if (cached && cached.response) {
                this.stats.l4Hits++;
                console.log(`✅ L4 Cache HIT: Response (${query.slice(0, 30)}...)`);
                return cached.response;
            }

            this.stats.l4Misses++;
            return null;
        } catch (error) {
            console.error('❌ L4 Cache error:', error);
            return null;
        }
    }

    /**
     * Cache response
     */
    async cacheResponse(query: string, contextHash: string, response: string): Promise<void> {
        const redis = getRedis();
        if (!redis) return;

        try {
            const key = this.getResponseKey(query, contextHash);
            await redis.set(key, { response, cachedAt: Date.now() }, { ex: CACHE_CONFIG.responses.ttlSeconds });
            console.log(`💾 L4 Cache SET: Response (${query.slice(0, 30)}...)`);
        } catch (error) {
            console.error('❌ L4 Cache set error:', error);
        }
    }

    // ==========================================================================
    // Cache Statistics
    // ==========================================================================

    /**
     * Get cache statistics
     */
    getStats(): { l1: CacheStats; l2: CacheStats; l3: CacheStats; l4: CacheStats } {
        const calcHitRate = (hits: number, misses: number) =>
            hits + misses === 0 ? 0 : hits / (hits + misses);

        return {
            l1: { hits: this.stats.l1Hits, misses: this.stats.l1Misses, hitRate: calcHitRate(this.stats.l1Hits, this.stats.l1Misses) },
            l2: { hits: this.stats.l2Hits, misses: this.stats.l2Misses, hitRate: calcHitRate(this.stats.l2Hits, this.stats.l2Misses) },
            l3: { hits: this.stats.l3Hits, misses: this.stats.l3Misses, hitRate: calcHitRate(this.stats.l3Hits, this.stats.l3Misses) },
            l4: { hits: this.stats.l4Hits, misses: this.stats.l4Misses, hitRate: calcHitRate(this.stats.l4Hits, this.stats.l4Misses) },
        };
    }

    /**
     * Reset statistics
     */
    resetStats(): void {
        this.stats = { l1Hits: 0, l1Misses: 0, l2Hits: 0, l2Misses: 0, l3Hits: 0, l3Misses: 0, l4Hits: 0, l4Misses: 0 };
    }

    /**
     * Generate context hash for response caching
     */
    generateContextHash(chunks: RetrievedChunk[]): string {
        const contentString = chunks.map(c => c.content).join('|');
        return crypto.createHash('sha256').update(contentString).digest('hex').slice(0, 16);
    }
}

// Singleton instance
let cacheInstance: RAGCacheService | null = null;

export function getRAGCache(): RAGCacheService {
    if (!cacheInstance) {
        cacheInstance = new RAGCacheService();
    }
    return cacheInstance;
}

export default RAGCacheService;
