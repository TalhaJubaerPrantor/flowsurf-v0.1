/**
 * Context Routing Service
 * 
 * Implements weighted BFS (Breadth-First Search) for context ball expansion.
 * Routes through the graph using semantic + structural + temporal signals.
 */

import { createServiceRoleClient } from '@/lib/supabase/server';
import type {
    ContextBallParams,
    ScoredNode,
    GraphNode,
    GraphEdge,
    AlgorithmConfig,
} from '@/lib/types/graph-context';
import { TraversalError } from '@/lib/types/graph-context';

// =====================================================
// ALGORITHM CONFIGURATION
// =====================================================

const DEFAULT_CONFIG: AlgorithmConfig = {
    scoringWeights: {
        alpha: 0.6,  // Semantic weight
        beta: 0.2,   // Edge weight influence
        gamma: 0.2,  // Structural weight
    },
    edgeTypeBoosts: {
        user_link: 1.0,          // Manually created by user
        import_link: 0.2,        // From canvas import (low by default)
        inferred_semantic: 0.3,  // Automatically detected
        temporal: 0.4,           // Consecutive chat messages
        priority: 0.8,           // User-set priority connection
        default: 1.0,            // Default edge type (increased from 0.5 for better connectivity)
    },
    timeDecayDays: 90,         // Exponential decay halflife
    minScoreThreshold: 0.001,  // Minimum score to include node (lowered from 0.12 to be more permissive)
    defaultRadius: 1,          // Default K-hop distance
    maxRadius: 3,              // Maximum K-hop distance
};

// Priority Queue implementation for weighted BFS
class PriorityQueue<T> {
    private items: Array<{ item: T; priority: number }> = [];

    push(item: T, priority: number): void {
        this.items.push({ item, priority });
        this.items.sort((a, b) => b.priority - a.priority); // Higher priority first
    }

    pop(): T | undefined {
        return this.items.shift()?.item;
    }

    isEmpty(): boolean {
        return this.items.length === 0;
    }

    size(): number {
        return this.items.length;
    }
}

export class ContextRoutingService {
    private config: AlgorithmConfig;

    constructor(config?: Partial<AlgorithmConfig>) {
        this.config = { ...DEFAULT_CONFIG, ...config };
    }

    /**
     * Expand context ball using weighted BFS
     */
    async expandContextBall(params: ContextBallParams): Promise<ScoredNode[]> {
        const {
            seedNodeId,
            queryEmbedding,
            radius,
            maxNodes = 25,
            canvasId,
        } = params;

        try {
            const startTime = Date.now();
            const supabase = await createServiceRoleClient();

            // Initialize priority queue with seed node
            const pq = new PriorityQueue<{
                nodeId: string;
                score: number;
                depth: number;
                path: string[];
            }>();

            pq.push(
                { nodeId: seedNodeId, score: 1.0, depth: 0, path: [seedNodeId] },
                1.0
            );

            const seen = new Set<string>();
            const results: ScoredNode[] = [];

            // Load seed node
            const { data: seedNode } = await supabase
                .from('canvas_nodes')
                .select('*')
                .eq('id', seedNodeId)
                .single();

            console.log(`🔍 Starting weighted BFS from node ${seedNodeId} with radius=${radius}`);

            // Weighted BFS traversal
            while (!pq.isEmpty() && results.length < maxNodes) {
                const current = pq.pop();
                if (!current) break;

                // Skip if already visited
                if (seen.has(current.nodeId)) continue;
                seen.add(current.nodeId);

                // Load node data
                const { data: node, error: nodeError } = await supabase
                    .from('canvas_nodes')
                    .select('*')
                    .eq('id', current.nodeId)
                    .single();

                if (nodeError || !node) {
                    console.warn(`⚠️ Failed to load node ${current.nodeId}`);
                    continue;
                }

                // Calculate combined score
                const scores = await this.calculateNodeScores({
                    node,
                    seedNode: seedNode!,
                    queryEmbedding,
                    currentScore: current.score,
                    depth: current.depth,
                });

                const combinedScore = scores.combined;

                // Filter by minimum threshold
                if (combinedScore < this.config.minScoreThreshold) {
                    console.log(`   ❌ Node ${current.nodeId} filtered out (score ${combinedScore.toFixed(3)} < threshold ${this.config.minScoreThreshold})`);
                    continue;
                }

                console.log(`   ✅ Node ${current.nodeId} included (score ${combinedScore.toFixed(3)}, depth ${current.depth})`);


                // Add to results
                results.push({
                    nodeId: current.nodeId,
                    score: combinedScore,
                    depth: current.depth,
                    path: current.path,
                    metadata: {
                        semanticScore: scores.semantic,
                        structuralScore: scores.structural,
                        edgeScore: scores.edge,
                        timeDecay: scores.timeDecay,
                    },
                    node: node as GraphNode,
                });

                // 🐛 DEBUG: Log node data to see structure
                console.log(`🐛 DEBUG Node ${current.nodeId}:`, {
                    nodeType: node.node_type,
                    hasNodeData: !!node.node_data,
                    nodeDataType: typeof node.node_data,
                    nodeDataKeys: node.node_data && typeof node.node_data === 'object' ? Object.keys(node.node_data) : 'N/A',
                    nodeDataPreview: node.node_data ? JSON.stringify(node.node_data).slice(0, 200) : 'null',
                });

                // 🔗 IMPORTED CANVAS SUPPORT: Check if this node is a canvas reference (imported canvas)
                // Canvas nodes have nodeType === 'canvas' and canvasLink field pointing to source canvas
                if (node.node_type === 'canvas' && node.node_data && typeof node.node_data === 'object') {
                    const nodeData = node.node_data as any;
                    const sourceCanvasId = nodeData.canvasLink;

                    if (sourceCanvasId) {
                        console.log(`🔗 Detected imported canvas node: ${current.nodeId} -> source canvas: ${sourceCanvasId}`);

                        // Fetch all nodes from the imported canvas
                        const importedNodes = await this.getImportedCanvasNodes(sourceCanvasId, params.userId);

                        console.log(`📦 Found ${importedNodes.length} nodes in imported canvas`);

                        // Add imported nodes to results with appropriate scoring
                        for (const importedNode of importedNodes) {
                            // Skip if already visited
                            if (seen.has(importedNode.id)) {
                                continue;
                            }

                            // Calculate score for imported node (slightly lower than direct neighbors)
                            const importedScores = await this.calculateNodeScores({
                                node: importedNode,
                                seedNode: seedNode!,
                                queryEmbedding,
                                currentScore: combinedScore * 0.7, // 0.7 multiplier for imported nodes
                                depth: current.depth + 1,
                            });

                            const importedCombinedScore = importedScores.combined;

                            // Filter by threshold
                            if (importedCombinedScore < this.config.minScoreThreshold) {
                                continue;
                            }

                            console.log(`   ✅ Imported node ${importedNode.id} included (score ${importedCombinedScore.toFixed(3)})`);

                            // Add to results
                            results.push({
                                nodeId: importedNode.id,
                                score: importedCombinedScore,
                                depth: current.depth + 1,
                                path: [...current.path, importedNode.id],
                                metadata: {
                                    semanticScore: importedScores.semantic,
                                    structuralScore: importedScores.structural,
                                    edgeScore: importedScores.edge * 0.7, // Imported nodes have slightly lower edge score
                                    timeDecay: importedScores.timeDecay,
                                },
                                node: importedNode,
                            });

                            seen.add(importedNode.id);
                        }
                    }
                }

                // Expand neighbors if within radius
                if (current.depth < radius) {
                    const neighbors = await this.getNeighborNodes(current.nodeId, canvasId);

                    console.log(`🔗 Node ${current.nodeId} has ${neighbors.length} neighbors`);

                    for (const { edge, neighborId } of neighbors) {
                        if (seen.has(neighborId)) {
                            console.log(`   ⏭️ Skipping ${neighborId} (already seen)`);
                            continue;
                        }

                        // Calculate edge boost
                        const edgeBoost = this.getEdgeBoost(edge);
                        const neighborScore = combinedScore * edgeBoost;

                        console.log(`   ➕ Adding neighbor ${neighborId} to queue (score: ${neighborScore.toFixed(3)}, edge boost: ${edgeBoost})`);

                        pq.push(
                            {
                                nodeId: neighborId,
                                score: neighborScore,
                                depth: current.depth + 1,
                                path: [...current.path, neighborId],
                            },
                            neighborScore
                        );
                    }
                } else {
                    console.log(`⛔ Node ${current.nodeId} at max depth (${current.depth}/${radius}), not expanding`);
                }
            }

            const endTime = Date.now();
            console.log(`✅ Weighted BFS completed: ${results.length} nodes in ${endTime - startTime}ms`);

            // Sort by score descending and return top maxNodes
            return results
                .sort((a, b) => b.score - a.score)
                .slice(0, maxNodes);

        } catch (error) {
            console.error('❌ Context ball expansion failed:', error);
            throw new TraversalError('Failed to expand context ball', {
                seedNodeId,
                radius,
                error: String(error),
            });
        }
    }

    /**
     * Calculate all component scores for a node
     */
    private async calculateNodeScores(params: {
        node: GraphNode;
        seedNode: GraphNode;
        queryEmbedding: number[];
        currentScore: number;
        depth: number;
    }): Promise<{
        semantic: number;
        structural: number;
        edge: number;
        timeDecay: number;
        combined: number;
    }> {
        const { node, seedNode, queryEmbedding, currentScore, depth } = params;

        // 1. Semantic similarity score
        const semantic = await this.calculateSemanticScore(
            node.embedding,
            queryEmbedding
        );

        // 2. Structural similarity score
        const structural = this.calculateStructuralScore(
            node.positionalCode,
            seedNode.positionalCode
        );

        // 3. Edge score (will be multiplied by edge weight during traversal)
        const edge = depth === 0 ? 1.0 : 0.5; // Seed node gets full score

        // 4. Time decay score
        const timeDecay = this.calculateTimeDecay(node.lastInteractedAt);

        // 5. Combined score
        const { alpha, beta, gamma } = this.config.scoringWeights;

        const combined =
            currentScore *
            (alpha * semantic + beta * edge + gamma * structural) *
            timeDecay;

        return {
            semantic,
            structural,
            edge,
            timeDecay,
            combined,
        };
    }

    /**
     * Calculate semantic similarity using cosine similarity
     */
    private async calculateSemanticScore(
        nodeEmbedding: number[] | undefined,
        queryEmbedding: number[]
    ): Promise<number> {
        if (!nodeEmbedding || nodeEmbedding.length === 0) {
            // IMPORTANT: Return baseline score instead of 0 for nodes without embeddings
            // This allows directly connected nodes to be included based on structural/edge scores
            // A score of 0 would cause nodes to be filtered out entirely
            console.log(`⚠️ Node missing embedding - using baseline semantic score of 0.5`);
            return 0.5;
        }

        return this.cosineSimilarity(nodeEmbedding, queryEmbedding);
    }

    /**
     * Calculate structural similarity based on positional encoding
     */
    private calculateStructuralScore(
        nodePositional: number[] | undefined,
        seedPositional: number[] | undefined
    ): number {
        if (!nodePositional || !seedPositional) {
            return 0.0;
        }

        return this.cosineSimilarity(nodePositional, seedPositional);
    }

    /**
     * Calculate time decay factor
     */
    private calculateTimeDecay(lastInteractedAt?: Date | string): number {
        if (!lastInteractedAt) return 1.0;

        const now = new Date();
        const lastInteraction = new Date(lastInteractedAt);
        const daysSince = (now.getTime() - lastInteraction.getTime()) / (1000 * 60 * 60 * 24);

        // Exponential decay: exp(-days / halflife)
        return Math.exp(-daysSince / this.config.timeDecayDays);
    }

    /**
     * Get edge boost based on edge type and weight
     */
    private getEdgeBoost(edge: GraphEdge): number {
        const typeBoost = this.config.edgeTypeBoosts[edge.edgeType] || 1.0; // Default to 1.0 for better connectivity
        const weight = edge.weight || 1.0; // Default to 1.0 instead of 0.5

        return typeBoost * weight;
    }

    /**
     * Get neighbor nodes connected to a given node
     */
    private async getNeighborNodes(
        nodeId: string,
        canvasId: string
    ): Promise<Array<{ edge: GraphEdge; neighborId: string }>> {
        const supabase = await createServiceRoleClient();

        // Get all edges connected to this node
        const { data: edges, error } = await supabase
            .from('canvas_edges')
            .select('*')
            .eq('canvas_id', canvasId)
            .or(`source_node_id.eq.${nodeId},target_node_id.eq.${nodeId}`);

        if (error || !edges) {
            return [];
        }

        return edges.map((edge) => ({
            edge: edge as GraphEdge,
            neighborId:
                edge.source_node_id === nodeId
                    ? edge.target_node_id
                    : edge.source_node_id,
        }));
    }

    /**
     * Cosine similarity between two vectors
     */
    private cosineSimilarity(a: number[], b: number[]): number {
        if (a.length !== b.length) return 0;

        let dotProduct = 0;
        let normA = 0;
        let normB = 0;

        for (let i = 0; i < a.length; i++) {
            dotProduct += a[i] * b[i];
            normA += a[i] * a[i];
            normB += b[i] * b[i];
        }

        normA = Math.sqrt(normA);
        normB = Math.sqrt(normB);

        if (normA === 0 || normB === 0) return 0;

        return dotProduct / (normA * normB);
    }

    /**
     * Get recommended radius based on intent
     */
    getRadiusForIntent(intent: string): number {
        const intentRadiusMap: Record<string, number> = {
            // No expansion for new topics
            new_topic: 0,
            start: 0,
            create: 0,

            // Deep expansion for comparative/explanatory queries
            explain: 2,
            compare: 2,
            why: 2,
            interpret: 2,
            analyze: 2,

            // Medium expansion for general queries
            general: 1,
            question: 1,
            research: 1,

            // Specific expansion for coding/instruction
            coding: 1,
            instruction: 1,
        };

        return intentRadiusMap[intent.toLowerCase()] ?? this.config.defaultRadius;
    }

    /**
     * Fetch all nodes from an imported canvas (for imported canvas context support)
     */
    async getImportedCanvasNodes(sourceCanvasId: string, userId: string): Promise<GraphNode[]> {
        try {
            const supabase = await createServiceRoleClient();

            const { data, error } = await supabase
                .from('canvas_nodes')
                .select('*')
                .eq('canvas_id', sourceCanvasId)
                .eq('user_id', userId);

            if (error) {
                console.error('❌ Failed to fetch imported canvas nodes:', error);
                return [];
            }

            console.log(`📦 Fetched ${data?.length || 0} nodes from imported canvas ${sourceCanvasId}`);
            return (data || []) as GraphNode[];
        } catch (error) {
            console.error('❌ Error fetching imported canvas nodes:', error);
            return [];
        }
    }

    /**
     * Filter nodes by graph_id (respect isolation)
     */
    filterByGraphCommunity(
        scoredNodes: ScoredNode[],
        allowedGraphIds: string[]
    ): ScoredNode[] {
        if (allowedGraphIds.length === 0) {
            return scoredNodes;
        }

        return scoredNodes.filter((node) => {
            const graphId = node.node?.graphId;
            return !graphId || allowedGraphIds.includes(graphId);
        });
    }

    /**
     * Get configuration
     */
    getConfig(): AlgorithmConfig {
        return { ...this.config };
    }

    /**
     * Update configuration
     */
    updateConfig(newConfig: Partial<AlgorithmConfig>): void {
        this.config = { ...this.config, ...newConfig };
    }
}

// Singleton instance
let instance: ContextRoutingService | null = null;

export function getContextRoutingService(
    config?: Partial<AlgorithmConfig>
): ContextRoutingService {
    if (!instance) {
        instance = new ContextRoutingService(config);
    }
    return instance;
}

export default ContextRoutingService;
