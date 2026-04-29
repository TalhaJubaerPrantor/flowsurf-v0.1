/**
 * RAG Metrics Service
 * 
 * Production monitoring for RAG pipeline with:
 * - Latency tracking (end-to-end and per-component)
 * - Cache hit rates
 * - Error rates and types
 * - QPS (queries per second)
 * - Throughput metrics
 */

export interface LatencyMetric {
    operation: string;
    startTime: number;
    endTime?: number;
    durationMs?: number;
    success: boolean;
    metadata?: Record<string, unknown>;
}

export interface ComponentLatency {
    embedding: number;
    retrieval: number;
    reranking: number;
    generation: number;
    total: number;
}

export interface RAGMetrics {
    // Latency
    latencyP50: number;
    latencyP95: number;
    latencyP99: number;
    avgLatency: number;

    // Throughput
    totalQueries: number;
    queriesPerSecond: number;

    // Cache
    cacheHitRate: number;
    l1Hits: number;
    l2Hits: number;

    // Errors
    errorRate: number;
    errorCount: number;
    errorsByType: Record<string, number>;

    // Component breakdown
    componentLatencies: {
        embedding: { avg: number; p95: number };
        retrieval: { avg: number; p95: number };
        reranking: { avg: number; p95: number };
        generation: { avg: number; p95: number };
    };
}

export interface AlertThresholds {
    latencyP95Warning: number;   // ms
    latencyP95Critical: number;  // ms
    errorRateWarning: number;    // percentage
    errorRateCritical: number;   // percentage
    cacheHitRateWarning: number; // percentage
}

const DEFAULT_THRESHOLDS: AlertThresholds = {
    latencyP95Warning: 2500,
    latencyP95Critical: 4000,
    errorRateWarning: 1,
    errorRateCritical: 5,
    cacheHitRateWarning: 50,
};

/**
 * RAG Metrics Service
 */
export class RAGMetricsService {
    private latencies: number[] = [];
    private componentLatencies: Map<string, number[]> = new Map();
    private errors: { type: string; timestamp: number; message: string }[] = [];
    private cacheHits = { l1: 0, l2: 0, misses: 0 };
    private queryCount = 0;
    private startTime = Date.now();
    private thresholds: AlertThresholds;
    private maxSamples = 10000;

    constructor(thresholds: Partial<AlertThresholds> = {}) {
        this.thresholds = { ...DEFAULT_THRESHOLDS, ...thresholds };
        this.componentLatencies.set('embedding', []);
        this.componentLatencies.set('retrieval', []);
        this.componentLatencies.set('reranking', []);
        this.componentLatencies.set('generation', []);
    }

    /**
     * Start timing an operation
     */
    startTimer(operation: string): () => void {
        const start = performance.now();

        return () => {
            const duration = performance.now() - start;
            this.recordLatency(operation, duration);
        };
    }

    /**
     * Record latency for a component
     */
    recordLatency(component: string, durationMs: number): void {
        // Record to component-specific array
        const componentArray = this.componentLatencies.get(component) || [];
        componentArray.push(durationMs);

        // Limit samples to prevent memory issues
        if (componentArray.length > this.maxSamples) {
            componentArray.shift();
        }
        this.componentLatencies.set(component, componentArray);

        // Record to total latencies if it's the main operation
        if (component === 'total') {
            this.latencies.push(durationMs);
            if (this.latencies.length > this.maxSamples) {
                this.latencies.shift();
            }
            this.queryCount++;
        }
    }

    /**
     * Record end-to-end query with component breakdown
     */
    recordQuery(breakdown: ComponentLatency): void {
        this.recordLatency('embedding', breakdown.embedding);
        this.recordLatency('retrieval', breakdown.retrieval);
        this.recordLatency('reranking', breakdown.reranking);
        this.recordLatency('generation', breakdown.generation);
        this.recordLatency('total', breakdown.total);
    }

    /**
     * Record cache hit/miss
     */
    recordCacheHit(level: 'l1' | 'l2' | 'miss'): void {
        if (level === 'miss') {
            this.cacheHits.misses++;
        } else {
            this.cacheHits[level]++;
        }
    }

    /**
     * Record an error
     */
    recordError(type: string, message: string): void {
        this.errors.push({
            type,
            timestamp: Date.now(),
            message,
        });

        // Keep only last 1000 errors
        if (this.errors.length > 1000) {
            this.errors.shift();
        }
    }

    /**
     * Calculate percentile from array
     */
    private percentile(arr: number[], p: number): number {
        if (arr.length === 0) return 0;
        const sorted = [...arr].sort((a, b) => a - b);
        const index = Math.ceil((p / 100) * sorted.length) - 1;
        return sorted[Math.max(0, index)];
    }

    /**
     * Calculate average
     */
    private average(arr: number[]): number {
        if (arr.length === 0) return 0;
        return arr.reduce((a, b) => a + b, 0) / arr.length;
    }

    /**
     * Get component stats
     */
    private getComponentStats(component: string): { avg: number; p95: number } {
        const latencies = this.componentLatencies.get(component) || [];
        return {
            avg: Math.round(this.average(latencies)),
            p95: Math.round(this.percentile(latencies, 95)),
        };
    }

    /**
     * Get current metrics snapshot
     */
    getMetrics(): RAGMetrics {
        const totalCacheAttempts = this.cacheHits.l1 + this.cacheHits.l2 + this.cacheHits.misses;
        const cacheHits = this.cacheHits.l1 + this.cacheHits.l2;
        const elapsedSeconds = (Date.now() - this.startTime) / 1000;

        // Get errors in last 5 minutes for error rate
        const recentErrors = this.errors.filter(e => e.timestamp > Date.now() - 300000);
        const errorsByType: Record<string, number> = {};
        recentErrors.forEach(e => {
            errorsByType[e.type] = (errorsByType[e.type] || 0) + 1;
        });

        return {
            // Latency
            latencyP50: Math.round(this.percentile(this.latencies, 50)),
            latencyP95: Math.round(this.percentile(this.latencies, 95)),
            latencyP99: Math.round(this.percentile(this.latencies, 99)),
            avgLatency: Math.round(this.average(this.latencies)),

            // Throughput
            totalQueries: this.queryCount,
            queriesPerSecond: Math.round((this.queryCount / elapsedSeconds) * 100) / 100,

            // Cache
            cacheHitRate: totalCacheAttempts > 0
                ? Math.round((cacheHits / totalCacheAttempts) * 100)
                : 0,
            l1Hits: this.cacheHits.l1,
            l2Hits: this.cacheHits.l2,

            // Errors
            errorRate: this.queryCount > 0
                ? Math.round((recentErrors.length / Math.min(this.queryCount, 1000)) * 100 * 100) / 100
                : 0,
            errorCount: recentErrors.length,
            errorsByType,

            // Component breakdown
            componentLatencies: {
                embedding: this.getComponentStats('embedding'),
                retrieval: this.getComponentStats('retrieval'),
                reranking: this.getComponentStats('reranking'),
                generation: this.getComponentStats('generation'),
            },
        };
    }

    /**
     * Check alerts and return any triggered
     */
    checkAlerts(): { level: 'warning' | 'critical'; message: string }[] {
        const metrics = this.getMetrics();
        const alerts: { level: 'warning' | 'critical'; message: string }[] = [];

        // Latency alerts
        if (metrics.latencyP95 >= this.thresholds.latencyP95Critical) {
            alerts.push({
                level: 'critical',
                message: `P95 latency ${metrics.latencyP95}ms exceeds critical threshold ${this.thresholds.latencyP95Critical}ms`,
            });
        } else if (metrics.latencyP95 >= this.thresholds.latencyP95Warning) {
            alerts.push({
                level: 'warning',
                message: `P95 latency ${metrics.latencyP95}ms exceeds warning threshold ${this.thresholds.latencyP95Warning}ms`,
            });
        }

        // Error rate alerts
        if (metrics.errorRate >= this.thresholds.errorRateCritical) {
            alerts.push({
                level: 'critical',
                message: `Error rate ${metrics.errorRate}% exceeds critical threshold ${this.thresholds.errorRateCritical}%`,
            });
        } else if (metrics.errorRate >= this.thresholds.errorRateWarning) {
            alerts.push({
                level: 'warning',
                message: `Error rate ${metrics.errorRate}% exceeds warning threshold ${this.thresholds.errorRateWarning}%`,
            });
        }

        // Cache hit rate alerts
        if (metrics.cacheHitRate < this.thresholds.cacheHitRateWarning && metrics.totalQueries > 100) {
            alerts.push({
                level: 'warning',
                message: `Cache hit rate ${metrics.cacheHitRate}% below threshold ${this.thresholds.cacheHitRateWarning}%`,
            });
        }

        return alerts;
    }

    /**
     * Get formatted metrics for logging
     */
    getMetricsSummary(): string {
        const m = this.getMetrics();
        return `
📊 RAG Metrics Summary
━━━━━━━━━━━━━━━━━━━━━
📈 Latency: P50=${m.latencyP50}ms P95=${m.latencyP95}ms P99=${m.latencyP99}ms
⚡ Throughput: ${m.queriesPerSecond} QPS (${m.totalQueries} total)
💾 Cache: ${m.cacheHitRate}% hit rate (L1=${m.l1Hits}, L2=${m.l2Hits})
❌ Errors: ${m.errorRate}% (${m.errorCount} recent)

Component Breakdown:
  • Embedding:  avg=${m.componentLatencies.embedding.avg}ms p95=${m.componentLatencies.embedding.p95}ms
  • Retrieval:  avg=${m.componentLatencies.retrieval.avg}ms p95=${m.componentLatencies.retrieval.p95}ms
  • Reranking:  avg=${m.componentLatencies.reranking.avg}ms p95=${m.componentLatencies.reranking.p95}ms
  • Generation: avg=${m.componentLatencies.generation.avg}ms p95=${m.componentLatencies.generation.p95}ms
    `;
    }

    /**
     * Reset metrics
     */
    reset(): void {
        this.latencies = [];
        this.componentLatencies.forEach((_, key) => {
            this.componentLatencies.set(key, []);
        });
        this.errors = [];
        this.cacheHits = { l1: 0, l2: 0, misses: 0 };
        this.queryCount = 0;
        this.startTime = Date.now();
    }
}

// Singleton
let metricsInstance: RAGMetricsService | null = null;

export function getRAGMetrics(): RAGMetricsService {
    if (!metricsInstance) {
        metricsInstance = new RAGMetricsService();
    }
    return metricsInstance;
}

export default RAGMetricsService;
