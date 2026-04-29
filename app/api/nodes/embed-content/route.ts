/**
 * API endpoint for generating embeddings for non-file nodes
 * 
 * This enables text, note, prompt, and screenshot nodes to participate
 * in vector similarity search (hybrid search) just like file nodes.
 * 
 * Supports:
 * - text nodes: Plain text content
 * - note nodes: HTML/Slate content (stripped to text)
 * - prompt nodes: Prompt/response text
 * - screenshot nodes: OCR extracted text
 * - canvas nodes: Aggregated content from linked canvas
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import OpenAI from 'openai';
import { createHash } from 'crypto';
import { kreuzbergClient } from '@/lib/services/kreuzberg-client';

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

// Supported node types for embedding generation
const EMBEDDABLE_NODE_TYPES = ['text', 'note', 'prompt', 'screenshot', 'canvas', 'canvas-link'];

interface EmbedContentRequest {
    nodeId: string;
    content?: string; // Optional: if provided, use this content directly
    force?: boolean;  // Force re-generation even if embedding exists
}

/**
 * Strip HTML tags and extract plain text
 */
function stripHtml(html: string): string {
    // Remove HTML tags
    let text = html.replace(/<[^>]*>/g, ' ');
    // Decode HTML entities
    text = text.replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
    // Normalize whitespace
    text = text.replace(/\s+/g, ' ').trim();
    return text;
}

/**
 * Generate content hash for deduplication
 */
function generateContentHash(content: string): string {
    return createHash('sha256').update(content).digest('hex').substring(0, 32);
}

/**
 * Extract content from node based on its type
 */
async function extractNodeContent(
    nodeType: string,
    nodeData: Record<string, unknown>
): Promise<string | null> {
    switch (nodeType) {
        case 'text':
            return typeof nodeData.text === 'string' ? nodeData.text : null;

        case 'note':
            // Note nodes store HTML content
            const noteContent = nodeData.noteContent || nodeData.content || nodeData.chatInputDraft;
            if (typeof noteContent === 'string') {
                return stripHtml(noteContent);
            }
            return null;

        case 'prompt':
            // Prompt nodes may have prompt text and response
            const parts: string[] = [];
            if (typeof nodeData.prompt === 'string') parts.push(`Prompt: ${nodeData.prompt}`);
            if (typeof nodeData.response === 'string') parts.push(`Response: ${nodeData.response}`);
            if (typeof nodeData.text === 'string') parts.push(nodeData.text);
            return parts.length > 0 ? parts.join('\n\n') : null;

        case 'screenshot':
            // First check if OCR text is already stored
            if (typeof nodeData.ocrText === 'string' && nodeData.ocrText.trim()) {
                return nodeData.ocrText;
            }
            // Try to extract via Kreuzberg OCR
            const imgUrl = nodeData.url || nodeData.fileUrl || nodeData.screenshotUrl || nodeData.previewUrl;
            if (typeof imgUrl === 'string' && imgUrl) {
                try {
                    const ocrResult = await kreuzbergClient.extractWithOcr({
                        fileUrl: imgUrl,
                        enableChunking: false
                    });
                    if (ocrResult.success && ocrResult.content) {
                        return ocrResult.content;
                    }
                } catch (err) {
                    console.error(`OCR extraction failed for screenshot:`, err);
                }
            }
            return null;

        case 'canvas':
        case 'canvas-link':
            // Canvas nodes - extract from linked canvas content
            const details = nodeData.details as Record<string, unknown> | undefined;
            const linkedCanvasId = nodeData.canvasLink || nodeData.linkedCanvasId || details?.id;
            if (typeof linkedCanvasId === 'string') {
                // Content will be fetched separately by the caller
                return nodeData.contextContent as string || null;
            }
            return null;

        default:
            return null;
    }
}

/**
 * Generate embedding using OpenAI
 */
async function generateEmbedding(content: string): Promise<number[]> {
    const response = await openai.embeddings.create({
        model: 'text-embedding-3-small',
        input: content.substring(0, 8000), // Truncate to avoid token limits
    });
    return response.data[0].embedding;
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
        const body: EmbedContentRequest = await req.json();
        const { nodeId, content: providedContent, force = false } = body;

        if (!nodeId) {
            return NextResponse.json(
                { error: 'Missing required field: nodeId' },
                { status: 400 }
            );
        }

        // Fetch the node
        const { data: node, error: nodeError } = await supabase
            .from('canvas_nodes')
            .select('id, node_type, node_data, canvas_id, user_id')
            .eq('id', nodeId)
            .eq('user_id', user.id)
            .single();

        if (nodeError || !node) {
            return NextResponse.json(
                { error: 'Node not found or access denied' },
                { status: 404 }
            );
        }

        // Validate node type
        if (!EMBEDDABLE_NODE_TYPES.includes(node.node_type)) {
            return NextResponse.json(
                { error: `Node type '${node.node_type}' does not support embedding generation` },
                { status: 400 }
            );
        }

        // Extract content
        let content: string | undefined = providedContent;
        if (!content) {
            const extracted = await extractNodeContent(node.node_type, node.node_data || {});
            content = extracted ?? undefined;
        }

        if (!content || content.trim().length < 10) {
            return NextResponse.json(
                { error: 'Node has insufficient content for embedding' },
                { status: 400 }
            );
        }

        const contentHash = generateContentHash(content);

        // Use service role client for database operations
        const serviceSupabase = createServiceRoleClient();

        // Check if embedding already exists with same content hash
        if (!force) {
            const { data: existing } = await serviceSupabase
                .from('document_embeddings')
                .select('id, content_hash')
                .eq('node_id', nodeId)
                .eq('content_hash', contentHash)
                .maybeSingle();

            if (existing) {
                console.log(`✅ Embedding already exists for node ${nodeId} with same content hash`);
                return NextResponse.json({
                    success: true,
                    message: 'Embedding already exists',
                    nodeId,
                    skipped: true
                });
            }
        }

        // Clean up old embeddings for this node (non-file nodes typically have one chunk)
        await serviceSupabase
            .from('document_embeddings')
            .delete()
            .eq('node_id', nodeId);

        // Generate embedding
        console.log(`🧠 Generating embedding for ${node.node_type} node ${nodeId} (${content.length} chars)...`);
        const embedding = await generateEmbedding(content);

        // Store embedding
        const { error: insertError } = await serviceSupabase
            .from('document_embeddings')
            .insert({
                node_id: nodeId,
                canvas_id: node.canvas_id,
                user_id: user.id,
                content,
                content_hash: contentHash,
                embedding: `[${embedding.join(',')}]`,
                metadata: {
                    node_type: node.node_type,
                    generated_at: new Date().toISOString(),
                    char_count: content.length,
                },
                chunk_index: 0,
                total_chunks: 1,
                processing_status: 'completed',
            });

        if (insertError) {
            console.error('Failed to store embedding:', insertError);
            return NextResponse.json(
                { error: 'Failed to store embedding' },
                { status: 500 }
            );
        }

        console.log(`✅ Embedding stored for ${node.node_type} node ${nodeId}`);

        return NextResponse.json({
            success: true,
            message: 'Embedding generated successfully',
            nodeId,
            nodeType: node.node_type,
            contentLength: content.length,
        });

    } catch (error) {
        console.error('❌ Embedding generation failed:', error);
        return NextResponse.json(
            { error: 'Failed to generate embedding' },
            { status: 500 }
        );
    }
}

/**
 * Batch embedding generation for multiple nodes
 */
export async function PUT(req: NextRequest) {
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
        const { nodeIds, force = false } = body;

        if (!Array.isArray(nodeIds) || nodeIds.length === 0) {
            return NextResponse.json(
                { error: 'Missing required field: nodeIds (array)' },
                { status: 400 }
            );
        }

        // Process each node
        const results: Array<{ nodeId: string; success: boolean; error?: string }> = [];

        for (const nodeId of nodeIds) {
            try {
                // Re-use the POST logic via internal fetch
                const response = await fetch(new URL('/api/nodes/embed-content', req.url), {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Cookie': req.headers.get('cookie') || '',
                    },
                    body: JSON.stringify({ nodeId, force }),
                });

                const result = await response.json();
                results.push({
                    nodeId,
                    success: result.success || false,
                    error: result.error,
                });
            } catch (err) {
                results.push({
                    nodeId,
                    success: false,
                    error: err instanceof Error ? err.message : 'Unknown error',
                });
            }
        }

        const successful = results.filter(r => r.success).length;
        const failed = results.filter(r => !r.success).length;

        return NextResponse.json({
            success: failed === 0,
            message: `Processed ${successful} nodes successfully, ${failed} failed`,
            results,
        });

    } catch (error) {
        console.error('❌ Batch embedding generation failed:', error);
        return NextResponse.json(
            { error: 'Failed to process batch embedding' },
            { status: 500 }
        );
    }
}
