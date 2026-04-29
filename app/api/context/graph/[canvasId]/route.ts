import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
// import { getGraphCommunityService } from '@/lib/services/graph-community-service';

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ canvasId: string }> }
) {
    try {
        const supabase = await createClient();
        const { canvasId } = await params;

        // Check authentication
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        // Verify canvas access
        const { data: canvas, error: canvasError } = await supabase
            .from('canvases')
            .select('id')
            .eq('id', canvasId)
            .eq('user_id', user.id)
            .single();

        if (canvasError || !canvas) {
            return NextResponse.json(
                { error: 'Canvas not found or access denied' },
                { status: 404 }
            );
        }

        // Get graph structure
        // const communityService = getGraphCommunityService();
        // const structure = await communityService.getGraphStructure(canvasId);

        // return NextResponse.json(structure);

    } catch (error) {
        console.error('❌ Failed to fetch graph structure:', error);
        // Don't expose sensitive error details to clients
        return NextResponse.json(
            { error: 'Failed to fetch graph structure' },
            { status: 500 }
        );
    }
}
