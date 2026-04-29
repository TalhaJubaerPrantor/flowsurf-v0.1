/**
 * Context Cache Service
 * 
 * Provides Redis-based caching for frequently accessed graph context data
 */

import { Redis } from '@upstash/redis';

const redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const CACHE_TTL = {
    COMMUNITY_SUMMARY: 3600, // 1 hour
    TOPIC_CLUSTER: 1800, // 30 minutes
    HOT_NEIGHBORS: 600, // 10 minutes
    QUERY_RESULT: 300, // 5 minutes
    NODE_EMBEDDING: 7200, // 2 hours
};

const KEY_PREFIX = {
    COMMUNITY: 'graph:community:',
    TOPIC: 'graph:topic:',
    NEIGHBORS: 'graph:neighbors:',
    QUERY: 'graph:query:',
    EMBEDDING: 'graph:embedding:',
};

export class ContextCacheService {
    async setCommunitySummary(communityId: string, summary: any): Promise<void> {
        const key = `${KEY_PREFIX.COMMUNITY}${communityId}`;
        await redis.set(key, JSON.stringify(summary), { ex: CACHE_TTL.COMMUNITY_SUMMARY });
    }

    async getCommunitySummary(communityId: string): Promise<any | null> {
        const key = `${KEY_PREFIX.COMMUNITY}${communityId}`;
        const cached = await redis.get(key);
        return cached ? JSON.parse(cached as string) : null;
    }

    async invalidateCommunity(communityId: string): Promise<void> {
        await redis.del(`${KEY_PREFIX.COMMUNITY}${communityId}`);
    }

    async setHotNeighbors(nodeId: string, neighbors: Array<{ nodeId: string; score: number }>): Promise<void> {
        const key = `${KEY_PREFIX.NEIGHBORS}${nodeId}`;
        await redis.set(key, JSON.stringify(neighbors), { ex: CACHE_TTL.HOT_NEIGHBORS });
    }

    async getHotNeighbors(nodeId: string): Promise<Array<{ nodeId: string; score: number }> | null> {
        const key = `${KEY_PREFIX.NEIGHBORS}${nodeId}`;
        const cached = await redis.get(key);
        return cached ? JSON.parse(cached as string) : null;
    }

    async clearAll(): Promise<void> {
        const allKeys = await redis.keys('graph:*');
        if (allKeys.length > 0) {
            await redis.del(...allKeys);
        }
    }
}

let instance: ContextCacheService | null = null;

export function getContextCacheService(): ContextCacheService {
    if (!instance) {
        instance = new ContextCacheService();
    }
    return instance;
}

export default ContextCacheService;
