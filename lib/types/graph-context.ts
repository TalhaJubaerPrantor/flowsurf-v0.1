/**
 * Type definitions for Graph-Based Context Management System
 */

// =====================================================
// CORE TYPES
// =====================================================

export type EdgeType =
    | 'user_link'           // Manually created by user
    | 'import_link'         // From canvas import
    | 'inferred_semantic'   // Automatically detected
    | 'temporal'            // Consecutive chat messages
    | 'priority'            // User-set priority connection
    | 'default';            // Default edge type

export type ContextDecision =
    | 'INCLUDE_FULL'        // Include full content
    | 'INCLUDE_SUMMARY'     // Include 1-2 sentence summary
    | 'IGNORE';             // Not relevant

// =====================================================
// NODE & EDGE INTERFACES
// =====================================================

export interface GraphNode {
    id: string;
    canvasId: string;
    userId: string;
    nodeType: string;
    label?: string;
    positionX: number;
    positionY: number;
    nodeData: Record<string, unknown>;

    // Vector embeddings
    embedding?: number[];
    typeEmbedding?: number[];
    positionalCode?: number[];

    // Content
    text_content?: string;
    chunkIndex: number;
    sizeTokens?: number;

    // Metadata
    graphId?: string;
    lastInteractedAt: Date;
    createdAt: Date;
    updatedAt: Date;
}

export interface GraphEdge {
    id: string;
    canvasId: string;
    userId: string;
    sourceNodeId: string;
    targetNodeId: string;
    sourceHandle?: string;
    targetHandle?: string;
    edgeType: EdgeType;
    edgeData: Record<string, unknown>;

    // Weight and metadata
    weight: number; // [0, 1]
    topicClusterId?: string;
    lastInteractedAt: Date;
    createdByUserId?: string;
    createdAt: Date;
}

export interface GraphCommunity {
    id: string;
    canvasId: string;
    membershipNodes: string[];
    summaryText?: string;
    summaryEmbedding?: number[];
    nodeCount: number;
    lastUpdatedAt: Date;
    createdAt: Date;
    metadata: Record<string, unknown>;
}

// =====================================================
// CONTEXT RETRIEVAL TYPES
// =====================================================

export interface ScoredNode {
    nodeId: string;
    score: number;
    depth: number;
    path: string[];
    metadata: {
        semanticScore: number;
        structuralScore: number;
        edgeScore: number;
        timeDecay: number;
    };
    node?: GraphNode;
}

export interface ContextBallParams {
    seedNodeId: string;
    queryEmbedding: number[];
    radius: number; // K-hop distance
    maxNodes?: number;
    canvasId: string;
    userId: string;
}

export interface FilteredNode {
    nodeId: string;
    nodeType: string;
    label?: string;
    snippet: string;
    fullContent?: string;
    score: number;
    depth: number;
    decision: ContextDecision;
    reasoning: string;
    metadata?: {
        sourceCanvas?: string;  // Track if node is from an imported canvas
        isImported?: boolean;
    };
}

export interface TraversalMetadata {
    seedNode: string;
    radius: number;
    nodesVisited: number;
    nodesIncluded: number;
    timeMs: number;
    algorithm: 'weighted_bfs' | 'semantic_only';
}

// =====================================================
// CONTEXT QUERY & RESPONSE
// =====================================================

export interface ContextQueryParams {
    userId: string;
    canvasId: string;
    chatNodeId: string;
    query: string;
    intent?: string;
    options?: {
        includeMemory?: boolean;
        includeDocuments?: boolean;
        includeGraph?: boolean;
        maxTokens?: number;
        maxMemoryTokens?: number;
        maxDocumentTokens?: number;
        maxGraphTokens?: number;
    };
}

export interface ContextResponse {
    context: {
        memory: string;
        documents: string;
        graph: string;
        combined: string;
    };
    metadata: {
        nodeCount: number;
        graphTraversal: TraversalMetadata;
        weights: {
            memory: number;
            documents: number;
            graph: number;
        };
        confidence: number;
    };
    provenance: {
        includedNodes: Array<{
            nodeId: string;
            score: number;
            reason: string;
            decision: ContextDecision;
        }>;
    };
}

export interface ContextQuery {
    id: string;
    userId: string;
    canvasId: string;
    chatNodeId: string;
    queryText: string;
    queryEmbedding?: number[];
    intentCategory?: string;
    intentConfidence?: number;
    contextNodes: FilteredNode[];
    traversalMetadata: TraversalMetadata;
    fusionWeights: {
        memory: number;
        documents: number;
        graph: number;
    };
    retrievalTimeMs: number;
    totalTokens: number;
    createdAt: Date;
}

// =====================================================
// SCORING & ALGORITHM PARAMETERS
// =====================================================

export interface ScoringWeights {
    alpha: number;   // Semantic weight
    beta: number;    // Edge weight influence
    gamma: number;   // Structural weight
}

export interface EdgeTypeBoosts {
    user_link: number;
    import_link: number;
    inferred_semantic: number;
    temporal: number;
    priority: number;
    default: number;
}

export interface AlgorithmConfig {
    scoringWeights: ScoringWeights;
    edgeTypeBoosts: EdgeTypeBoosts;
    timeDecayDays: number;
    minScoreThreshold: number;
    defaultRadius: number;
    maxRadius: number;
}

// =====================================================
// INTENT-BASED CONFIGURATION
// =====================================================

export interface IntentConfig {
    radius: number;
    fusionWeights: {
        memory: number;
        documents: number;
        graph: number;
    };
}

export type IntentConfigMap = {
    [intent: string]: IntentConfig;
};

// =====================================================
// GRAPH ANALYSIS TYPES
// =====================================================

export interface BridgeInfo {
    edge: GraphEdge;
    fromCommunityId: string;
    toCommunityId: string;
    bridgeScore: number;
    shouldMerge: boolean;
}

export interface GraphStructure {
    communities: GraphCommunity[];
    bridges: BridgeInfo[];
    isolatedNodes: string[];
    totalNodes: number;
    totalEdges: number;
}

// =====================================================
// EMBEDDING GENERATION TYPES
// =====================================================

export interface EmbeddingRequest {
    nodeId: string;
    text: string;
    model?: 'text-embedding-3-small' | 'text-embedding-3-large' | 'text-embedding-ada-002';
}

export interface EmbeddingResponse {
    nodeId: string;
    embedding: number[];
    dimensions: number;
    model: string;
    tokens: number;
}

// =====================================================
// CACHE KEYS
// =====================================================

export const CacheKeys = {
    graphSummary: (canvasId: string, graphId: string) =>
        `graph:summary:${canvasId}:${graphId}`,

    topicCluster: (canvasId: string, topicHash: string) =>
        `topic:${canvasId}:${topicHash}`,

    nodeNeighbors: (nodeId: string) =>
        `neighbors:${nodeId}`,

    agentFilterDecision: (queryHash: string) =>
        `filter:${queryHash}`,

    nodeEmbedding: (nodeId: string) =>
        `embedding:${nodeId}`,
} as const;

// =====================================================
// ERROR TYPES
// =====================================================

export class GraphContextError extends Error {
    constructor(
        message: string,
        public code: string,
        public details?: Record<string, unknown>
    ) {
        super(message);
        this.name = 'GraphContextError';
    }
}

export class EmbeddingError extends GraphContextError {
    constructor(message: string, details?: Record<string, unknown>) {
        super(message, 'EMBEDDING_ERROR', details);
        this.name = 'EmbeddingError';
    }
}

export class TraversalError extends GraphContextError {
    constructor(message: string, details?: Record<string, unknown>) {
        super(message, 'TRAVERSAL_ERROR', details);
        this.name = 'TraversalError';
    }
}

export class CommunityDetectionError extends GraphContextError {
    constructor(message: string, details?: Record<string, unknown>) {
        super(message, 'COMMUNITY_DETECTION_ERROR', details);
        this.name = 'CommunityDetectionError';
    }
}
