/**
 * Rate Limiting Utilities
 * 
 * Simple in-memory rate limiting for canvas sharing endpoints
 * For production using Supabase (Postgres) backed rate limiting.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

interface RateLimitConfig {
    windowMs: number  // Time window in milliseconds
    maxRequests: number  // Maximum requests per window
}

interface RateLimitEntry {
    count: number
    resetAt: number
}

// In-memory storage (for single-instance deployment)
// For production with multiple instances, use Redis/Upstash
const rateLimitStore = new Map<string, RateLimitEntry>()

/**
 * Check if a request should be rate limited
 * 
 * @param identifier - Unique identifier (IP address, user ID, share token, etc.)
 * @param config - Rate limit configuration
 * @returns Object with allowed status and remaining requests
 */
export function checkRateLimit(
    identifier: string,
    config: RateLimitConfig = { windowMs: 60000, maxRequests: 10 }
): {
    allowed: boolean
    remainingRequests: number
    resetAt: number
} {
    const now = Date.now()
    const entry = rateLimitStore.get(identifier)

    // If no entry or window has passed, create new entry
    if (!entry || entry.resetAt < now) {
        rateLimitStore.set(identifier, {
            count: 1,
            resetAt: now + config.windowMs
        })
        return {
            allowed: true,
            remainingRequests: config.maxRequests - 1,
            resetAt: now + config.windowMs
        }
    }

    // Increment counter
    entry.count++

    // Check if limit exceeded
    if (entry.count > config.maxRequests) {
        return {
            allowed: false,
            remainingRequests: 0,
            resetAt: entry.resetAt
        }
    }

    return {
        allowed: true,
        remainingRequests: config.maxRequests - entry.count,
        resetAt: entry.resetAt
    }
}

/**
 * Clean up expired entries (call periodically)
 */
export function cleanupRateLimitStore() {
    const now = Date.now()
    for (const [key, entry] of rateLimitStore.entries()) {
        if (entry.resetAt < now) {
            rateLimitStore.delete(key)
        }
    }
}

/**
 * Get client IP address from request headers
 */
export function getClientIp(headers: Headers): string {
    // Check various headers that might contain the real client IP
    const forwardedFor = headers.get('x-forwarded-for')
    if (forwardedFor) {
        // x-forwarded-for can contain multiple IPs, take the first one
        return forwardedFor.split(',')[0].trim()
    }

    const realIp = headers.get('x-real-ip')
    if (realIp) {
        return realIp
    }

    const cfConnectingIp = headers.get('cf-connecting-ip') // Cloudflare
    if (cfConnectingIp) {
        return cfConnectingIp
    }

    // Fallback
    return 'unknown'
}

// Cleanup interval removed for serverless compatibility.
// Use pg_cron or external scheduler to clean up database entries.

/**
 * Example usage in server action:
 * 
 * ```typescript
 * const headers = await headers()
 * const clientIp = getClientIp(headers)
 * const rateLimit = checkRateLimit(clientIp, {
 *   windowMs: 60000, // 1 minute
 *   maxRequests: 10  // 10 requests per minute
 * })
 * 
 * if (!rateLimit.allowed) {
 *   return {
 *     success: false,
 *     error: 'RATE_LIMITED',
 *     resetAt: rateLimit.resetAt
 *   }
 * }
 * ```
 */

/**
 * For production with Redis/Upstash:
 * 
 * ```typescript
 * import { Redis } from '@upstash/redis'
 * 
 * const redis = new Redis({
 *   url: process.env.UPSTASH_REDIS_REST_URL,
 *   token: process.env.UPSTASH_REDIS_REST_TOKEN,
 * })
 * 
 * export async function checkRateLimitRedis(
 *   identifier: string,
 *   config: RateLimitConfig
 * ) {
 *   const key = `rate_limit:${identifier}`
 *   const count = await redis.incr(key)
 *   
 *   if (count === 1) {
 *     await redis.expire(key, Math.floor(config.windowMs / 1000))
 *   }
 *   
 *   return {
 *     allowed: count <= config.maxRequests,
 *     remainingRequests: Math.max(0, config.maxRequests - count),
 *   }
 * }
 * ```
 */

/**
 * Check if a request should be rate limited using Supabase
 * Uses a Fixed Window algorithm backed by Postgres
 * 
 * @param client - Supabase client
 * @param identifier - Unique identifier
 * @param config - Rate limit configuration
 */
export async function checkRateLimitSupabase(
    client: SupabaseClient,
    identifier: string,
    config: RateLimitConfig = { windowMs: 60000, maxRequests: 10 }
): Promise<{
    allowed: boolean
    remainingRequests: number
    resetAt: number
}> {
    const now = Date.now()

    // 1. Get current window
    const { data: entry, error } = await client
        .from('rate_limits')
        .select('*')
        .eq('key', identifier)
        .single()

    // Handle initial state or error (fail open)
    if (error && error.code !== 'PGRST116') {
        console.warn('Rate limit read error, allowing request:', error)
        return {
            allowed: true,
            remainingRequests: config.maxRequests - 1,
            resetAt: now + config.windowMs
        }
    }

    // 2. Check if window expired or entry doesn't exist
    if (!entry || (now - entry.last_request_at) > config.windowMs) {
        // Start new window
        const { error: upsertError } = await client
            .from('rate_limits')
            .upsert({
                key: identifier,
                count: 1,
                last_request_at: now
            })

        if (upsertError) {
            console.error('Rate limit upsert error:', upsertError)
        }

        return {
            allowed: true,
            remainingRequests: config.maxRequests - 1,
            resetAt: now + config.windowMs
        }
    }

    // 3. Check limit
    if (entry.count >= config.maxRequests) {
        return {
            allowed: false,
            remainingRequests: 0,
            resetAt: entry.last_request_at + config.windowMs
        }
    }

    // 4. Increment
    const { error: updateError } = await client
        .from('rate_limits')
        .update({ count: entry.count + 1 })
        .eq('key', identifier)

    if (updateError) {
        console.error('Rate limit update error:', updateError)
    }

    return {
        allowed: true,
        remainingRequests: config.maxRequests - (entry.count + 1),
        resetAt: entry.last_request_at + config.windowMs
    }
}

