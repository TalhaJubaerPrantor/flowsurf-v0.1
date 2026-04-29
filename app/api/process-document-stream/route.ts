import { NextRequest, NextResponse } from 'next/server'
import { DocumentProcessor } from '@/lib/services/document-processor'
import { getRAGPipelineTimer, RAG_STAGES } from '@/lib/services/rag-pipeline-timer'
import crypto from 'crypto'

/**
 * Generate SHA-256 hash for content deduplication
 */
function generateContentHash(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex')
}

/**
 * Stream document processing with real-time updates
 * 
 * This endpoint processes documents and provides streaming updates
 * allowing the frontend to show progress and enable chat immediately
 * when the first chunks are available.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    // Two-phase PDF: Accept client_chunked flag to skip parsing/chunking
    // When client has already extracted and chunked the PDF, we skip to embedding
    const {
      node_id,
      file_url,
      file_name,
      file_type,
      user_id,
      canvas_id,
      client_chunked,  // NEW: Skip parsing/chunking if client already did it
      chunks           // NEW: Pre-chunked content from client
    } = body

    if (!node_id || !file_url || !file_name || !file_type || !user_id || !canvas_id) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    // Create a readable stream for real-time updates
    const stream = new ReadableStream({
      start(controller) {
        // Send initial status
        safeEnqueue(controller, {
          type: 'status',
          message: client_chunked ? 'Starting embedding generation...' : 'Starting document processing...',
          progress: client_chunked ? 50 : 0  // Start at 50% if already chunked
        })

        // Process document asynchronously
        processDocumentWithUpdates(
          node_id,
          file_url,
          file_name,
          file_type,
          user_id,
          canvas_id,
          controller,
          client_chunked,  // NEW: Pass client_chunked flag
          chunks           // NEW: Pass pre-chunked content
        ).catch(error => {
          console.error('Document processing error:', error)
          safeEnqueue(controller, {
            type: 'error',
            message: error.message
          })
          try {
            controller.close()
          } catch {
            // Controller already closed
          }
        })
      }
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Cache-Control'
      }
    })

  } catch (error) {
    console.error('Error in streaming document processing:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

/**
 * Safely enqueue a message to the controller if it's still open
 */
function safeEnqueue(controller: ReadableStreamDefaultController, data: any) {
  // Check if controller is still open (desiredSize is null when closed)
  if (controller.desiredSize === null) {
    return false
  }

  try {
    // Wrap the actual enqueue in try-catch to handle race conditions
    controller.enqueue(
      new TextEncoder().encode(
        `data: ${JSON.stringify(data)}\n\n`
      )
    )
    return true
  } catch {
    // Silently ignore errors when controller is closed
    // This can happen if the client disconnects mid-processing
    return false
  }
}

/**
 * Process document with streaming updates
 * 
 * Two-phase PDF optimization:
 * - If clientChunked=true, skip download/parse/chunk and go directly to embedding
 * - This enables instant "Ready for Chat" with in-memory RAG while background processes
 */
async function processDocumentWithUpdates(
  nodeId: string,
  fileUrl: string,
  fileName: string,
  fileType: string,
  userId: string,
  canvasId: string,
  controller: ReadableStreamDefaultController,
  clientChunked?: boolean,  // NEW: Skip parsing/chunking if client already did it
  clientChunks?: Array<{ text: string; pageNumber?: number; index: number }>  // NEW: Pre-chunked content
) {
  const processor = new DocumentProcessor()
  const timer = getRAGPipelineTimer()

  // Start pipeline timing
  timer.startPipeline(nodeId, fileName)

  // CRITICAL: Initialize Supabase client before processing
  // WHY: storeEmbeddings() needs this.supabase to insert data
  await processor.initialize()

  try {
    let chunks: any[]

    // ===== TWO-PHASE PDF: SKIP TO EMBEDDING IF CLIENT ALREADY CHUNKED =====
    if (clientChunked && clientChunks && clientChunks.length > 0) {
      console.log(`💨 Fast path: Using ${clientChunks.length} pre-chunked segments from client`)
      timer.startStage(nodeId, RAG_STAGES.STATUS_READY_FOR_CHAT)

      safeEnqueue(controller, {
        type: 'status',
        message: 'Using client-side chunks, generating embeddings...',
        progress: 60
      })

      // Convert client chunks to the format expected by storeEmbeddings
      // CRITICAL: Must include content_hash as database has NOT NULL constraint
      chunks = clientChunks.map((chunk, idx) => {
        // Generate content hash using simple hash function
        const contentHash = generateContentHash(chunk.text)

        return {
          content: chunk.text,
          pageNumber: chunk.pageNumber || 1,
          metadata: {
            node_id: nodeId,
            user_id: userId,
            canvas_id: canvasId,
            file_name: fileName,
            file_type: fileType,
            page_number: chunk.pageNumber || 1,
            chunk_index: chunk.index || idx,
            processing_status: 'completed',
            content_hash: contentHash  // Required by document_embeddings table
          }
        }
      })
    } else {
      // ===== STANDARD PATH: FULL PROCESSING =====
      // Send download status
      safeEnqueue(controller, {
        type: 'status',
        message: 'Downloading file...',
        progress: 10
      })

      timer.startStage(nodeId, RAG_STAGES.PDF_EXTRACTION)

      // Download file
      const fileContent = await processor['downloadFile'](fileUrl)

      // Send parsing status
      safeEnqueue(controller, {
        type: 'status',
        message: 'Parsing document with LlamaParse...',
        progress: 30
      })

      timer.startStage(nodeId, RAG_STAGES.TEXT_PARSING)

      // Parse document
      const documents = await processor['parseDocument'](fileContent, fileName, fileType)
      timer.endStage(nodeId, RAG_STAGES.PDF_EXTRACTION)

      // Send chunking status
      safeEnqueue(controller, {
        type: 'status',
        message: 'Chunking document...',
        progress: 50
      })

      timer.startStage(nodeId, RAG_STAGES.CHUNKING_SEMANTIC)

      // Chunk documents
      chunks = await processor['chunkDocuments'](documents, nodeId, userId, canvasId)
      timer.endStage(nodeId, RAG_STAGES.TEXT_PARSING)
      timer.endStage(nodeId, RAG_STAGES.CHUNKING_SEMANTIC, { chunkCount: chunks.length })
    }

    // Send embedding status
    safeEnqueue(controller, {
      type: 'status',
      message: 'Generating embeddings...',
      progress: 70
    })

    timer.startStage(nodeId, RAG_STAGES.EMBEDDING_GENERATION, { totalChunks: chunks.length })

    // Process chunks in batches with progress updates
    const totalChunks = chunks?.length
    const batchSize = 5
    let processedChunks = 0

    // Process first batch for immediate availability
    timer.startStage(nodeId, RAG_STAGES.VECTOR_STORAGE)
    const firstBatch = chunks.slice(0, batchSize)
    await processor['storeEmbeddings'](firstBatch, nodeId, userId, canvasId)
    processedChunks += firstBatch?.length

    // Send first batch complete
    safeEnqueue(controller, {
      type: 'chunks_available',
      message: 'First chunks available - you can start chatting!',
      progress: 80,
      chunks_available: processedChunks,
      total_chunks: totalChunks,
      chat_available: true
    })

    // Process remaining chunks
    for (let i = batchSize; i < chunks?.length; i += batchSize) {
      const batch = chunks.slice(i, i + batchSize)
      await processor['storeEmbeddings'](batch, nodeId, userId, canvasId)
      processedChunks += batch?.length

      // Send progress update
      safeEnqueue(controller, {
        type: 'progress',
        message: `Processing chunks... ${processedChunks}/${totalChunks}`,
        progress: 80 + (processedChunks / totalChunks) * 20,
        chunks_available: processedChunks,
        total_chunks: totalChunks
      })

      // Small delay to prevent overwhelming the API
      await new Promise(resolve => setTimeout(resolve, 100))
    }

    // All embeddings stored
    timer.endStage(nodeId, RAG_STAGES.EMBEDDING_GENERATION)
    timer.endStage(nodeId, RAG_STAGES.VECTOR_STORAGE, { storedChunks: processedChunks })
    timer.endStage(nodeId, RAG_STAGES.STATUS_READY_FOR_CHAT)

    // End pipeline and log summary
    timer.endPipeline(nodeId)

    // Send completion
    safeEnqueue(controller, {
      type: 'complete',
      message: 'Document processing completed!',
      progress: 100,
      chunks_available: processedChunks,
      total_chunks: totalChunks,
      chat_available: true
    })

    try {
      controller.close()
    } catch {
      // Controller already closed
    }

  } catch (error) {
    console.error('Error in document processing:', error)
    safeEnqueue(controller, {
      type: 'error',
      message: error instanceof Error ? error.message : 'Unknown error'
    })
    try {
      controller.close()
    } catch {
      // Controller already closed
    }
  }
}
