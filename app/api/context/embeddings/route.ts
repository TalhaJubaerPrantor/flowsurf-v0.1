import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { triggerNodeEmbeddingGeneration } from '@/lib/inngest/client';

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
        const { nodeId, force = false } = body;

        if (!nodeId) {
            return NextResponse.json(
                { error: 'Missing required field: nodeId' },
                { status: 400 }
            );
        }

        // Verify node access
        const { data: node, error: nodeError } = await supabase
            .from('canvas_nodes')
            .select('id, canvas_id')
            .eq('id', nodeId)
            .eq('user_id', user.id) // Ensure user owns the node
            .single();

        if (nodeError || !node) {
            return NextResponse.json(
                { error: 'Node not found or access denied' },
                { status: 404 }
            );
        }

        // Trigger background job
        await triggerNodeEmbeddingGeneration(nodeId, user.id, node.canvas_id, force);

        return NextResponse.json({
            success: true,
            message: 'Embedding generation triggered',
            nodeId
        });

    } catch (error) {
        console.error('❌ Failed to trigger embedding generation:', error);
        // Don't expose sensitive error details to clients
        return NextResponse.json(
            { error: 'Failed to trigger embedding generation' },
            { status: 500 }
        );
    }
}
