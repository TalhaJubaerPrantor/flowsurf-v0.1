/**
 * LightRAG-based Intelligent RAG Service
 */

import { mem0ChatIntegration } from "./mem0-chat-integration";
import OpenAI from "openai";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
// import { getContextOrchestratorService } from "./context-orchestrator";
import { usageAnalytics, type UsageCounts } from "./usage-analytics";
import { lightragClient, type QueryMode, type QueryResponse } from "./lightrag-client";
import { langfuseService } from "./langfuse-service";
import { LangfuseClient } from "@langfuse/client";
import { kreuzbergClient } from "./kreuzberg-client";

// =====================================================
// TYPES
// =====================================================

export interface UsageChunkPayload {
    model: string;
    usage: UsageCounts;
    metadata?: Record<string, unknown>;
    assistantMessage: string;
}

export interface StreamChunk {
    type: "text" | "thinking" | "sources" | "usage" | "done" | "error";
    content?: string;
    sources?: Array<{ file: string; page: number; relevance: number }>;
    error?: string;
    usagePayload?: UsageChunkPayload;
}

// =====================================================
// UTILITIES
// =====================================================

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

function estimateTokens(text: string): number {
    return Math.max(1, Math.ceil((text || "").length / 4));
}

/**
 * Detect user instructions in the query
 */
function detectUserInstructions(query: string): {
    sentenceCount?: number;
    shouldBeBrief: boolean;
    shouldBeSimple: boolean;
    shouldBeBullets: boolean;
    shouldBeParagraph: boolean;
} {
    const lowerQuery = query.toLowerCase();
    const result = {
        sentenceCount: undefined as number | undefined,
        shouldBeBrief: false,
        shouldBeSimple: false,
        shouldBeBullets: false,
        shouldBeParagraph: false,
    };

    const sentenceMatch = lowerQuery.match(
        /(?:respond|answer|explain)\s+(?:in|with)?\s+(\d+)\s+sentences?/i
    );
    if (sentenceMatch) {
        result.sentenceCount = parseInt(sentenceMatch[1]);
    }

    if (/be brief|be concise|short answer|keep it short|briefly|concisely/.test(lowerQuery)) {
        result.shouldBeBrief = true;
    }

    if (/explain simply|explain like|eli5|simple terms|layman|easy to understand/.test(lowerQuery)) {
        result.shouldBeSimple = true;
    }

    if (/bullet points?|list format|as a list/.test(lowerQuery)) {
        result.shouldBeBullets = true;
    }

    if (/paragraph|narrative|prose|write|paragraph form/.test(lowerQuery) && !result.shouldBeBullets) {
        result.shouldBeParagraph = true;
    }

    return result;
}

/**
 * Build adaptive system prompt based on user instructions
 */
function buildAdaptiveSystemPrompt(
    userInstructions: ReturnType<typeof detectUserInstructions>,
    hasDocuments: boolean
): string {
    // Default Fallback Prompt if Langfuse fails or for adaptive overrides
    if (
        userInstructions.sentenceCount ||
        userInstructions.shouldBeBrief ||
        userInstructions.shouldBeSimple ||
        userInstructions.shouldBeBullets
    ) {
        let prompt = `You are a helpful AI assistant.\n\nResponse Requirements:`;

        if (userInstructions.sentenceCount) {
            prompt += `\n- IMPORTANT: Answer in EXACTLY ${userInstructions.sentenceCount} sentence(s).`;
        }
        if (userInstructions.shouldBeBrief) {
            prompt += `\n- Keep your answer brief and to the point.`;
        }
        if (userInstructions.shouldBeSimple) {
            prompt += `\n- Explain in simple terms that anyone can understand.`;
        }
        if (userInstructions.shouldBeBullets) {
            prompt += `\n- Format your response as a bullet point list.`;
        } else if (userInstructions.shouldBeParagraph) {
            prompt += `\n- Format your response as clear paragraphs.`;
        }

        prompt += `\n\nDocument Context:`;
        if (hasDocuments) {
            prompt += `\n- Use information from the provided documents when relevant.
- CITE sources using [1], [2], etc. matching document numbers in context.`;
        } else {
            prompt += `\n- No documents available for this query.`;
        }

        return prompt;
    }

    // Minimal fallback
    return `You are a helpful AI assistant. Answer using the provided context.`;
}

/**
 * Select query mode based on query characteristics
 */
function selectQueryMode(query: string): QueryMode {
    const lowerQuery = query.toLowerCase();
    if (
        /who is|what is|when was|where is|how many|how much|what does|define|explain/.test(lowerQuery)
    ) {
        return "local";
    }
    if (
        /overview|summarize|summary|main themes|key points|overall|general/.test(lowerQuery)
    ) {
        return "global";
    }
    if (/compare|versus|vs\.|difference between|relationship between/.test(lowerQuery)) {
        return "hybrid";
    }
    return "mix";
}

// =====================================================
// MAIN SERVICE CLASS
// =====================================================

export class LightRAGService {
    /**
     * Get node IDs connected to a chat node via edges
     */
    private async getConnectedNodeIds(
        chatNodeId: string,
        userId: string,
        canvasId: string,
        injectedSupabaseClient?: any
    ): Promise<Array<{ id: string; type: string; data: any }>> {
        console.log(`🔍 [getConnectedNodeIds] Searching for edges connected to ${chatNodeId}`);
        try {
            const supabase = injectedSupabaseClient || (await createClient());

            const { data: rawEdges, error: edgesError } = await supabase
                .from("canvas_edges")
                .select("source_node_id, target_node_id")
                .eq("canvas_id", canvasId)
                .eq("user_id", userId)
                .or(`source_node_id.eq.${chatNodeId},target_node_id.eq.${chatNodeId}`);

            if (edgesError) {
                console.error(`❌ [getConnectedNodeIds] Edges query error:`, edgesError);
                return [];
            }

            if (!rawEdges || rawEdges.length === 0) {
                console.log(`⚠️ [getConnectedNodeIds] No edges found for node ${chatNodeId} in canvas ${canvasId}`);
                return [];
            }

            const nodeIds = new Set<string>();
            for (const edge of rawEdges) {
                if (edge.source_node_id !== chatNodeId) {
                    nodeIds.add(edge.source_node_id);
                }
                if (edge.target_node_id !== chatNodeId) {
                    nodeIds.add(edge.target_node_id);
                }
            }

            const connectedIds = Array.from(nodeIds);

            if (connectedIds.length === 0) return [];

            // 2. Filter for file nodes only to ensure we only scope to documents
            const { data: fileNodes, error: nodesError } = await supabase
                .from("canvas_nodes")
                .select("id, node_type, node_data")
                .in("id", connectedIds);

            if (nodesError) {
                console.error(`❌ [getConnectedNodeIds] Nodes filter error:`, nodesError);
                return [];
            }

            // Log detailed breakdown of node types found
            const nodeTypeBreakdown = (fileNodes || []).reduce((acc: Record<string, number>, n: any) => {
                acc[n.node_type] = (acc[n.node_type] || 0) + 1;
                return acc;
            }, {});
            
            console.log(`✅ [getConnectedNodeIds] Found ${fileNodes?.length} connected nodes: ${Object.entries(nodeTypeBreakdown).map(([type, count]) => `${count}x${type}`).join(', ')}`);

            return (fileNodes || []).map((n: any) => ({
                id: n.id,
                type: n.node_type,
                data: n.node_data || {}
            }));
        } catch (error) {
            console.error("❌ [getConnectedNodeIds] Unexpected error:", error);
            return [];
        }
    }

    /**
     * Recursively resolve context from nodes, expanding Canvas nodes
     * 
     * ARCHITECTURE:
     * - FILE NODES: Use vector search (embeddings) - needed for large documents
     * - TEXT/NOTE/PROMPT/SCREENSHOT/UPLOAD: Use direct content - no embeddings needed
     * 
     * WHY NO EMBEDDINGS FOR SMALL CONTENT?
     * - Screenshots, notes, text nodes are typically small (< 10KB)
     * - Sending full content to LLM is cheaper than embedding + retrieval
     * - Embeddings are useful for large docs where we need to find relevant chunks
     */
    private async resolveContextNodes(
        nodes: Array<{ id: string; type: string; data: any }>,
        userId: string,
        supabase: any,
        depth: number = 0
    ): Promise<{
        searchIds: string[];
        directContent: string[];
    }> {
        const searchIds: string[] = [];
        const directContent: string[] = [];
        const MAX_DEPTH = 2; // Prevent infinite recursion

        if (depth > MAX_DEPTH) return { searchIds, directContent };

        const promises = nodes.map(async (node) => {
            console.log(`   🔄 Processing node: ${node.id} (type='${node.type}')`);
            
            // 1. FILE NODES -> Vector Search (for large documents)
            if (node.type === 'file') {
                console.log(`      ✅ FILE node - adding to search IDs for vector search`);
                searchIds.push(node.id);
            }
            // 2. TEXT / NOTE / PROMPT NODES -> Direct Content (no embeddings needed)
            else if (node.type === 'text' || node.type === 'note' || node.type === 'prompt') {
                console.log(`      ✅ TEXT/NOTE/PROMPT node - using direct content`);
                
                let content = "";
                if (typeof node.data.text === 'string') content = node.data.text;
                else if (typeof node.data.content === 'string') content = node.data.content;
                else if (typeof node.data.noteContent === 'string') {
                    // Strip HTML from note content
                    content = node.data.noteContent.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
                }
                else if (typeof node.data.chatInputDraft === 'string') content = node.data.chatInputDraft;
                // For prompt nodes, also get prompt and response
                else if (typeof node.data.prompt === 'string') {
                    content = `Prompt: ${node.data.prompt}`;
                    if (typeof node.data.response === 'string') {
                        content += `\n\nResponse: ${node.data.response}`;
                    }
                }

                if (content && content.trim().length > 0) {
                    console.log(`      📄 Direct content: ${content.length} chars`);
                    directContent.push(`[${node.type.charAt(0).toUpperCase() + node.type.slice(1)}]: ${content}`);
                }
            }
            // 3. SCREENSHOT NODES -> Use cached vision/OCR text (extracted via GPT Vision)
            else if (node.type === 'screenshot') {
                console.log(`      🖼️ SCREENSHOT node detected`);
                
                // Use cached vision text first (GPT-5 Nano analysis)
                if (typeof node.data.visionText === 'string' && node.data.visionText.trim()) {
                    console.log(`      📄 Using cached vision text (${node.data.visionText.length} chars)`);
                    directContent.push(`[Screenshot - Vision Analysis]: ${node.data.visionText}`);
                }
                // Fallback to OCR text (backward compatibility)
                else if (typeof node.data.ocrText === 'string' && node.data.ocrText.trim()) {
                    console.log(`      📄 Using cached OCR text (${node.data.ocrText.length} chars)`);
                    directContent.push(`[Screenshot]: ${node.data.ocrText}`);
                } else {
                    // No cached text - log for debugging
                    console.log(`      ⚠️ No vision/OCR text cached for screenshot ${node.id}`);
                    const imgUrl = node.data.url || node.data.fileUrl || node.data.screenshotUrl || node.data.previewUrl;
                    if (imgUrl) {
                        console.log(`      💡 Image URL exists but not processed: ${imgUrl.substring(0, 50)}...`);
                    }
                }
            }
            // 4. UPLOAD NODES -> Use cached vision/OCR text or process documents
            else if (node.type === 'upload') {
                console.log(`      📤 UPLOAD node detected`);
                const uploadFileUrl = node.data.fileUrl || node.data.url || node.data.downloadUrl;
                const uploadFileName = node.data.fileName || node.data.file_name || 'uploaded-file';
                console.log(`      File: ${uploadFileName}, HasURL: ${!!uploadFileUrl}`);
                
                // Check for cached vision text first (GPT-5 Nano analysis)
                if (typeof node.data.visionText === 'string' && node.data.visionText.trim()) {
                    console.log(`      📄 Using cached vision text (${node.data.visionText.length} chars)`);
                    directContent.push(`[Upload - Vision Analysis]: ${node.data.visionText}`);
                }
                // Fallback to OCR text (backward compatibility)
                else if (typeof node.data.ocrText === 'string' && node.data.ocrText.trim()) {
                    console.log(`      📄 Using cached OCR text (${node.data.ocrText.length} chars)`);
                    directContent.push(`[Upload - Image]: ${node.data.ocrText}`);
                } else if (uploadFileUrl) {
                    // Check if it's an image by MIME type or file extension
                    const mimeType = node.data.mimeType || node.data.contentType || '';
                    const isImage = mimeType.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(uploadFileName);
                    
                    if (isImage) {
                        console.log(`      ⚠️ Image upload without vision analysis: ${uploadFileName}`);
                    } else {
                        // Non-image file - try document extraction via Kreuzberg
                        try {
                            console.log(`      📄 [Document] Extracting text from ${uploadFileName}...`);
                            const extractResult = await kreuzbergClient.extractWithOcr({
                                fileUrl: uploadFileUrl,
                                enableChunking: false
                            });
                            if (extractResult.success && extractResult.content) {
                                directContent.push(`[Upload - Document]: ${extractResult.content}`);
                            }
                        } catch (err) {
                            console.error(`❌ [Upload] Failed to process document ${node.id}:`, err);
                        }
                    }
                }
            }
            // 5. CANVAS NODES -> Recursive Expansion
            else if (node.type === 'canvas' || node.type === 'canvas-link') {
                // Imported canvas usually has a 'canvasId' or similar in data
                const targetCanvasId = node.data.details?.id || node.data.canvasId;

                if (targetCanvasId) {
                    console.log(`📂 [Canvas Expansion] Entering canvas ${targetCanvasId}`);
                    // Fetch nodes from that canvas
                    const { data: childNodes } = await supabase
                        .from("canvas_nodes")
                        .select("id, node_type, node_data")
                        .eq("canvas_id", targetCanvasId)
                        .eq("user_id", userId);

                    if (childNodes) {
                        const mappedChildren = childNodes.map((n: any) => ({
                            id: n.id,
                            type: n.node_type,
                            data: n.node_data || {}
                        }));

                        const childResult = await this.resolveContextNodes(mappedChildren, userId, supabase, depth + 1);
                        searchIds.push(...childResult.searchIds);
                        directContent.push(...childResult.directContent);
                    }
                }
            }
        });

        await Promise.all(promises);
        return { searchIds, directContent };
    }

    /**
     * Public method to get connected files for a chat node
     */
    public async getConnectedFiles(
        chatNodeId: string,
        userId: string,
        canvasId: string
    ): Promise<Array<{ node_id: string; file_name: string; file_type: string; file_url?: string }>> {
        try {
            const nodes = await this.getConnectedNodeIds(chatNodeId, userId, canvasId);

            return nodes
                .filter(n => n.type === 'file')
                .map((node) => {
                    const data = node.data || {};
                    return {
                        node_id: node.id,
                        file_name: data.fileName || data.file_name || "Unknown File",
                        file_type: data.fileType || data.file_type || "application/octet-stream",
                        file_url: data.fileUrl || data.file_url,
                    };
                })
                .filter((f) => f.file_url);
        } catch (error) {
            console.error("Error in getConnectedFiles:", error);
            return [];
        }
    }

    /**
     * Audit log the exact context used for a query
     */
    private async recordContextQuery(
        userId: string,
        canvasId: string,
        chatNodeId: string,
        query: string,
        documentIds: string[],
        queryMode: string
    ) {
        try {
            const supabase = createServiceRoleClient();
            await supabase.from('context_queries').insert({
                user_id: userId,
                canvas_id: canvasId,
                chat_node_id: chatNodeId,
                query_text: query,
                context_nodes: documentIds.map(id => ({
                    node_id: id,
                    decision: 'explicit_lightrag_scope',
                    source: 'canvas_edges'
                })),
                intent_category: 'LightRAG',
                traversal_metadata: {
                    mode: queryMode,
                    nodeCount: documentIds.length
                }
            });
        } catch (err) {
            console.warn("Failed to log context query audit:", err);
        }
    }

    /**
     * Query with LightRAG-based context retrieval
     * Now Traceable with Langfuse
     */
    async *queryWithContext(
        query: string,
        chatNodeId: string,
        userId: string,
        canvasId: string,
        model: string = "gpt-5-mini",
        intent: string = "General",
        injectedSupabaseClient?: any,
        // isLowCostMode available for future optimization
        _isLowCostMode = false
    ): AsyncGenerator<StreamChunk, void, unknown> {

        // ---------------------------------------------------------
        // 1. INITIALIZE LANGFUSE TRACE
        // ---------------------------------------------------------
        const trace = langfuseService.createTrace({
            name: "RAG Query",
            userId: userId,
            metadata: {
                canvasId,
                chatNodeId,
                model,
                env: process.env.NODE_ENV || "development"
            },
            input: { query, intent }
        });

        // Trace flushing handled by background process

        // const startTime = Date.now(); // Available for timing if needed
        let fullResponse = "";
        let promptTokens = 0;
        let completionTokens = 0;
        let ragContext = "";
        // graphContextText available for graph context if re-enabled
        let lightragResponse: QueryResponse | null = null;
        let conversationContext = "";

        console.log(`\n🚀 [LightRAG] Processing query (Trace: ${trace.id})`);

        let systemPromptStored = "";

        try {
            // ---------------------------------------------------------
            // 2. FETCH SYSTEM PROMPT (LANGFUSE)
            // ---------------------------------------------------------
            const langfuse = new LangfuseClient();
            try {
                // Fetch from Langfuse (returns object, need to compile to string)
                const prompt = await langfuse.prompt.get("Chat System Prompt", { label: "production" });
                console.log(`🎭 [Langfuse] Fetched system prompt "Chat System Prompt" (v${prompt.version})`);
                systemPromptStored = prompt.compile({});
            } catch (_err) {
                console.warn(`🎭 [Langfuse] Failed to fetch system prompt, using fallback.`);
            }

            yield { type: "thinking", content: "Retrieving conversation history..." };
            yield { type: "thinking", content: "Gathering multi-source context..." };

            const supabase = injectedSupabaseClient || (await createClient());

            // ---------------------------------------------------------
            // 3. PARALLEL CONTEXT RETRIEVAL
            // ---------------------------------------------------------
            const retrievalSpan = trace.span({
                name: "Context Retrieval",
                input: { query }
            });

            // MEM0 SPAN
            const mem0Span = retrievalSpan.span({
                name: "Mem0 Search",
                input: { query, maxResults: 5 }
            });

            const [memoriContext, rawConnectedNodes] = await Promise.all([
                mem0ChatIntegration.getContextForChat({
                    userId, canvasId, chatNodeId, query, maxResults: 5
                }),
                this.getConnectedNodeIds(chatNodeId, userId, canvasId, supabase),
            ]);

            // Resolve context nodes (handle OCR, Text, Canvas expansion)
            const { searchIds, directContent } = await this.resolveContextNodes(
                rawConnectedNodes,
                userId,
                supabase
            );

            // Finish Mem0 Span
            const memories = memoriContext?.memories || [];
            mem0Span.end({
                output: {
                    found: memories.length,
                    memories: memories.map(m => m?.memory)
                }
            });

            // MEM0 FALLBACK TRACING
            if (memories.length === 0) {
                const fallbackSpan = retrievalSpan.span({
                    name: "DB Fallback Retrieval",
                    input: { reason: "Mem0 returned 0 results" }
                });
                fallbackSpan.end({ output: "Proceeding with empty memory context" });
            }

            // EDGE CONNECTION LOGGING - Show detailed breakdown
            const nodeTypeBreakdown = rawConnectedNodes.reduce((acc, node) => {
                acc[node.type] = (acc[node.type] || 0) + 1;
                return acc;
            }, {} as Record<string, number>);
            
            console.log(`✅ Chat node connected to ${rawConnectedNodes.length} nodes (${Object.entries(nodeTypeBreakdown).map(([type, count]) => `${count} ${type}`).join(', ')})`);
            console.log(`   → Expanded to ${searchIds.length} search IDs and ${directContent.length} direct content items`);
            if (directContent.length > 0) {
                directContent.forEach(content => console.log(`     📄 ${content.substring(0, 80)}...`));
            }

            // Add direct content to RAG context
            if (directContent.length > 0) {
                ragContext += "\n\n--- Direct Node Context ---\n" + directContent.join("\n\n");
            }

            // GRAPH / LIGHTRAG SPAN
            if (searchIds.length > 0) {
                const lightragAvailable = await lightragClient.isAvailable();
                const queryMode = selectQueryMode(query);

                const lightragSpan = retrievalSpan.span({
                    name: "LightRAG Retrieval",
                    input: {
                        query,
                        mode: queryMode,
                        documentIds: searchIds
                    }
                });

                if (lightragAvailable) {
                    // Log explicit audit
                    this.recordContextQuery(userId, canvasId, chatNodeId, query, searchIds, queryMode)
                        .catch(err => console.warn(`[Audit] Log failed:`, err));

                    yield { type: "thinking", content: "Searching knowledge graph..." };

                    try {
                        lightragResponse = await lightragClient.query({
                            query,
                            mode: queryMode,
                            topK: 10,
                            documentIds: searchIds,
                        });

                        if (lightragResponse && lightragResponse.success) {
                            // Combine context
                            const retrievedContext = lightragResponse.context || lightragResponse.answer || "";
                            if (retrievedContext) {
                                ragContext += `\n\n--- Knowledge Graph Context ---\n${retrievedContext}`;
                            }

                            const metadata = lightragResponse.metadata || {};

                            lightragSpan.end({
                                output: {
                                    success: true,
                                    contextLength: retrievedContext?.length || 0,
                                    processingTime: lightragResponse.processing_time_ms,
                                    metadata: metadata
                                }
                            });

                            // Also enrich the parent retrieval span if router was used
                            if (lightragResponse.router_used && lightragResponse.metadata) {
                                retrievalSpan.update({
                                    metadata: lightragResponse.metadata
                                });
                            }
                        } else {
                            lightragSpan.end({
                                output: { success: false, error: lightragResponse?.error }
                            });
                        }
                    } catch (lrErr) {
                        lightragSpan.end({
                            output: { success: false, error: String(lrErr) }
                        });
                    }
                } else {
                    lightragSpan.end({ output: "LightRAG Service Unavailable" });
                }
            }

            retrievalSpan.end();

            // ---------------------------------------------------------
            // 4. CONSTRUCT PROMPT
            // ---------------------------------------------------------
            conversationContext = Array.isArray(memories)
                ? memories.map((m, i) => `[Memory ${i + 1}]: ${m.memory}`).join("\n")
                : "";

            const documentContext = ragContext ? `\n\n--- Document Context ---\n${ragContext}` : "";

            const fullContext = [conversationContext, documentContext]
                .filter(Boolean)
                .join("\n");

            const userInstructions = detectUserInstructions(query);
            const systemPrompt = systemPromptStored || buildAdaptiveSystemPrompt(
                userInstructions,
                !!ragContext
            );

            const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
                { role: "system", content: systemPrompt },
                {
                    role: "user",
                    content: fullContext
                        ? `Context:\n${fullContext}\n\n---\n\nQuestion: ${query}`
                        : query,
                },
            ];

            // ---------------------------------------------------------
            // 5. SYNTHESIS (LLM GENERATION)
            // ---------------------------------------------------------
            yield { type: "thinking", content: "Generating response..." };

            const resolvedModel = model === "gpt-4o-mini" ? "gpt-5-mini" : model;
            const isGpt5Mini = resolvedModel === 'gpt-5-mini';

            // Create Generation Trace with comprehensive context metadata
            const generation = trace.generation({
                name: "LLM Synthesis",
                model: resolvedModel,
                modelParameters: {
                    temperature: isGpt5Mini ? 1.0 : 0.7,
                    max_tokens: 2048
                },
                input: messages,
                metadata: {
                    ...lightragResponse?.metadata,
                    connectedNodes: {
                        count: rawConnectedNodes.length,
                        types: [...new Set(rawConnectedNodes.map(n => n.type))],
                        details: rawConnectedNodes.map(n => ({
                            id: n.id,
                            type: n.type,
                            processed: true
                        }))
                    },
                    contextSources: {
                        memories: memories.length,
                        documents: searchIds.length,
                        directContent: directContent.length,
                        screenshots: rawConnectedNodes.filter(n => n.type === 'screenshot').length,
                        uploads: rawConnectedNodes.filter(n => n.type === 'upload').length,
                        textNodes: rawConnectedNodes.filter(n => ['text', 'note', 'prompt'].includes(n.type)).length
                    }
                }
            });

            try {
                const stream = await openai.chat.completions.create({
                    model: resolvedModel,
                    messages,
                    stream: true,
                    temperature: isGpt5Mini ? 1.0 : 0.7,
                    ...(isGpt5Mini ? { max_completion_tokens: 2048 } : { max_tokens: 2048 }),
                    stream_options: { include_usage: true },
                });

                for await (const chunk of stream) {
                    const content = chunk.choices[0]?.delta?.content;
                    if (content) {
                        fullResponse += content;
                        yield { type: "text", content };
                    }

                    if (chunk.usage) {
                        promptTokens = chunk.usage.prompt_tokens || 0;
                        completionTokens = chunk.usage.completion_tokens || 0;
                    }
                }

                // Estimate if missing
                if (promptTokens === 0) promptTokens = estimateTokens(JSON.stringify(messages));
                if (completionTokens === 0) completionTokens = estimateTokens(fullResponse);

                // End Generation Trace with Usage
                generation.end({
                    output: fullResponse,
                    usage: {
                        promptTokens,
                        completionTokens,
                        totalTokens: promptTokens + completionTokens,
                        // Langfuse calculates cost automatically based on model name usually, 
                        // or we can pass unit costs if needed. gpt-5-mini might be custom.
                    }
                });

            } catch (openaiErr) {
                console.error("OpenAI Error:", openaiErr);
                generation.end({
                    output: null,
                    level: "ERROR",
                    statusMessage: String(openaiErr)
                });
                throw openaiErr;
            }

            // ---------------------------------------------------------
            // 6. FINALIZE & ANALYTICS
            // ---------------------------------------------------------
            // 6. CONTEXT METADATA & SOURCE TRACKING
            // ---------------------------------------------------------

            // Store sources
            const sources: Array<{ file: string; page: number; relevance: number; content?: string; nodeType?: string }> = [];
            
            // Track connected node sources
            const connectedNodesSources = rawConnectedNodes.map((node) => ({
                nodeId: node.id,
                nodeType: node.type,
                label: node.data?.label || node.data?.fileName || `${node.type} node`,
            }));
            
            // Add LightRAG/document sources
            if (lightragResponse?.context) {
                sources.push({
                    file: "LightRAG Knowledge Graph",
                    page: 1,
                    relevance: 1.0,
                    content: lightragResponse.context.substring(0, 500) + "...",
                    nodeType: "documents"
                });
            }
            
            // Add memory sources
            if (memories.length > 0) {
                sources.push({
                    file: `Mem0 Memories (${memories.length} items)`,
                    page: 1,
                    relevance: 0.9,
                    nodeType: "memory"
                });
            }
            
            // Add connected node sources (screenshots, uploads, text nodes, etc)
            for (const item of connectedNodesSources) {
                sources.push({
                    file: `${item.label} (${item.nodeType})`,
                    page: 1,
                    relevance: 0.85,
                    nodeType: item.nodeType
                });
            }
            
            yield { type: "sources", sources };
            
            // Metadata is logged internally, no need to emit as stream chunk
            console.log(`📊 [RAG] Context aggregation complete: ${rawConnectedNodes.length} connected nodes, ${memories.length} memories, ${searchIds.length} documents`);

            // Usage Payload
            const usage: UsageCounts = {
                promptTokens,
                completionTokens,
                totalTokens: promptTokens + completionTokens,
                costUsd: 0 // Frontend usage mostly
            };

            yield {
                type: "usage",
                usagePayload: {
                    model,
                    usage,
                    assistantMessage: fullResponse,
                    metadata: {
                        traceId: trace.id,
                        queryMode: lightragResponse ? selectQueryMode(query) : "fallback"
                    },
                },
            };

            // PostHog / Usage Analytics
            await usageAnalytics.recordChatCompletion({
                userId,
                canvasId,
                chatNodeId,
                model,
                messages: (Array.isArray(messages) && messages.length > 0)
                    ? messages.map(m => ({ role: m.role, content: typeof m.content === 'string' ? m.content : '' }))
                    : [],
                assistantMessage: fullResponse,
                usage: {
                    prompt_tokens: promptTokens,
                    completion_tokens: completionTokens,
                    total_tokens: promptTokens + completionTokens,
                },
                metadata: { traceId: trace.id }
            });

            yield { type: "done" };

        } catch (error) {
            console.error("❌ RAG Process failed:", error);
            // End root trace with error
            trace.update({
                output: { error: String(error) }
            });
            yield {
                type: "error",
                error: error instanceof Error ? error.message : "Unknown error",
            };
        } finally {
            // Update root trace
            // Update root trace with final response
            trace.update({ output: fullResponse });
            // Fire and forget flush
            langfuseService.flush();
        }
    }
}

let serviceInstance: LightRAGService | null = null;

export function getLightRAGService(): LightRAGService {
    if (!serviceInstance) {
        serviceInstance = new LightRAGService();
    }
    return serviceInstance;
}

