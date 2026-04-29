/**
 * API endpoint for processing images via Kreuzberg OCR
 * 
 * This endpoint extracts text from images (screenshots, uploaded images)
 * using the Kreuzberg OCR backend and stores the result in the node's data.
 * 
 * The extracted text is then available for context retrieval when the
 * node is connected to a chat node.
 * 
 * NO EMBEDDINGS NEEDED - The text is stored directly and retrieved as-is
 * during the context retrieval phase for small content like screenshots.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { kreuzbergClient } from '@/lib/services/kreuzberg-client';

interface ProcessImageRequest {
    nodeId: string;
    imageUrl: string;
    nodeType?: 'screenshot' | 'upload';
}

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
        const body: ProcessImageRequest = await req.json();
        const { nodeId, imageUrl, nodeType = 'upload' } = body;

        if (!nodeId || !imageUrl) {
            return NextResponse.json(
                { error: 'Missing required fields: nodeId, imageUrl' },
                { status: 400 }
            );
        }

        // Use service role client for all operations (bypass RLS)
        const serviceSupabase = createServiceRoleClient();

        // Try to find the node, with retry logic for race conditions
        // The node might not be synced to DB yet when OCR is triggered
        let node = null;
        let retries = 3;
        
        while (retries > 0 && !node) {
            const { data: foundNode, error: nodeError } = await serviceSupabase
                .from('canvas_nodes')
                .select('id, node_type, node_data, canvas_id, user_id')
                .eq('id', nodeId)
                .single();

            if (foundNode) {
                // Verify ownership
                if (foundNode.user_id !== user.id) {
                    return NextResponse.json(
                        { error: 'Node not found or access denied' },
                        { status: 404 }
                    );
                }
                node = foundNode;
            } else if (nodeError && nodeError.code === 'PGRST116') {
                // Node not found yet - wait and retry (race condition with canvas sync)
                retries--;
                if (retries > 0) {
                    console.log(`⏳ [OCR] Node ${nodeId} not in DB yet, waiting... (${retries} retries left)`);
                    await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
                }
            } else {
                console.error('Error finding node:', nodeError);
                return NextResponse.json(
                    { error: 'Failed to find node' },
                    { status: 500 }
                );
            }
        }

        if (!node) {
            console.error(`❌ [OCR] Node ${nodeId} not found after retries`);
            return NextResponse.json(
                { error: 'Node not found - canvas may not have synced yet' },
                { status: 404 }
            );
        }

        console.log(`🖼️ [OCR] Processing ${nodeType} node ${nodeId}...`);
        console.log(`   URL: ${imageUrl.substring(0, 80)}...`);

        // Check if Kreuzberg is available
        const isAvailable = await kreuzbergClient.isAvailable();
        if (!isAvailable) {
            console.error('❌ Kreuzberg service unavailable');
            return NextResponse.json(
                { error: 'OCR service unavailable. Please try again later.' },
                { status: 503 }
            );
        }

        // Extract text using Kreuzberg OCR
        const startTime = Date.now();
        const ocrResult = await kreuzbergClient.extractWithOcr({
            fileUrl: imageUrl,
            enableChunking: false,
            ocrBackend: 'tesseract', // Use tesseract for best general OCR
            ocrLanguage: 'eng',
        });

        const processingTime = Date.now() - startTime;

        if (!ocrResult.success) {
            console.error(`❌ [OCR] Extraction failed:`, ocrResult.error);
            return NextResponse.json(
                { error: `OCR extraction failed: ${ocrResult.error}` },
                { status: 500 }
            );
        }

        const extractedText = ocrResult.content || '';
        console.log(`✅ [OCR] Extracted ${extractedText.length} chars in ${processingTime}ms`);

        // Update node data with OCR result (serviceSupabase already created above)
        const updatedNodeData = {
            ...(node.node_data || {}),
            ocrText: extractedText,
            ocrExtractedAt: new Date().toISOString(),
            ocrProcessingTime: processingTime,
            ocrMetadata: {
                hasContent: extractedText.length > 0,
                charCount: extractedText.length,
                wordCount: extractedText.split(/\s+/).filter(Boolean).length,
            },
        };

        const { error: updateError } = await serviceSupabase
            .from('canvas_nodes')
            .update({ 
                node_data: updatedNodeData,
                updated_at: new Date().toISOString(),
            })
            .eq('id', nodeId);

        if (updateError) {
            console.error('❌ Failed to update node data:', updateError);
            return NextResponse.json(
                { error: 'Failed to save OCR result' },
                { status: 500 }
            );
        }

        console.log(`✅ [OCR] Node ${nodeId} updated with OCR text`);

        return NextResponse.json({
            success: true,
            nodeId,
            extractedText: extractedText.substring(0, 500) + (extractedText.length > 500 ? '...' : ''),
            metadata: {
                charCount: extractedText.length,
                wordCount: extractedText.split(/\s+/).filter(Boolean).length,
                processingTime,
            },
        });

    } catch (error) {
        console.error('❌ OCR processing failed:', error);
        return NextResponse.json(
            { error: 'Failed to process image' },
            { status: 500 }
        );
    }
}
