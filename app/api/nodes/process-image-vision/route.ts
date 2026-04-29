/**
 * API endpoint for processing images via GPT-5 Nano Vision
 * 
 * This endpoint extracts text and context from images (screenshots, uploaded images)
 * using GPT-5 Nano's multimodal capabilities for rich metadata extraction.
 * 
 * Much simpler and more accurate than OCR-only approaches.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { langfuseService } from '@/lib/services/langfuse-service';
import OpenAI from 'openai';

interface ProcessImageRequest {
    nodeId: string;
    imageUrl: string;
    nodeType?: 'screenshot' | 'upload';
}

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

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
        let node = null;
        let retries = 3;

        while (retries > 0 && !node) {
            const { data: foundNode, error: nodeError } = await serviceSupabase
                .from('canvas_nodes')
                .select('id, node_type, node_data, canvas_id, user_id')
                .eq('id', nodeId)
                .single();

            if (foundNode) {
                if (foundNode.user_id !== user.id) {
                    return NextResponse.json(
                        { error: 'Node not found or access denied' },
                        { status: 404 }
                    );
                }
                node = foundNode;
            } else if (nodeError && nodeError.code === 'PGRST116') {
                retries--;
                if (retries > 0) {
                    console.log(`⏳ [Vision] Node ${nodeId} not in DB yet, waiting... (${retries} retries left)`);
                    await new Promise(resolve => setTimeout(resolve, 2000));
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
            console.error(`❌ [Vision] Node ${nodeId} not found after retries`);
            return NextResponse.json(
                { error: 'Node not found - canvas may not have synced yet' },
                { status: 404 }
            );
        }

        console.log(`🖼️ [Vision] Processing ${nodeType} node ${nodeId}...`);
        console.log(`   URL: ${imageUrl.substring(0, 80)}...`);

        // Process image with GPT-5 Nano Vision
        const startTime = Date.now();

        // Initialize Langfuse Trace
        const trace = langfuseService.createTrace({
            name: "process-image-vision",
            userId: user.id,
            metadata: {
                canvasId: node.canvas_id,
                nodeId: nodeId,
                nodeType: nodeType
            },
            input: {
                imageUrl: imageUrl,
                prompt: "Analyze this image and provide text, description, topics, and type."
            }
        });

        // Create Generation Span
        const generation = trace.generation({
            name: "gpt-5-nano-vision",
            model: "gpt-5-nano",
            modelParameters: {
                max_completion_tokens: 2000
            },
            input: [
                {
                    role: "user",
                    content: [
                        { type: "text", text: "Analyze this image..." },
                        { type: "image_url", image_url: { url: imageUrl, detail: "high" } }
                    ]
                }
            ]
        });

        const visionResponse = await openai.chat.completions.create({
            model: "gpt-5-nano",
            messages: [
                {
                    role: "user",
                    content: [
                        {
                            type: "text",
                            text: `Analyze this image and provide:
1. **Extracted Text**: All readable text in the image, preserving structure
2. **Description**: Brief description of what the image shows
3. **Key Topics**: Main topics or subjects (comma-separated)
4. **Type**: What kind of image this is (screenshot, document, photo, chart, diagram, etc.)

Format your response as:
TEXT: [extracted text here]
DESCRIPTION: [description here]
TOPICS: [topic1, topic2, topic3]
TYPE: [image type]`
                        },
                        {
                            type: "image_url",
                            image_url: {
                                url: imageUrl,
                                detail: "high"
                            }
                        }
                    ]
                }
            ],
            max_completion_tokens: 2000,
        });

        // End Generation Span with Usage
        generation.end({
            output: visionResponse.choices[0]?.message?.content || "",
            usage: {
                promptTokens: visionResponse.usage?.prompt_tokens,
                completionTokens: visionResponse.usage?.completion_tokens,
                totalTokens: visionResponse.usage?.total_tokens
            },
            level: visionResponse.choices[0]?.message?.content ? "DEFAULT" : "WARNING",
            statusMessage: visionResponse.choices[0]?.message?.content ? "Success" : "Empty response"
        });

        // Update Trace
        trace.update({
            output: visionResponse.choices[0]?.message?.content
        });

        const processingTime = Date.now() - startTime;
        const rawResponse = visionResponse.choices[0]?.message?.content || '';

        // Parse the response
        const textMatch = rawResponse.match(/TEXT:\s*([\s\S]*?)(?=DESCRIPTION:|$)/i);
        const descMatch = rawResponse.match(/DESCRIPTION:\s*([\s\S]*?)(?=TOPICS:|$)/i);
        const topicsMatch = rawResponse.match(/TOPICS:\s*([\s\S]*?)(?=TYPE:|$)/i);
        const typeMatch = rawResponse.match(/TYPE:\s*([\s\S]*?)$/i);

        const extractedText = textMatch?.[1]?.trim() || '';

        if (!extractedText && !rawResponse.includes('TEXT:')) {
            console.error('❌ [Vision Debug] GPT response missing TEXT section. Raw response:', rawResponse);
        } else if (!extractedText) {
            console.warn('⚠️ [Vision Debug] Logic found TEXT tag but extracted 0 chars. Match:', textMatch);
        }
        const description = descMatch?.[1]?.trim() || '';
        const topics = topicsMatch?.[1]?.trim().split(',').map(t => t.trim()).filter(Boolean) || [];
        const imageType = typeMatch?.[1]?.trim() || 'unknown';

        // Combine for full context
        const fullContext = [
            extractedText,
            description ? `[Image Description: ${description}]` : '',
            topics.length ? `[Topics: ${topics.join(', ')}]` : ''
        ].filter(Boolean).join('\n\n');

        console.log(`✅ [Vision] Extracted ${fullContext.length} chars in ${processingTime}ms`);

        // Update node data with vision result
        const updatedNodeData = {
            ...(node.node_data || {}),
            // Store extracted content for RAG retrieval
            visionText: fullContext,
            visionExtractedAt: new Date().toISOString(),
            visionProcessingTime: processingTime,
            visionMetadata: {
                hasContent: fullContext.length > 0,
                charCount: fullContext.length,
                wordCount: fullContext.split(/\s+/).filter(Boolean).length,
                extractedText: extractedText.substring(0, 500),
                description,
                topics,
                imageType,
            },
            // Also store as ocrText for backward compatibility with context-aggregator
            ocrText: fullContext,
            ocrExtractedAt: new Date().toISOString(),
            ocrMetadata: {
                hasContent: fullContext.length > 0,
                charCount: fullContext.length,
                wordCount: fullContext.split(/\s+/).filter(Boolean).length,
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
                { error: 'Failed to save vision result' },
                { status: 500 }
            );
        }

        console.log(`✅ [Vision] Node ${nodeId} updated with vision analysis`);

        return NextResponse.json({
            success: true,
            nodeId,
            extractedText: fullContext.substring(0, 500) + (fullContext.length > 500 ? '...' : ''),
            metadata: {
                charCount: fullContext.length,
                wordCount: fullContext.split(/\s+/).filter(Boolean).length,
                processingTime,
                description,
                topics,
                imageType,
            },
        });

    } catch (error) {
        console.error('❌ Vision processing failed:', error);
        return NextResponse.json(
            { error: 'Failed to process image' },
            { status: 500 }
        );
    }
}
