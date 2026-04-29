/**
 * Document Processing Service using Kreuzberg + LightRAG
 *
 * This service handles:
 * - Document extraction with Kreuzberg (PDF, DOCX, images with OCR)
 * - Knowledge graph indexing with LightRAG
 * - Backward compatible chunk storage for client-side RAG
 *
 * @module document-processor-lightrag
 *
 * ARCHITECTURE:
 * 1. Upload → Kreuzberg (extraction) → LightRAG (indexing)
 * 2. LightRAG handles: chunking, entity extraction, graph building, embeddings
 * 3. Client-side RAG still works via in-memory-rag during processing
 *
 * NEW CAPABILITIES:
 * - Knowledge graph-based retrieval (entities + relations)
 * - Multi-mode queries (local, global, hybrid, mix)
 * - Built-in reranking
 */

import { createServiceRoleClient } from '@/lib/supabase/server';
import { DocumentProcessResponse } from '@/lib/types/document-processing';
import { createHash } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { kreuzbergClient, type ExtractResponse, type ChunkData } from './kreuzberg-client';
import { lightragClient, type InsertResponse } from './lightrag-client';
import { usageAnalytics } from './usage-analytics';
import { trace, context, SpanStatusCode } from "@opentelemetry/api";

// import pdfParse from 'pdf-parse';

// =====================================================
// TYPES
// =====================================================

interface ProcessingContext {
    nodeId: string;
    userId: string;
    canvasId: string;
    fileName: string;
    fileType: string;
    fileUrl: string;
}

// ProcessingResult interface available if needed:
// { extraction: ExtractResponse; indexing: InsertResponse; chunksForClientRag: number; }

// =====================================================
// DOCUMENT PROCESSOR CLASS
// =====================================================

export class DocumentProcessorLightRAG {
    private supabase: SupabaseClient | null = null;

    constructor() {
        // Constructor is lightweight - no heavy initialization
    }

    async initialize() {
        try {
            this.supabase = createServiceRoleClient();
            console.log('DocumentProcessorLightRAG initialized');
        } catch (error) {
            console.error('Failed to initialize document processor:', error);
            throw error;
        }
    }

    private getSupabaseClient(): SupabaseClient {
        if (!this.supabase) {
            throw new Error('Document processor not initialized');
        }
        return this.supabase;
    }

    /**
     * Process a document: extract with Kreuzberg, index with LightRAG
     *
     * @param nodeId - Canvas node ID
     * @param fileUrl - URL to download file from
     * @param fileName - Original file name
     * @param fileType - MIME type
     * @param userId - User ID
     * @param canvasId - Canvas ID
     */
    async processDocument(
        nodeId: string,
        fileUrl: string,
        fileName: string,
        fileType: string,
        userId: string,
        canvasId: string,
        // isLowCostMode parameter available for future use
        _isLowCostMode = false
    ): Promise<DocumentProcessResponse> {
        const tracer = trace.getTracer('flowsurf');
        const rootSpan = tracer.startSpan('DocumentProcessor.process', {
            attributes: {
                'openinference.span.kind': 'CHAIN',
                'input.value': fileName,
                'user.id': userId,
                'node.id': nodeId,
            },
        });

        const activeCtx = trace.setSpan(context.active(), rootSpan);
        const startTime = Date.now();
        const processingContext: ProcessingContext = {
            nodeId,
            userId,
            canvasId,
            fileName,
            fileType,
            fileUrl,
        };

        try {
            console.log(`\n🚀 [Processor] Starting LightRAG processing for ${fileName}`);
            console.log(`   Node: ${nodeId}`);

            // Step 0: Update status to processing
            await this.updateProcessingStatus(nodeId, 'processing', 'Extracting document content...');

            // Step 1: Clean up old data for this node
            await this.cleanupOldData(nodeId);

            // Step 2: Extract with Kreuzberg
            console.log('📄 Step 1: Extracting with Kreuzberg...');
            await this.updateProcessingStatus(nodeId, 'processing', 'Extracting text and tables...');

            const extraction = await context.with(activeCtx, () => this.extractDocument(processingContext));

            if (!extraction.success) {
                const errorMsg = `Extraction failed: ${extraction.error}`;
                rootSpan.recordException(new Error(errorMsg));
                rootSpan.setStatus({ code: SpanStatusCode.ERROR, message: errorMsg });
                throw new Error(errorMsg);
            }

            console.log(`✅ [Processor] Extraction complete: ${extraction.content.length} chars`);
            console.log(`   - Chunks from Kreuzberg: ${extraction.chunks?.length || 0}`);
            console.log(`   - Tables: ${extraction.metadata.tables_found}`);
            console.log(`   - OCR used: ${extraction.metadata.ocr_used}`);
            console.log(`   - Processing Time: ${extraction.metadata.processing_time_ms}ms`);

            if (extraction.chunks && extraction.chunks.length > 0) {
                console.log(`\n--- 🧩 KREUZBERG CHUNK REPORT (Node: ${nodeId}) ---`);
                extraction.chunks.slice(0, 5).forEach((chunk, idx) => {
                    console.log(`   Chunk #${idx} [Char ${chunk.char_start}:${chunk.char_end}] ${chunk.token_count ? `(${chunk.token_count} tokens)` : ''}`);
                    console.log(`   Content: ${chunk.content.substring(0, 150).replace(/\n/g, ' ')}...`);
                });
                if (extraction.chunks.length > 5) {
                    console.log(`   ... and ${extraction.chunks.length - 5} more chunks`);
                }
                console.log(`--- 🏁 END CHUNK REPORT ---\n`);
            }

            // Step 3 & 4: Index with LightRAG and Store chunks for client RAG in PARALLEL
            console.log('🧠 Step 2 & 3: Indexing with LightRAG and Storing chunks for client RAG...');
            await this.updateProcessingStatus(nodeId, 'processing', 'Building Knowledge Graph and storing chunks...');

            const [indexing, chunksStored] = await Promise.all([
                context.with(activeCtx, () => this.indexDocument(processingContext, extraction)),
                context.with(activeCtx, () => this.storeChunksForClientRAG(processingContext, extraction))
            ]);

            if (!indexing.success) {
                console.warn(`⚠️ LightRAG indexing failed: ${indexing.error}`);
                console.warn('   Will continue with client-side RAG only');
                rootSpan.addEvent('indexing_failed', { error: indexing.error });
            } else {
                console.log(`✅ LightRAG indexing complete: ${indexing.entities_extracted} entities, ${indexing.relations_extracted} relations`);
            }

            console.log(`✅ Stored ${chunksStored} chunks for client-side RAG`);

            // Step 5: Complete
            const processingTime = (Date.now() - startTime) / 1000;

            await this.updateProcessingStatus(
                nodeId,
                'completed',
                `Document processed: ${extraction.content.length} chars, ${indexing.entities_extracted || 0} entities`
            );

            // Track usage
            await this.trackUsage(processingContext, extraction, indexing, processingTime);

            console.log(`🎉 Document processing complete!`);
            console.log(`   - File: ${fileName}`);
            console.log(`   - Characters: ${extraction.content.length}`);
            console.log(`   - Chunks: ${chunksStored}`);
            console.log(`   - Time: ${processingTime}s`);

            rootSpan.setAttribute('output.value', `Processed ${fileName}: ${chunksStored} chunks, ${indexing.entities_extracted || 0} entities`);
            rootSpan.setStatus({ code: SpanStatusCode.OK });

            return {
                success: true,
                node_id: nodeId,
                chunks_created: chunksStored,
                pages_processed: extraction.metadata.page_count || 1,
                processing_time: processingTime,
                message: 'Document processed with LightRAG',
            };
        } catch (error) {
            console.error('❌ Document processing failed:', error);
            rootSpan.recordException(error as Error);
            rootSpan.setStatus({ code: SpanStatusCode.ERROR, message: error instanceof Error ? error.message : 'Unknown error' });

            await this.updateProcessingStatus(
                nodeId,
                'failed',
                error instanceof Error ? error.message : 'Unknown error'
            );
            throw error;
        } finally {
            rootSpan.end();
        }
    }

    /**
     * Extract document content using Kreuzberg
     */
    private async extractDocument(context: ProcessingContext): Promise<ExtractResponse> {
        const isImage = this.isImageFile(context.fileType);
        const isScanned = context.fileName.toLowerCase().includes('scan');

        // Check service availability
        const isAvailable = await kreuzbergClient.isAvailable();

        if (!isAvailable) {
            const errorMsg = '❌ Kreuzberg service unavailable. Core document pipeline required.';
            console.error(errorMsg);
            throw new Error(errorMsg);
        }

        // Configure extraction
        // Read chunking strategy from env (default to 'page' for per-page chunking)
        const chunkingStrategy = (process.env.CHUNKING_STRATEGY || 'page') as 'fixed' | 'page' | '10_pages';

        // Read OCR toggle from env
        const envEnableOcr = process.env.ENABLE_OCR === 'true' || process.env.NEXT_PUBLIC_ENABLE_OCR === 'true';
        const enableOcr = isImage || isScanned || envEnableOcr;

        console.log(`   📊 Chunking strategy: ${chunkingStrategy}`);
        console.log(`   📸 OCR enabled: ${enableOcr} (${envEnableOcr ? 'env override' : 'file check'})`);

        return await kreuzbergClient.extractDocument({
            fileUrl: context.fileUrl,
            fileName: context.fileName,
            enableOcr,
            ocrBackend: 'tesseract',
            ocrLanguage: 'eng',
            enableChunking: true,
            chunkSize: 512,
            chunkOverlap: 50,
            chunkingStrategy,
        });
    }

    /**
     * Fallback extraction (Disabled)
     */
    private async fallbackExtraction(_context: ProcessingContext): Promise<ExtractResponse> {
        throw new Error("Local fallback extraction is disabled. Kreuzberg service (Docker) is required.");
    }

    /**
     * Index document with LightRAG
     */
    private async indexDocument(
        context: ProcessingContext,
        extraction: ExtractResponse
    ): Promise<InsertResponse> {
        // Check service availability
        const isAvailable = await lightragClient.isAvailable();

        if (!isAvailable) {
            console.warn('⚠️ LightRAG service unavailable');
            return {
                success: false,
                document_id: context.nodeId,
                entities_extracted: 0,
                relations_extracted: 0,
                chunks_created: 0,
                processing_time_ms: 0,
                error: 'LightRAG service unavailable',
            };
        }

        // Prepare content for indexing
        let content = extraction.content;

        // Append table content if available
        if (extraction.tables.length > 0) {
            content += '\n\n## Tables\n\n';
            for (const table of extraction.tables) {
                content += `### Table ${table.table_index + 1}\n${table.markdown}\n\n`;
            }
        }

        // Add metadata context header (for full text alignment)
        content = `# ${context.fileName}\n\n${content}`;

        const metadata = {
            userId: context.userId,
            canvasId: context.canvasId,
            fileName: context.fileName,
            fileType: context.fileType,
            pageCount: extraction.metadata.page_count,
            tablesFound: extraction.metadata.tables_found,
        };

        let result: InsertResponse;

        // PRIORITIZE CUSTOM CHUNKS if available (Migration Goal)
        if (extraction.chunks && extraction.chunks.length > 0) {
            console.log(`🧠 [Processor] Sending ${extraction.chunks.length} custom chunks to LightRAG (Precise Mode)...`);

            // Map Kreuzberg chunks to LightRAG chunks
            // We pass the raw chunks, LightRAG will merge metadata
            result = await lightragClient.insertCustom({
                content,
                chunks: extraction.chunks,
                documentId: context.nodeId,
                metadata,
            });

        } else {
            console.log(`🧠 [Processor] Sending ${content.length} chars to LightRAG (Standard Mode)...`);
            // Fallback to standard insertion (LightRAG handles chunking)
            result = await lightragClient.insert({
                content,
                documentId: context.nodeId,
                metadata,
            });
        }

        if (result.success) {
            console.log(`✅ [Processor] LightRAG indexing successful: ${result.entities_extracted} entities, ${result.relations_extracted} relations, ${result.chunks_created || extraction.chunks.length} chunks`);
        } else {
            console.error(`❌ [Processor] LightRAG indexing failed:`, result.error);
        }

        return result;
    }

    /**
     * Store chunks for client-side RAG (backward compatibility)
     *
     * This ensures in-memory-rag and instant-rag continue to work
     * while LightRAG handles the server-side RAG.
     */
    private async storeChunksForClientRAG(
        context: ProcessingContext,
        extraction: ExtractResponse
    ): Promise<number> {
        const supabase = this.getSupabaseClient();

        // Use chunks from Kreuzberg if available, otherwise create simple chunks
        const chunks =
            extraction.chunks.length > 0
                ? extraction.chunks
                : this.createSimpleChunks(extraction.content, 512, 50);

        const upsertData = chunks.map((chunk, i) => {
            const content = typeof chunk === 'string' ? chunk : chunk.content;
            const pageNumber = (typeof chunk === 'object' && 'page_numbers' in chunk)
                ? (chunk as ChunkData).page_numbers?.[0] ?? null
                : null;

            return {
                node_id: context.nodeId,
                user_id: context.userId,
                canvas_id: context.canvasId,
                chunk_index: i,
                content,
                content_hash: this.generateContentHash(content),
                metadata: {
                    file_name: context.fileName,
                    file_type: context.fileType,
                    page_number: pageNumber,
                },
                page_number: pageNumber,
                processing_status: 'completed',
                extraction_source: 'pdf_text',
                modality: 'text',
                processing_strategy: 'fast',
                // FIX: provide an empty/zero embedding if the column has a not-null constraint
                // This allows the upsert to succeed while the database or a background task
                // can later compute the actual embedding if needed.
                embedding: `[${new Array(1536).fill(0).join(',')}]`,
            };
        });

        const { error } = await supabase.from('document_embeddings').upsert(upsertData, {
            onConflict: 'node_id,chunk_index',
        });

        if (error) {
            console.warn(`❌ Failed to batch upsert chunks:`, error.message);
            return 0;
        }

        return chunks.length;
    }

    /**
     * Create simple fixed-size chunks
     */
    private createSimpleChunks(
        text: string,
        chunkSize: number,
        overlap: number
    ): Array<{ content: string; index: number }> {
        const chunks: Array<{ content: string; index: number }> = [];
        let start = 0;
        let index = 0;

        while (start < text.length) {
            const end = Math.min(start + chunkSize, text.length);
            const content = text.slice(start, end).trim();

            if (content.length > 20) {
                chunks.push({ content, index });
                index++;
            }

            start = end - overlap;
            if (start >= text.length - 20) break; // Avoid tiny final chunks
        }

        return chunks;
    }

    /**
     * Clean up old data for a node (before re-processing)
     */
    private async cleanupOldData(nodeId: string): Promise<void> {
        const supabase = this.getSupabaseClient();

        console.log(`🧹 Cleaning up old data for node ${nodeId}...`);

        // Clean document_embeddings for this node
        const { error: embeddingsError } = await supabase
            .from('document_embeddings')
            .delete()
            .eq('node_id', nodeId);

        if (embeddingsError) {
            console.warn('Failed to clean document_embeddings:', embeddingsError.message);
        }

        // Delete from LightRAG if possible
        try {
            await lightragClient.deleteDocument(nodeId);
        } catch (_err) {
            // Ignore errors - document may not exist in LightRAG
        }
    }

    /**
     * Update processing status in the canvas_nodes table
     */
    private async updateProcessingStatus(
        nodeId: string,
        status: string,
        message?: string
    ): Promise<void> {
        try {
            const supabase = this.getSupabaseClient();

            // Fetch current node_data
            // Use maybeSingle() because the relational sync might be lagging behind the processing trigger
            const { data: node, error: fetchError } = await supabase
                .from('canvas_nodes')
                .select('node_data')
                .eq('id', nodeId)
                .maybeSingle();

            if (fetchError) {
                console.warn(`⚠️ [Processor] Failed to fetch node_data for ${nodeId}:`, fetchError.message);
                // Continue anyway - we can't update status but we shouldn't crash the pipeline
            }

            if (!node) {
                console.log(`ℹ️ [Processor] Node ${nodeId} not found in canvas_nodes yet (sync delay). Status update skipped.`);
                return;
            }

            // Merge status into node_data
            const nodeData = {
                ...(node?.node_data || {}),
                processingStatus: status,
                processingMessage: message || `Status: ${status}`,
                lastUpdated: new Date().toISOString(),
            };

            // Update node
            const { error: updateError } = await supabase
                .from('canvas_nodes')
                .update({ node_data: nodeData })
                .eq('id', nodeId);

            if (updateError) {
                console.warn('Failed to update node status:', updateError.message);
            }
        } catch (error) {
            console.warn('Error updating processing status:', error);
        }
    }

    /**
     * Track usage analytics
     */
    private async trackUsage(
        context: ProcessingContext,
        extraction: ExtractResponse,
        indexing: InsertResponse,
        processingTime: number
    ): Promise<void> {
        try {
            // Use embedding usage tracking for document processing
            // Estimate tokens based on character count (~4 chars per token)
            const estimatedTokens = Math.ceil(extraction.content.length / 4);
            await usageAnalytics.recordEmbeddingUsage({
                userId: context.userId,
                canvasId: context.canvasId,
                nodeId: context.nodeId,
                model: 'kreuzberg+lightrag',
                tokensUsed: estimatedTokens,
                batchSize: indexing.chunks_created || 1,
                metadata: {
                    fileName: context.fileName,
                    fileType: context.fileType,
                    charactersProcessed: extraction.content.length,
                    chunksCreated: indexing.chunks_created || 0,
                    entitiesExtracted: indexing.entities_extracted || 0,
                    processingTimeSeconds: processingTime,
                    processor: 'kreuzberg+lightrag',
                },
            });
        } catch (error) {
            console.warn('Failed to track usage:', error);
        }
    }

    /**
     * Check if file type is an image
     */
    private isImageFile(fileType: string): boolean {
        return fileType.startsWith('image/');
    }

    /**
     * Generate content hash for deduplication
     */
    private generateContentHash(content: string): string {
        return createHash('md5').update(content).digest('hex');
    }
}

// =====================================================
// EXPORTS
// =====================================================

// Singleton instance
let processorInstance: DocumentProcessorLightRAG | null = null;

export function getDocumentProcessor(): DocumentProcessorLightRAG {
    if (!processorInstance) {
        processorInstance = new DocumentProcessorLightRAG();
    }
    return processorInstance;
}

// Note: DocumentProcessorLightRAG is already exported at class declaration
