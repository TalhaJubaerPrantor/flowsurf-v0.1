import { NextRequest, NextResponse } from 'next/server';
import { getContextOrchestratorService } from '@/lib/services/context-orchestrator';
import { createServiceRoleClient, createClient } from '@/lib/supabase/server';
import type { IntentCategory } from '@/lib/services/intent-classifier';

export async function POST(req: NextRequest) {
    try {
        const supabase = await createClient();

        // Check authentication
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        // Parse request body
        const body = await req.json();
        const {
            canvasId,
            query,
            chatNodeId,
            intent = 'General',
            maxTokens = 4000,
            options = {}
        } = body;

        if (!canvasId || !query || !chatNodeId) {
            return NextResponse.json(
                { error: 'Missing required fields: canvasId, query, chatNodeId' },
                { status: 400 }
            );
        }

        // Get context orchestrator
        const orchestrator = getContextOrchestratorService();

        // Calculate token budgets based on options or defaults
        // We roughly split the maxTokens budget based on intent weights, 
        // but here we just pass the total or specific limits if provided
        const maxGraphTokens = options.maxGraphTokens || Math.floor(maxTokens * 0.4);
        const maxMemoryTokens = options.maxMemoryTokens || Math.floor(maxTokens * 0.3);
        const maxDocumentTokens = options.maxDocumentTokens || Math.floor(maxTokens * 0.3);

        console.log(`🔍 Retrieving context for query: "${query.slice(0, 50)}..." (Intent: ${intent})`);

        // Retrieve context
        const context = await orchestrator.getContextForQuery({
            userId: user.id,
            canvasId,
            chatNodeId,
            query,
            intent: intent as IntentCategory,
            maxGraphTokens,
            maxMemoryTokens,
            maxDocumentTokens,
        });

        // Log query to database for provenance/debugging
        // We use service role client to bypass RLS if needed, though user should have access
        const adminDb = createServiceRoleClient();

        await adminDb.from('context_queries').insert({
            user_id: user.id,
            canvas_id: canvasId,
            chat_node_id: chatNodeId,
            query_text: query,
            intent_category: intent,
            intent_confidence: 1.0, // Assuming 1.0 if passed from client, or we could re-classify

            // Store results
            context_nodes: context.metadata.graphTraversal?.nodesIncluded || 0, // Simplified for now
            traversal_metadata: context.metadata.graphTraversal || {},

            // Store weights
            fusion_weights: context.weights,

            // Metrics
            total_tokens: context.metadata.memoryCount + context.metadata.documentCount + context.metadata.graphNodeCount, // Approximation
        });

        return NextResponse.json({
            context: {
                memory: context.memoryContext,
                documents: context.documentContext,
                graph: context.graphContext,
            },
            metadata: context.metadata,
            weights: context.weights,
            formattedPrompt: orchestrator.formatContext({
                memoryContext: context.memoryContext,
                documentContext: context.documentContext,
                graphContext: context.graphContext,
                weights: context.weights,
                intent
            })
        });

    } catch (error) {
        console.error('❌ Context retrieval failed:', error);
        // Don't expose sensitive error details to clients
        return NextResponse.json(
            { error: 'Failed to retrieve context' },
            { status: 500 }
        );
    }
}
