/**
 * TypeScript Document Processing Service using LlamaIndex.TS
 *
 * This service handles:
 * - Document parsing (PDF, DOC, etc.)
 * - Text chunking and preprocessing
 * - Embedding generation with OpenAI (or Modal Labs)
 * - Vector storage in Supabase pgvector
 */

import {
  Document,
  SentenceSplitter,
  BaseEmbedding,
  Settings
} from 'llamaindex'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { DocumentChunk, DocumentProcessResponse } from '@/lib/types/document-processing'
import OpenAI from 'openai'
import { createHash } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
// import { doclingClient } from './docling-client'
import { usageAnalytics } from './usage-analytics'
// import { generateBatchEmbeddingsWithModal } from './modal-client'
// import { SemanticChunker, type SemanticChunk } from './semantic-chunker'
import { captureAIEmbedding } from '@/lib/integrations/posthog-client'

// Trace ID generation available if needed:
// `trace-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`

interface EmbeddingUsageContext {
  userId: string;
  canvasId: string;
  nodeId: string;
}

// Custom OpenAI Embedding class for LlamaIndex
class OpenAIEmbedding extends BaseEmbedding {
  private openai: OpenAI;
  private model: string;
  private usageContext: EmbeddingUsageContext | null = null;

  // UPGRADED: Using text-embedding-3-large with reduced dimensions (2000)
  // WHY: ~5% better retrieval accuracy over text-embedding-3-small
  // NOTE: Using dimensions=2000 (HNSW max limit) instead of full 3072
  constructor(apiKey: string, model: string = 'text-embedding-3-large') {
    super();
    this.openai = new OpenAI({ apiKey });
    this.model = model;
  }

  setUsageContext(context: EmbeddingUsageContext | null) {
    this.usageContext = context;
  }

  async getTextEmbedding(text: string): Promise<number[]> {
    const response = await this.openai.embeddings.create({
      model: this.model,
      input: text,
      dimensions: 2000, // HNSW max limit
    });
    await this.trackUsage(response.usage?.total_tokens ?? 0, 1);
    return response.data[0].embedding;
  }

  async getTextEmbeddingBatch(texts: string[]): Promise<number[][]> {
    // Check if Modal embeddings are enabled
    const useModal = process.env.USE_MODAL_EMBEDDINGS === 'true'

    if (useModal) {
      try {
        console.log(`🚀 Using Modal Labs for batch embedding (${texts.length} texts)`)
        // const embeddings = await generateBatchEmbeddingsWithModal(texts)
        // console.log(`✅ Modal batch embeddings complete: ${embeddings.length} vectors (2000 dims)`)
        // Track usage (estimate tokens)
        const estimatedTokens = texts.reduce((sum, t) => sum + Math.ceil(t.length / 4), 0)
        await this.trackUsage(estimatedTokens, texts.length)
        // return embeddings
      } catch (modalError) {
        console.warn('⚠️ Modal embedding failed, falling back to direct OpenAI:', modalError)
        // Fall through to OpenAI
      }
    }

    // Direct OpenAI (default)
    const response = await this.openai.embeddings.create({
      model: this.model,
      input: texts,
      dimensions: 2000, // HNSW max limit
    });
    await this.trackUsage(response.usage?.total_tokens ?? 0, texts.length);
    return response.data.map((item) => item.embedding);
  }

  private async trackUsage(totalTokens: number, batchSize: number) {
    if (!this.usageContext || totalTokens <= 0) return;

    try {
      await usageAnalytics.recordEmbeddingUsage({
        userId: this.usageContext.userId,
        canvasId: this.usageContext.canvasId,
        nodeId: this.usageContext.nodeId,
        model: this.model,
        tokensUsed: totalTokens,
        batchSize,
      });

      // Also capture to PostHog for LLM Analytics
      const cost = (totalTokens * 0.13) / 1_000_000; // text-embedding-3-large pricing
      try {
        await captureAIEmbedding(
          {
            $ai_model: this.model,
            $ai_input_tokens: totalTokens,
            $ai_latency: 0, // Latency tracking would need to be done at call site
            $ai_total_cost_usd: cost,
            user_id: this.usageContext.userId,
            trace_id: `doc-${this.usageContext.canvasId}`,
            batch_size: batchSize,
          },
          this.usageContext.userId
        );
      } catch (posthogError) {
        console.warn('Failed to capture embedding to PostHog:', posthogError);
      }
    } catch (error) {
      console.warn('Failed to log embedding usage:', error);
    }
  }
}

export class DocumentProcessor {
  private supabase: SupabaseClient | null = null;
  private openai: OpenAI;
  private nodeParser: SentenceSplitter;
  private embedModel: OpenAIEmbedding;

  constructor() {
    // Initialize OpenAI client
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    // Initialize LlamaIndex embedding model
    this.embedModel = new OpenAIEmbedding(process.env.OPENAI_API_KEY!);

    // CHUNKING STRATEGY: Use SentenceSplitter for semantic-aware chunking
    // WHY: SentenceSplitter respects sentence and paragraph boundaries,
    // keeping semantically related content together
    //
    // PARAMETERS:
    // - chunkSize: 512 tokens balances context vs precision
    // - chunkOverlap: 128 tokens (25%) ensures continuity between chunks
    // - paragraphSeparator: Respects paragraph structure
    // - secondaryChunkingRegex: Regex STRING for sentence boundaries (not RegExp object!)
    //
    // PERFORMANCE: Semantic chunking improves retrieval quality by 15-30%
    // compared to naive character-based splitting
    //
    // NOTE: LlamaIndex expects regex as STRING, not RegExp object
    this.nodeParser = new SentenceSplitter({
      chunkSize: 512,
      chunkOverlap: 128, // Increased overlap for better context continuity
      paragraphSeparator: '\n\n',
      secondaryChunkingRegex: '[.!?]\\s+', // Split on sentence boundaries (string format)
    });

    // Set global settings
    Settings.embedModel = this.embedModel;
  }

  async initialize() {
    try {
      this.supabase = createServiceRoleClient();
      console.log('Document processor initialized successfully');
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
   * Process a document and generate embeddings with streaming support
   *
   * Steps:
   * 1. Download file from Supabase Storage
   * 2. Parse document content
   * 3. Chunk the content
   * 4. Generate embeddings and store progressively
   * 5. Allow immediate chat after first chunks are ready
   */
  async processDocument(
    nodeId: string,
    fileUrl: string,
    fileName: string,
    fileType: string,
    userId: string,
    canvasId: string,
    isLowCostMode: boolean = false
  ): Promise<DocumentProcessResponse> {
    const startTime = Date.now();

    try {
      console.log(`Starting streaming document processing for ${fileName}`);
      if (isLowCostMode) {
        console.log(
          'ℹ️ Low Cost Mode active: Keeping OpenAI embeddings for compatibility with vector store'
        );
      }

      // Step 0: Clean up old embeddings for this node (in case of re-upload)
      console.log(`🧹 Cleaning up old embeddings for node ${nodeId}...`);
      const supabaseClient = this.getSupabaseClient();
      const { data: oldEmbeddings, error: countError } = await supabaseClient
        .from('document_embeddings')
        .select('id', { count: 'exact', head: true })
        .eq('node_id', nodeId);

      if (!countError && oldEmbeddings) {
        const { error: deleteError } = await supabaseClient
          .from('document_embeddings')
          .delete()
          .eq('node_id', nodeId);

        if (deleteError) {
          console.error('⚠️ Failed to delete old embeddings:', deleteError);
        } else {
          console.log(`✅ Deleted old embeddings for node ${nodeId}`);
        }
      }

      // Step 1: Download file
      const fileContent = await this.downloadFile(fileUrl);

      // Step 2: Parse document
      console.log(`📄 Parsing document: ${fileName} (${fileType})`);
      const documents = await this.parseDocument(fileContent, fileName, fileType, fileUrl);

      // Log parsing results
      console.log(`✅ Parsing completed! Found ${documents.length} document(s)`);
      documents.forEach((doc, index) => {
        console.log(`📝 Document ${index + 1}:`);
        console.log(`   - Length: ${doc.text.length} characters`);
        console.log(`   - Metadata:`, doc.metadata);
        console.log(`   - Content preview (first 200 chars):`, doc.text.substring(0, 200) + '...');
        console.log(
          `   - Content preview (last 200 chars):`,
          '...' + doc.text.substring(Math.max(0, doc.text.length - 200))
        );
      });

      // Step 3: Chunk documents
      console.log(`🔪 Chunking ${documents.length} document(s) into smaller pieces...`);
      const chunks = await this.chunkDocuments(documents, nodeId, userId, canvasId);

      // Log chunking results
      console.log(`✅ Chunking completed! Created ${chunks.length} chunks`);
      chunks.forEach((chunk, index) => {
        console.log(`🧩 Chunk ${index + 1}:`);
        console.log(`   - Length: ${chunk.content.length} characters`);
        console.log(`   - Metadata:`, chunk.metadata);
        console.log(`   - Content preview:`, chunk.content.substring(0, 150) + '...');
      });

      // Step 4: Process chunks in batches for faster initial availability
      const chunksCreated = await this.processChunksInBatches(chunks, nodeId, userId, canvasId);

      const processingTime = (Date.now() - startTime) / 1000;

      console.log(`🎉 Document processing completed!`);
      console.log(`📊 Final Stats:`);
      console.log(`   - File: ${fileName}`);
      console.log(`   - Documents parsed: ${documents.length}`);
      console.log(`   - Chunks created: ${chunksCreated}`);
      console.log(`   - Processing time: ${processingTime}s`);
      console.log(`   - Node ID: ${nodeId}`);
      console.log(`   - User ID: ${userId}`);
      console.log(`   - Canvas ID: ${canvasId}`);

      // Step 5: Trigger node embedding generation (now that chunks are ready)
      // This replaces the redundant trigger in syncNodesToDatabase
      try {
        const { triggerNodeEmbeddingGeneration } = await import('@/lib/inngest/client');
        await triggerNodeEmbeddingGeneration(nodeId, userId, canvasId, true); // force=true to ensure we index the new content
        console.log(
          `🎯 Triggered embedding generation for node ${nodeId} after document processing`
        );
      } catch (embeddingError) {
        console.warn(`⚠️ Failed to trigger embedding after processing:`, embeddingError);
        // Don't fail the whole process, just warn
      }

      return {
        success: true,
        node_id: nodeId,
        chunks_created: chunksCreated,
        pages_processed: documents.length,
        processing_time: processingTime,
        message: 'Document processed successfully',
      };
    } catch (error) {
      console.error('Error processing document:', error);
      await this.updateProcessingStatus(
        nodeId,
        'failed',
        error instanceof Error ? error.message : 'Unknown error'
      );
      throw error;
    }
  }

  /**
   * Download file from Supabase Storage
   */
  private async downloadFile(fileUrl: string): Promise<Buffer> {
    try {
      const response = await fetch(fileUrl);
      if (!response.ok) {
        throw new Error(`Failed to download file: ${response.statusText}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      return Buffer.from(arrayBuffer);
    } catch (error) {
      console.error('Failed to download file:', error);
      throw error;
    }
  }

  /**
   * Parse document content based on file type
   */
  private async parseDocument(
    fileContent: Buffer,
    fileName: string,
    fileType: string,
    fileUrl?: string
  ): Promise<Document[]> {
    try {
      let text: string;

      if (fileType === 'application/pdf') {
        // For PDF files, we'll use a simple text extraction
        // In production, you might want to use a more sophisticated PDF parser
        text = await this.extractTextFromPDF(fileContent)

        // } 
        // else if (this.isOfficeFile(fileType)) {
        //   // For Office files (DOCX, PPTX, XLSX), use Docling
        //   text = await this.extractTextFromOfficeFile(fileContent, fileName, fileType)

        // 

      }
      else if (fileType.includes('text/')) {
        text = fileContent.toString('utf-8')
      } else {
        throw new Error(`Unsupported file type: ${fileType}`);
      }

      // For PDFs, try to split by pages if possible
      if (fileType === 'application/pdf') {
        return this.splitPDFByPages(text, fileName, fileType, fileUrl);
      }

      // Create LlamaIndex Document for non-PDF files
      const isImage = this.isImageFile(fileType);

      // Log image processing details
      if (isImage) {
        console.log(`🖼️ Processing image file: ${fileName}`);
        console.log(
          `   - File URL: ${fileUrl ? fileUrl.substring(0, 80) + '...' : 'NOT PROVIDED'}`
        );
        console.log(`   - OCR text length: ${text ? text.length : 0} characters`);
      }

      const document = new Document({
        text: text || (isImage ? `[Image: ${fileName}]` : text), // Placeholder for pure images
        metadata: {
          file_name: fileName,
          file_type: fileType,
          source: fileName,
          ...(fileUrl && { file_url: fileUrl }), // Store file URL for image retrieval
          ...(isImage && {
            is_image: true,
            image_url: fileUrl || '', // Store image URL (empty string if not available, will fetch from node later)
            file_url: fileUrl || '', // Also store as file_url for compatibility
          }), // Mark as image
        },
      });

      if (isImage) {
        console.log(`   ✅ Created document with metadata:`, {
          is_image: true,
          has_image_url: !!fileUrl,
          has_file_url: !!fileUrl,
        });
      }

      return [document];
    } catch (error) {
      console.error('Failed to parse document:', error);
      throw error;
    }
  }

  /**
   * Check if file type is an image
   */
  private isImageFile(fileType: string): boolean {
    const imageTypes = [
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/gif',
      'image/webp',
      'image/bmp',
      'image/tiff',
      'image/tif',
      'image/svg+xml',
    ];
    return imageTypes.includes(fileType.toLowerCase());
  }

  /**
   * Check if file type is an Office document (DOCX, PPTX, XLSX)
   */
  private isOfficeFile(fileType: string): boolean {
    const officeTypes = [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // DOCX
      'application/vnd.openxmlformats-officedocument.presentationml.presentation', // PPTX
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // XLSX
      'application/msword', // DOC (legacy)
      'application/vnd.ms-powerpoint', // PPT (legacy)
      'application/vnd.ms-excel', // XLS (legacy)
    ];
    return officeTypes.includes(fileType.toLowerCase());
  }

  /**
   * Extract text from image files using OCR
   *
   * Uses Docling with OCR enabled to extract text from images.
   * Supports: PNG, JPEG, GIF, WEBP, BMP, TIFF, etc.
   */
  // private async extractTextFromImage(
  //   imageBuffer: Buffer,
  //   fileName: string,
  //   fileType: string
  // ): Promise<string> {
  //   const useDoclingPrimary = process.env.DOCLING_PRIMARY_PARSER !== 'false'

  //   // PHASE 1: Try Docling with OCR (if enabled and available)
  //   if (useDoclingPrimary) {
  //     try {
  //       console.log(`🖼️ Attempting Docling OCR parsing for image: ${fileName}`)

  // Check if Docling service is available
  // const isAvailable = await doclingClient.isAvailable()

  //       if (isAvailable) {
  //         // Create a blob from buffer
  //         const blob = new Blob([new Uint8Array(imageBuffer)], { type: fileType })

  //         // Use parseWithOCR for images - always enables OCR
  //         const result = await doclingClient.parseWithOCR({
  //           fileBlob: blob,
  //           fileName: fileName,
  //           language: 'eng', // Default to English, could be configurable
  //           dpi: 300 // High DPI for better OCR accuracy
  //         })

  //         if (result.success && result.content && result.content.trim().length > 0) {
  //           console.log(`✅ Docling OCR parsing successful for image!`)
  //           console.log(`   - Characters: ${result.content.length}`)
  //           console.log(`   - Pages: ${result.metadata.pages}`)
  //           console.log(`   - OCR used: ${result.metadata.ocr_used}`)
  //           console.log(`   - Time: ${result.metadata.processing_time_ms}ms`)

  //           return result.content
  //         } else {
  //           // OCR returned empty content - this is OK for pure images (no text)
  //           // We'll create an image chunk that can be used with GPT-4 Vision
  //           console.log('ℹ️ Docling OCR returned empty content for image (pure image, no text)')
  //           console.log('   - This is expected for images without text')
  //           console.log('   - Will create image chunk for GPT-4 Vision processing')
  //           return '' // Return empty string - will be handled in chunking
  //         }
  //       } else {
  //         console.warn('⚠️ Docling service unavailable for image OCR')
  //         // Return empty string instead of throwing - allow processing to continue
  //         return ''
  //       }
  //     } catch (error) {
  //       console.warn('⚠️ Docling OCR parsing failed for image:', error)
  //       // Return empty string instead of throwing - allow processing to continue
  //       // The image will still be processed as a visual image chunk
  //       return ''
  //     }
  //   }

  //   // If Docling is disabled, return empty string (allow processing to continue)
  //   // The image will be processed as a visual image chunk for GPT-4 Vision
  //   console.log('ℹ️ Docling disabled - will process image as visual chunk only')
  //   return ''
  // }

  /**
   * Extract text from Office files (DOCX, PPTX, XLSX) using Docling
   *
   * Uses Docling to extract text from Microsoft Office documents.
   * Supports: DOCX, PPTX, XLSX
   */
  private async extractTextFromOfficeFile(
    _officeBuffer: Buffer,
    _fileName: string,
    _fileType: string
  ): Promise<string> {
    // Office file extraction is now handled by Kreuzberg service
    // This legacy method is deprecated
    throw new Error(
      `Office file processing not available in legacy document processor. ` +
      `Please use document-processor-lightrag.ts with Kreuzberg service instead. ` +
      `Kreuzberg supports DOCX, PPTX, and XLSX files with better table extraction.`
    )
  }

  /**
   * Split PDF text by pages using common page break patterns
   */
  private splitPDFByPages(
    text: string,
    fileName: string,
    fileType: string,
    fileUrl?: string
  ): Document[] {
    const documents: Document[] = [];

    // Common page break patterns in PDFs
    const pageBreakPatterns = [
      /\n\s*\n\s*\n/g, // Multiple line breaks
      /\f/g, // Form feed character
      /\n\s*Page\s+\d+/gi, // "Page X" indicators
      /\n\s*\d+\s*\n/g, // Page numbers on their own line
      /\n\s*-\s*\d+\s*-\s*\n/g, // "- X -" page indicators
    ];

    // Try to detect page breaks
    let pages: string[] = [text]; // Default to single page

    for (const pattern of pageBreakPatterns) {
      const matches = text.match(pattern);
      if (matches && matches.length > 1) {
        console.log(`Found ${matches.length} potential page breaks using pattern: ${pattern}`);
        pages = text.split(pattern).filter((page) => page.trim().length > 0);
        break;
      }
    }

    // If no page breaks found, try to split by content length
    if (pages.length === 1 && text.length > 5000) {
      console.log('No page breaks detected, splitting by content length');
      const avgPageLength = Math.ceil(text.length / 5); // Assume 5 pages
      pages = [];
      for (let i = 0; i < text.length; i += avgPageLength) {
        const pageContent = text.slice(i, i + avgPageLength);
        if (pageContent.trim().length > 0) {
          pages.push(pageContent);
        }
      }
    }

    console.log(`Split PDF into ${pages.length} pages`);

    // Create documents for each page
    pages.forEach((pageText, index) => {
      const document = new Document({
        text: pageText.trim(),
        metadata: {
          file_name: fileName,
          file_type: fileType,
          source: fileName,
          page_number: index + 1,
          total_pages: pages.length,
          ...(fileUrl && { file_url: fileUrl }),
        },
      });
      documents.push(document);
    });

    return documents;
  }

  /**
   * Extract text from PDF using hybrid parsing (Docling primary, LlamaParse fallback)
   *
   * WHY HYBRID APPROACH:
   * - Docling provides superior table extraction (90%+ vs 60-70%)
   * - Docling has built-in OCR for scanned documents
   * - Docling is open-source and faster
   * - LlamaParse serves as reliable fallback
   *
   * STRATEGY:
   * 1. Try Docling first (better tables, OCR, open-source)
   * 2. Fall back to LlamaParse if Docling fails or unavailable
   * 3. Track which parser was used for analytics
   */
  private async extractTextFromPDF(pdfBuffer: Buffer): Promise<string> {
    // PDF extraction is now handled by Kreuzberg service in document-processor-lightrag.ts
    // This legacy method uses LlamaParse as fallback

    console.log('📄 Using LlamaParse for PDF extraction (legacy fallback)')

    // Check if LlamaParse API key is available
    if (!process.env.LLAMA_CLOUD_API_KEY) {
      throw new Error('LLAMA_CLOUD_API_KEY is required for PDF processing. Please set your LlamaParse API key or use document-processor-lightrag.ts with Kreuzberg.')
    }

    try {
      // Use LlamaParse API for PDF parsing
      const formData = new FormData()
      const blob = new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' })
      formData.append('file', blob, 'document.pdf')

      console.log('📤 Uploading PDF to LlamaParse...');
      console.log(`📊 PDF size: ${pdfBuffer.length} bytes`);

      // Step 1: Upload file and get job ID
      const uploadResponse = await fetch('https://api.cloud.llamaindex.ai/api/parsing/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.LLAMA_CLOUD_API_KEY}`,
        },
        body: formData,
      });

      if (!uploadResponse.ok) {
        const errorText = await uploadResponse.text();
        throw new Error(`LlamaParse upload error: ${uploadResponse.status} - ${errorText}`);
      }

      const uploadResult = await uploadResponse.json();
      const jobId = uploadResult.id;

      console.log(`LlamaParse job started with ID: ${jobId}`);

      // Step 2: Poll for job completion
      let attempts = 0
      const maxAttempts = 60 // 60 seconds timeout

      while (attempts < maxAttempts) {
        // OPTIMIZED: Poll every 2 seconds instead of 1
        // WHY: Reduces API calls while still being responsive
        await new Promise((resolve) => setTimeout(resolve, 2000)); // Wait 2 seconds

        const statusResponse = await fetch(
          `https://api.cloud.llamaindex.ai/api/parsing/job/${jobId}`,
          {
            headers: {
              Authorization: `Bearer ${process.env.LLAMA_CLOUD_API_KEY}`,
            },
          }
        );

        if (!statusResponse.ok) {
          throw new Error(`LlamaParse status error: ${statusResponse.status}`);
        }

        const statusResult = await statusResponse.json();

        if (statusResult.status === 'SUCCESS') {
          console.log('LlamaParse job completed successfully');

          // Step 3: Get the result
          const resultResponse = await fetch(
            `https://api.cloud.llamaindex.ai/api/parsing/job/${jobId}/result/markdown`,
            {
              headers: {
                Authorization: `Bearer ${process.env.LLAMA_CLOUD_API_KEY}`,
              },
            }
          );

          if (!resultResponse.ok) {
            throw new Error(`LlamaParse result error: ${resultResponse.status}`);
          }

          const result = await resultResponse.json();

          if (!result.markdown || result.markdown.trim().length === 0) {
            throw new Error(
              'LlamaParse returned empty content. The PDF might be corrupted or unreadable.'
            );
          }

          console.log(`✅ LlamaParse extracted ${result.markdown.length} characters`);
          console.log(`📄 Extracted content preview (first 300 chars):`);
          console.log(result.markdown.substring(0, 300) + '...');
          console.log(`📄 Extracted content preview (last 300 chars):`);
          console.log('...' + result.markdown.substring(Math.max(0, result.markdown.length - 300)));
          return result.markdown;
        } else if (statusResult.status === 'ERROR') {
          throw new Error(`LlamaParse job failed: ${statusResult.error || 'Unknown error'}`);
        }

        console.log(
          `LlamaParse job status: ${statusResult.status} (attempt ${attempts + 1}/${maxAttempts})`
        );
        attempts++;
      }

      throw new Error(`LlamaParse job timeout after ${maxAttempts} seconds`)
    } catch (error) {
      console.error('LlamaParse processing failed:', error);
      throw new Error(
        `PDF processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Chunk documents into smaller pieces
   */
  private async chunkDocuments(
    documents: Document[],
    nodeId: string,
    userId: string,
    canvasId: string
  ): Promise<DocumentChunk[]> {
    try {
      const chunks: DocumentChunk[] = [];
      let chunkIndex = 0;

      for (const doc of documents) {
        console.log(
          `🔪 Processing document: ${doc.metadata?.file_name || 'Unknown'} (${doc.text.length} chars)`
        );

        const isImage = doc.metadata?.is_image === true;
        const imageUrl = doc.metadata?.image_url || doc.metadata?.file_url;

        // For images with no text (pure images), create a single chunk with image metadata
        if (
          isImage &&
          (!doc.text ||
            doc.text.trim().length === 0 ||
            doc.text.startsWith('[Image:') ||
            doc.text.startsWith('[Image file:'))
        ) {
          console.log(`🖼️ Creating image chunk for pure image file (no OCR text)`);
          console.log(
            `   - Image URL: ${imageUrl ? imageUrl.substring(0, 80) + '...' : 'NOT FOUND'}`
          );
          const chunk: DocumentChunk = {
            content: `[Image: ${doc.metadata?.file_name || 'image'}]`, // Minimal text for embedding
            metadata: {
              ...doc.metadata,
              node_id: nodeId,
              user_id: userId,
              canvas_id: canvasId,
              is_image: true,
              image_url: imageUrl || '',
              content_hash: this.generateContentHash(
                imageUrl || doc.metadata?.file_name || 'image'
              ),
            },
            pageNumber: doc.metadata?.page_number || 1,
            chunkIndex: 0,
            totalChunks: 1,
          };
          chunks.push(chunk);
          chunkIndex++;
          continue;
        }

        // SEMANTIC CHUNKING: Disabled - SemanticChunker has been removed
        // Use Kreuzberg or LightRAG for semantic chunking instead
        // const useSemanticChunking = false;

        /* 
        // Legacy semantic chunking code - commented out
        if (useSemanticChunking) {
            // ...
        }
        */

        // Use sentence-level chunking for better precision (default/fallback)
        const sentences = this.splitIntoSentences(doc.text);
        console.log(`📝 Split into ${sentences.length} sentences`);

        // For images with some text, ensure at least one chunk is created
        if (sentences.length === 0 && doc.text.trim().length > 0) {
          sentences.push(doc.text.trim());
        }

        const sentenceChunks = this.createSentenceChunks(sentences, 3); // 3 sentences per chunk
        console.log(`🧩 Created ${sentenceChunks.length} chunks from sentences`);

        for (const chunkText of sentenceChunks) {
          const chunk: DocumentChunk = {
            content: chunkText.trim(),
            metadata: {
              ...doc.metadata,
              node_id: nodeId,
              user_id: userId,
              canvas_id: canvasId,
              content_hash: this.generateContentHash(chunkText),
              ...(isImage && imageUrl && { is_image: true, image_url: imageUrl }),
            },
            pageNumber: doc.metadata?.page_number || 1,
            chunkIndex,
            totalChunks: sentenceChunks.length,
          };
          chunks.push(chunk);
          chunkIndex++;
        }

        // For pure images (no text extracted), create a single chunk even if OCR returned empty
        if (isImage && sentenceChunks.length === 0) {
          console.log(`🖼️ Creating image chunk for pure image file with no OCR text`);
          const chunk: DocumentChunk = {
            content: `[Image: ${doc.metadata?.file_name || 'image'}]`,
            metadata: {
              ...doc.metadata,
              node_id: nodeId,
              user_id: userId,
              canvas_id: canvasId,
              is_image: true,
              image_url: imageUrl || '',
              content_hash: this.generateContentHash(
                imageUrl || doc.metadata?.file_name || 'image'
              ),
            },
            pageNumber: doc.metadata?.page_number || 1,
            chunkIndex: 0,
            totalChunks: 1,
          };
          chunks.push(chunk);
          chunkIndex++;
        }
      }

      console.log(`Created ${chunks.length} chunks from ${documents.length} documents`);
      return chunks;
    } catch (error) {
      console.error('Failed to chunk documents:', error);
      throw error;
    }
  }

  /**
   * Split text into sentences
   */
  private splitIntoSentences(text: string): string[] {
    // Simple sentence splitting - can be enhanced with NLP libraries
    const sentences = text
      .split(/[.!?]+/)
      .map((sentence) => sentence.trim())
      .filter((sentence) => sentence.length > 10); // Filter out very short fragments

    // If we have very few sentences, try splitting by paragraphs or lines
    if (sentences.length < 2) {
      const paragraphs = text
        .split(/\n\s*\n/)
        .map((para) => para.trim())
        .filter((para) => para.length > 20);

      if (paragraphs.length > 0) {
        return paragraphs;
      }
    }

    return sentences;
  }

  /**
   * Create chunks from sentences
   */
  private createSentenceChunks(sentences: string[], sentencesPerChunk: number): string[] {
    const chunks: string[] = [];

    for (let i = 0; i < sentences.length; i += sentencesPerChunk) {
      const chunk = sentences.slice(i, i + sentencesPerChunk).join('. ');
      if (chunk.trim().length > 0) {
        chunks.push(chunk + '.');
      }
    }

    // If no chunks were created, create one chunk with all sentences
    if (chunks.length === 0 && sentences.length > 0) {
      const fallbackChunk = sentences.join('. ');
      if (fallbackChunk.trim().length > 0) {
        chunks.push(fallbackChunk + '.');
      }
    }

    return chunks;
  }

  /**
   * Process chunks in batches for faster initial availability
   */
  private async processChunksInBatches(
    chunks: DocumentChunk[],
    nodeId: string,
    userId: string,
    canvasId: string
  ): Promise<number> {
    this.embedModel.setUsageContext({ userId, canvasId, nodeId });
    try {
      console.log(`Processing ${chunks.length} chunks in batches for faster availability`);

      // OPTIMIZED: Larger batch size for faster processing
      // WHY: OpenAI can handle 2048 requests/min, so we can be more aggressive
      const batchSize = Math.min(20, chunks.length); // Process up to 20 chunks at a time
      let totalProcessed = 0;

      // Process first batch immediately for quick availability
      const firstBatch = chunks.slice(0, batchSize);
      const firstBatchProcessed = await this.storeEmbeddings(firstBatch, nodeId, userId, canvasId);
      totalProcessed += firstBatchProcessed;

      console.log(`✅ First batch processed: ${firstBatchProcessed} chunks available immediately`);

      // Update status to indicate partial availability
      await this.updateProcessingStatus(
        nodeId,
        'processing',
        `Processing remaining chunks... ${totalProcessed}/${chunks.length} complete`
      );

      // Process remaining chunks in batches
      for (let i = batchSize; i < chunks.length; i += batchSize) {
        const batch = chunks.slice(i, i + batchSize);
        const batchProcessed = await this.storeEmbeddings(batch, nodeId, userId, canvasId);
        totalProcessed += batchProcessed;

        console.log(
          `✅ Batch ${Math.floor(i / batchSize) + 1} processed: ${batchProcessed} chunks (${totalProcessed}/${chunks.length} total)`
        );

        // Update progress
        await this.updateProcessingStatus(
          nodeId,
          'processing',
          `Processing chunks... ${totalProcessed}/${chunks.length} complete`
        );

        // NO DELAY: Removed artificial slowdown
        // OpenAI can handle the throughput
      }

      console.log(`🎉 All chunks processed: ${totalProcessed} total`);

      // CRITICAL: Update status to completed ONLY after all batches are done
      await this.updateProcessingStatus(
        nodeId,
        'completed',
        `Document processed: ${totalProcessed} chunks created`
      );

      return totalProcessed;
    } catch (error) {
      console.error('Failed to process chunks in batches:', error);
      throw error;
    } finally {
      this.embedModel.setUsageContext(null);
    }
  }

  /**
   * Generate embeddings and store in Supabase
   * FIXED: Process in smaller sub-batches to avoid memory overflow and timeouts
   */
  private async storeEmbeddings(
    chunks: DocumentChunk[],
    nodeId: string,
    userId: string,
    canvasId: string
  ): Promise<number> {
    try {
      // Update status to processing
      await this.updateProcessingStatus(nodeId, 'processing');

      // CRITICAL FIX: Process embeddings in smaller sub-batches to avoid timeout
      // WHY: Promise.all on 100+ chunks causes memory overflow and connection timeout
      // SOLUTION: Process 5 embeddings at a time, which takes ~2-3 seconds per batch
      const EMBEDDING_SUB_BATCH_SIZE = 5;
      const embeddings: number[][] = [];

      console.log(
        `🧠 Generating embeddings for ${chunks.length} chunks in sub-batches of ${EMBEDDING_SUB_BATCH_SIZE}...`
      );

      for (let i = 0; i < chunks.length; i += EMBEDDING_SUB_BATCH_SIZE) {
        const subBatch = chunks.slice(i, i + EMBEDDING_SUB_BATCH_SIZE);
        console.log(
          `   - Processing embedding sub-batch ${Math.floor(i / EMBEDDING_SUB_BATCH_SIZE) + 1}/${Math.ceil(chunks.length / EMBEDDING_SUB_BATCH_SIZE)} (chunks ${i + 1}-${Math.min(i + EMBEDDING_SUB_BATCH_SIZE, chunks.length)})`
        );

        const subBatchEmbeddings = await Promise.all(
          subBatch.map((chunk, index) => {
            const globalIndex = i + index;
            console.log(`      - Chunk ${globalIndex + 1}: ${chunk.content.substring(0, 100)}...`);
            return this.embedModel.getTextEmbedding(chunk.content);
          })
        );

        embeddings.push(...subBatchEmbeddings);
        console.log(
          `   - ✅ Sub-batch complete: ${subBatchEmbeddings.length} embeddings generated (${embeddings.length}/${chunks.length} total)`
        );
      }

      console.log(
        `✅ All embeddings generated: ${embeddings.length} embeddings (${embeddings[0]?.length || 0} dimensions each)`
      );

      // Prepare data for insertion
      const embeddingsData = chunks.map((chunk, i) => ({
        user_id: userId,
        canvas_id: canvasId,
        node_id: nodeId,
        page_number: chunk.pageNumber,
        chunk_index: i,
        content: chunk.content,
        content_hash: chunk.metadata.content_hash,
        embedding: embeddings[i],
        metadata: chunk.metadata,
        total_chunks: chunks.length,
        processing_status: 'completed',
      }));

      // UPSERT embeddings into Supabase
      // WHY: unique_node_chunk constraint on (node_id, chunk_index) blocks re-inserts
      // FIX: Use upsert to update existing rows (e.g., after dimension migration or re-upload)
      let insertedCount = 0;

      for (const embeddingData of embeddingsData) {
        try {
          const supabaseClient = this.getSupabaseClient();

          // Use upsert with onConflict to update existing rows
          const { error: upsertError } = await supabaseClient
            .from('document_embeddings')
            .upsert(embeddingData, {
              onConflict: 'node_id,chunk_index', // Match the unique constraint
              ignoreDuplicates: false, // Update instead of ignore
            });

          if (upsertError) {
            console.error('Error upserting embedding chunk:', upsertError);
            // Continue with other chunks even if one fails
            continue;
          }

          insertedCount++;
        } catch (error) {
          console.error('Error upserting embedding chunk:', error);
          // Continue with other chunks even if one fails
        }
      }

      // Don't update status here - will be done in processChunksInBatches
      // await this.updateProcessingStatus(nodeId, 'completed')

      console.log(
        `Stored ${insertedCount} embeddings in Supabase (upserted ${embeddingsData.length - insertedCount} existing rows)`
      );
      return insertedCount;
    } catch (error) {
      console.error('Failed to store embeddings:', error);
      await this.updateProcessingStatus(
        nodeId,
        'failed',
        error instanceof Error ? error.message : 'Unknown error'
      );
      throw error;
    }
  }

  /**
   * Update processing status in database
   */
  private async updateProcessingStatus(nodeId: string, status: string, errorMessage?: string) {
    try {
      // CRITICAL FIX: Merge into existing node_data instead of replacing it
      // WHY: node_data contains other important fields (fileName, fileType, etc.)
      // HOW: Read current node_data, merge new fields, then update

      // Step 1: Get current node_data
      const supabaseClient = this.getSupabaseClient();
      const { data: currentNode, error: fetchError } = await supabaseClient
        .from('canvas_nodes')
        .select('node_data')
        .eq('id', nodeId)
        .single();

      if (fetchError) {
        console.error('Failed to fetch current node_data:', fetchError);
        return;
      }

      // Step 2: Merge new fields into existing node_data
      const mergedNodeData = {
        ...(currentNode?.node_data || {}),
        processingStatus: status,
        processingMessage: errorMessage || `Status: ${status}`,
        lastUpdated: new Date().toISOString(),
      };

      // Step 3: Update with merged data
      console.log(`🔄 Updating node ${nodeId} status to ${status}...`);
      const { data: updateResult, error } = await supabaseClient
        .from('canvas_nodes')
        .update({ node_data: mergedNodeData })
        .eq('id', nodeId)
        .select();

      if (error) {
        console.error('❌ Failed to update processing status:', error);
        console.error('   Error code:', error.code);
        console.error('   Error details:', error.details);
        console.error('   Error hint:', error.hint);
      } else if (!updateResult || updateResult.length === 0) {
        console.error(`❌ Update returned no rows for node ${nodeId}`);
        console.error(
          "   This might indicate the node doesn't exist or RLS is blocking the update"
        );
      } else {
        console.log(`✅ Updated processing status for node ${nodeId} to ${status}`);
        console.log(`   Updated ${updateResult.length} row(s)`);
      }
    } catch (error) {
      console.error('❌ Failed to update processing status:', error);
    }
  }

  /**
   * Generate content hash for deduplication
   */
  private generateContentHash(content: string): string {
    return createHash('md5').update(content).digest('hex');
  }
}
