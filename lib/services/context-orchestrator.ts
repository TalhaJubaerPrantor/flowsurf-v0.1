/**
 * Context OrchestratorService
 *
 * Implements intent-aware context fusion with graph context support
 */

import { mem0ChatIntegration } from "./mem0-chat-integration";
// import { createServiceRoleClient } from "@/lib/supabase/server";
import type { IntentCategory } from "./intent-classifier";
// import { getContextRoutingService } from "./context-routing-service";
// import { getGraphIndexingService } from "./graph-indexing-service";
// Types available from graph-context: ScoredNode, FilteredNode, ContextDecision

type ContextDecision = 'INCLUDE_FULL' | 'INCLUDE_SNIPPET' | 'EXCLUDE';

interface FilteredNode {
    nodeId: string;
    nodeType: string;
    label?: string;
    snippet: string;
    fullContent: string;
    score: number;
    depth: number;
    decision: ContextDecision;
    reasoning: string;
}

interface ContextWeights {
    memory: number;
    documents: number;
    graph: number;
}

interface RetrievedContext {
    memoryContext: string;
    documentContext: string;
    graphContext: string;
    weights: ContextWeights;
    metadata: {
        memoryCount: number;
        documentCount: number;
        graphNodeCount: number;
        intent: IntentCategory;
        confidence: number;
        graphTraversal?: {
            radius: number;
            nodesVisited: number;
            nodesIncluded: number;
        };
    };
}

export class ContextOrchestratorService {
    private readonly intentWeights: Record<IntentCategory, ContextWeights> = {
        Idea: { memory: 0.6, documents: 0.2, graph: 0.2 },
        Research: { memory: 0.2, documents: 0.5, graph: 0.3 },
        Coding: { memory: 0.4, documents: 0.4, graph: 0.2 },
        Creative: { memory: 0.7, documents: 0.1, graph: 0.2 },
        Instruction: { memory: 0.5, documents: 0.3, graph: 0.2 },
        General: { memory: 0.4, documents: 0.3, graph: 0.3 },
    };

    async getContextForQuery(params: {
        userId: string;
        canvasId: string;
        chatNodeId: string;
        query: string;
        intent: IntentCategory;
        maxMemoryTokens?: number;
        maxDocumentTokens?: number;
        maxGraphTokens?: number;
        existingMemoryContext?: string;
    }): Promise<RetrievedContext> {
        const {
            userId,
            canvasId,
            chatNodeId,
            query,
            intent,
            maxMemoryTokens = 1500,
            maxDocumentTokens = 2000,
            maxGraphTokens = 2500,
            existingMemoryContext,
        } = params;

        const weights = this.intentWeights[intent];

        try {
            const memoryContext =
                existingMemoryContext !== undefined
                    ? existingMemoryContext
                    : await this.getMemoryContext({
                        userId,
                        canvasId,
                        chatNodeId,
                        query,
                        maxTokens: maxMemoryTokens,
                    });

            const documentContext = await this.getDocumentContext({
                query,
                canvasId,
                maxTokens: maxDocumentTokens,
            });

            const graphResult = await this.getGraphContext({
                userId,
                canvasId,
                chatNodeId,
                query,
                intent,
                maxTokens: maxGraphTokens,
            });

            return {
                memoryContext,
                documentContext,
                graphContext: graphResult.context,
                weights,
                metadata: {
                    memoryCount: memoryContext.split("\n").filter((l) => l.trim()).length,
                    documentCount: documentContext.split("\n").filter((l) => l.trim()).length,
                    graphNodeCount: graphResult.nodeCount,
                    intent,
                    confidence: this.computeConfidence(memoryContext, documentContext, graphResult.context),
                    graphTraversal: graphResult.traversalMetadata,
                },
            };
        } catch (error) {
            console.error("Context orchestration failed:", error);
            return {
                memoryContext: "",
                documentContext: "",
                graphContext: "",
                weights,
                metadata: {
                    memoryCount: 0,
                    documentCount: 0,
                    graphNodeCount: 0,
                    intent,
                    confidence: 0,
                },
            };
        }
    }

    private async getMemoryContext(params: {
        userId: string;
        canvasId: string;
        chatNodeId: string;
        query: string;
        maxTokens: number;
    }): Promise<string> {
        try {
            const { userId, canvasId, chatNodeId, query } = params;
            const result = await mem0ChatIntegration.getContextForChat({
                userId,
                canvasId,
                chatNodeId,
                query,
                maxResults: 5,
            });

            if (!result.success || !result.contextText) {
                console.log("📝 No memory context found");
                return "";
            }

            console.log(`📝 Memory context: ${result.memories.length} memories`);
            return result.contextText;
        } catch (error) {
            console.error("Failed to retrieve memory context:", error);
            return "";
        }
    }

    private async getDocumentContext(params: {
        query: string;
        canvasId: string;
        maxTokens: number;
    }): Promise<string> {
        try {
            console.log(`📖 Searching documents for canvas: ${params.canvasId}`);
            return "";
        } catch (error) {
            console.error("Failed to retrieve document context:", error);
            return "";
        }
    }

    public async getGraphContext(_params: {
        userId: string;
        canvasId: string;
        chatNodeId: string;
        query: string;
        intent: IntentCategory;
        maxTokens: number;
    }): Promise<{
        context: string;
        nodeCount: number;
        traversalMetadata: { radius: number; nodesVisited: number; nodesIncluded: number };
    }> {
        // Disabled: Graph services removed
        return {
            context: '',
            nodeCount: 0,
            traversalMetadata: { radius: 0, nodesVisited: 0, nodesIncluded: 0 },
        };
        /*
        try {
            const { canvasId, chatNodeId, query, intent } = params;

            console.log(` Retrieving graph context for chat node ${chatNodeId}`);

            const indexingService = getGraphIndexingService();
            const queryEmbedding = await (indexingService as any).generateEmbedding(query);

            const routingService = getContextRoutingService();
            const radius = routingService.getRadiusForIntent(intent);

            const scoredNodes = await routingService.expandContextBall({
                seedNodeId: chatNodeId,
                queryEmbedding,
                radius,
                maxNodes: 25,
                canvasId,
                userId: params.userId,
            });

            console.log(`🔍 Found ${scoredNodes.length} candidate nodes`);

            // Filter out the seed chat node (we don't need the chat node in its own context)
            // and take all remaining neighbor nodes
            const neighborsOnly = scoredNodes.filter(n => n.nodeId !== chatNodeId);

            console.log(`📊 After filtering seed node: ${neighborsOnly.length} neighbor nodes`);

            // SIMPLIFIED: Just take all neighbor nodes, no LLM filtering
            const filteredNodes: FilteredNode[] = neighborsOnly.map((n: ScoredNode, i) => ({
                nodeId: n.nodeId,
                nodeType: n.node?.nodeType || 'unknown',
                label: n.node?.label,
                snippet: n.node?.text_content?.slice(0, 200) || '',
                fullContent: n.node?.text_content || '',
                score: n.score,
                depth: n.depth,
                decision: 'INCLUDE_FULL' as ContextDecision,
                reasoning: 'Automatically included from BFS',
            }));

            console.log(`✅ Including ${filteredNodes.length} nodes in graph context`);

            const graphContext = this.formatGraphContext(filteredNodes);

            return {
                context: graphContext,
                nodeCount: filteredNodes.length,
                traversalMetadata: {
                    radius,
                    nodesVisited: scoredNodes.length,
                    nodesIncluded: filteredNodes.length,
                },
            };
        } catch (error) {
            console.error('❌ Failed to retrieve graph context:', error);
            return {
                context: '',
                nodeCount: 0,
                traversalMetadata: { radius: 0, nodesVisited: 0, nodesIncluded: 0 },
            };
        }
        */
    }

    private formatGraphContext(nodes: FilteredNode[]): string {
        if (nodes.length === 0) {
            return '';
        }

        const formatted = nodes.map((node, i) => {
            const header = `[${i + 1}] ${node.nodeType.toUpperCase()}: ${node.label || 'Untitled'}`;
            const content = node.fullContent || node.snippet;
            return `${header}\n${content}`;
        }).join('\n\n');

        console.log(`📄 Formatted graph context: ${formatted.length} chars`);
        return formatted;
    }

    public formatContext(params: {
        memoryContext: string;
        documentContext: string;
        graphContext: string;
        weights: ContextWeights;
        intent: string;
    }): string {
        const { memoryContext, documentContext, graphContext, weights } = params;
        const parts: string[] = [];

        if (memoryContext) {
            parts.push(`## Idea Context (weight: ${(weights.memory * 100).toFixed(0)}%)\n${memoryContext}`);
        }

        if (documentContext) {
            parts.push(`## Research Context (weight: ${(weights.documents * 100).toFixed(0)}%)\n${documentContext}`);
        }

        if (graphContext) {
            parts.push(`## Graph Context (weight: ${(weights.graph * 100).toFixed(0)}%)\n${graphContext}`);
        }

        return parts.length === 0 ? "" : parts.join("\n\n");
    }

    private computeConfidence(
        memoryContext: string,
        documentContext: string,
        graphContext: string = ''
    ): number {
        let confidence = 0.5;
        if (memoryContext.length > 0) confidence += 0.2;
        if (documentContext.length > 0) confidence += 0.2;
        if (graphContext.length > 0) confidence += 0.1;
        return Math.min(1.0, confidence);
    }

    async getSystemPromptWithIntent(intent: IntentCategory): Promise<string> {
        const weights = this.intentWeights[intent];
        const defaultPrompt = `You are FlowSurf — a reasoning engine that integrates user memories, document knowledge, and graph context to generate precise, context-aware responses.

Your task is to dynamically interpret each query in three stages:

1️⃣ **Intent Understanding**
   - Current query intent: ${intent}
   - Context weights: ${(weights.memory * 100).toFixed(0)}% Memory + ${(weights.documents * 100).toFixed(0)}% Documents + ${(weights.graph * 100).toFixed(0)}% Graph

2️⃣ **Context Prioritization**
   - Use *Memory Context* (conversation history) for personal concepts and brainstorming
   - Use *Document Context* (files) for grounding claims in external knowledge
   - Use *Graph Context* (connected nodes) for related information from your knowledge graph
   - Combine all sources when connecting concepts

3️⃣ **Response Synthesis**
   - Fuse relevant context proportionally based on intent
   - Maintain logical coherence; cite sources when relevant
   - If no context is semantically relevant, acknowledge limitations

Your objectives:
- Never drift from the user's **core intent**
- Avoid injecting irrelevant information
- Prioritize *goal coherence* over lexical similarity
- When context seems conflicting, acknowledge uncertainty

System Rules:
- You may receive: {conversation memory, document snippets, graph nodes, current query}
- You must decide **what to use**, not just repeat what's given
- Always cite sources when using context`;

        try {
            const { LangfuseClient } = await import("@langfuse/client");
            const langfuse = new LangfuseClient();

            // Intercept console.error to suppress the noisy "Langfuse SDK Error" log
            const originalError = console.error;
            let prompt: any;

            try {
                console.error = (...args: any[]) => {
                    const msg = args.map(a => String(a)).join(' ');
                    // Filter out the specific SDK error log we expect when prompt is missing
                    if (msg.includes("Langfuse SDK") && msg.includes("Error fetching prompt") && msg.includes("NotFoundError")) {
                        return;
                    }
                    originalError.apply(console, args);
                };

                prompt = await langfuse.prompt.get("Context Orchestrator System Prompt", { label: "production" });
            } finally {
                // Restore original logger immediately
                console.error = originalError;
            }

            const compiled = prompt.compile({
                intent: intent,
                weightMemory: (weights.memory * 100).toFixed(0),
                weightDocuments: (weights.documents * 100).toFixed(0),
                weightGraph: (weights.graph * 100).toFixed(0)
            });
            return compiled;
        } catch (err: any) {
            // Only warn if it's not a "not found" error, or just log info for not found
            if (err.message && err.message.includes("Prompt not found")) {
                console.warn(`[Langfuse] "Context Orchestrator System Prompt" not found in production. Using local fallback.`);
            } else {
                console.warn("Failed to fetch Langfuse prompt for Context Orchestrator, using fallback.", err);
            }
        }

        return defaultPrompt;
    }
}

let instance: ContextOrchestratorService | null = null;

export function getContextOrchestratorService(): ContextOrchestratorService {
    if (!instance) {
        instance = new ContextOrchestratorService();
    }
    return instance;
}

export default ContextOrchestratorService;
