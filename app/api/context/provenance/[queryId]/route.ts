import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/client';

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ queryId: string }> }
) {
    try {
        const supabase = createClient();
        const { queryId } = await params;

        // Check authentication
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        // Fetch query details
        const { data: query, error: queryError } = await supabase
            .from('context_queries')
            .select('*')
            .eq('id', queryId)
            .eq('user_id', user.id)
            .single();

        if (queryError || !query) {
            return NextResponse.json(
                { error: 'Query log not found or access denied' },
                { status: 404 }
            );
        }

        // Format response
        const response = {
            queryId: query.id,
            timestamp: query.created_at,
            query: query.query_text,
            intent: query.intent_category,
            confidence: query.intent_confidence,

            // Context details
            contextNodes: query.context_nodes,
            traversalMetadata: query.traversal_metadata,
            fusionWeights: query.fusion_weights,

            // Metrics
            totalTokens: query.total_tokens,
            retrievalTimeMs: query.retrieval_time_ms
        };

        return NextResponse.json(response);

    } catch (error) {
        console.error('❌ Failed to fetch provenance data:', error);
        // Don't expose sensitive error details to clients
        return NextResponse.json(
            { error: 'Failed to fetch provenance data' },
            { status: 500 }
        );
    }
}
