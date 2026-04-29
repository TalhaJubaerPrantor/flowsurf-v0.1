/**
 * Server actions for document processing
 * 
 * WHAT: These actions run on the server and can safely import Inngest
 * WHY: Provides a fallback mechanism when Inngest dev server is unavailable
 * HOW: Tries Inngest first, falls back to direct API call if Inngest fails
 * 
 * BUSINESS RULE: Document processing should never fail just because Inngest is down
 * DEPLOYMENT NOTE: In production, Inngest should always be available
 */

'use server'

import { DocumentProcessorLightRAG } from '@/lib/services/document-processor-lightrag';
import { createClient } from '@/lib/supabase/server';

/**
 * Starts document processing with Inngest or falls back to direct API call
 * 
 * WHAT: Triggers document processing for uploaded files
 * WHY: Ensures processing happens even if Inngest dev server isn't running
 * 
 * FALLBACK STRATEGY: If Inngest event fails (dev server not running),
 * call the processor directly server-side
 * 
 * @param nodeId - The canvas node ID that uploaded the file
 * @param fileUrl - Public URL of the uploaded file in Supabase Storage
 * @param fileName - Original name of the uploaded file
 * @param fileType - MIME type of the file
 * @param userId - ID of the user who uploaded the file
 * @param canvasId - ID of the canvas containing the node
 * @returns Promise<{success: boolean, error?: string}>
 */
export async function startDocumentProcessing(
  nodeId: string,
  fileUrl: string,
  fileName: string,
  fileType: string,
  userId: string,
  canvasId: string
) {
  console.log(`🎬 [Action] startDocumentProcessing called for ${fileName}`);

  try {
    // 1. Verify authentication (SECURITY)
    const supabase = await createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      console.warn(`⚠️ Unauthorized access attempt to startDocumentProcessing`);
      return { success: false, error: 'Unauthorized: User not authenticated' };
    }

    // 2. verify user matches request (SECURITY)
    if (user.id !== userId) {
      console.warn(`⚠️ IDOR attempt in server action: User ${user.id} tried to process for ${userId}`);
      return { success: false, error: 'Forbidden: You can only process documents for your own account' };
    }

    // 3. Call processor directly (More efficient than fetch to localhost)
    console.log(`🔌 [Action] Calling DocumentProcessorLightRAG directly`);

    const processor = new DocumentProcessorLightRAG();
    await processor.initialize();

    // Process the document
    const result = await processor.processDocument(
      nodeId,
      fileUrl,
      fileName,
      fileType,
      userId,
      canvasId
    );

    if (!result.success) {
      throw new Error(result.message || 'Processing failed');
    }

    console.log(`✓ Document processed directly: ${result.chunks_created} chunks created`);
    return { success: true };

  } catch (apiError) {
    console.error('Failed to process document:', apiError);
    return {
      success: false,
      error: apiError instanceof Error ? apiError.message : 'Unknown error'
    };
  }
}

export async function startDocumentProcessingBatch(
  nodeId: string,
  fileUrl: string,
  fileName: string,
  fileType: string,
  userId: string,
  canvasId: string
) {
  // Batch processing currently uses the single node processor
  return startDocumentProcessing(nodeId, fileUrl, fileName, fileType, userId, canvasId);
}
