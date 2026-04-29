/**
 * Next.js API route for document processing
 *
 * This endpoint handles document processing using either:
 * - Docling (when DOCLING_PRIMARY_PARSER=true) - better tables, OCR, open-source
 * - LlamaIndex (fallback or when DOCLING_PRIMARY_PARSER=false)
 */

import { NextRequest, NextResponse } from 'next/server'
import { DocumentProcessorLightRAG } from '@/lib/services/document-processor-lightrag'
import { DocumentProcessRequest, DocumentProcessResponse } from '@/lib/types/document-processing'
import { createClient } from '@/lib/supabase/server';

// Configure longer timeout for document processing (10 minutes)
// This prevents Next.js from killing long-running embedding generation
export const maxDuration = 600; // 10 minutes in seconds

// CRITICAL: Force Node.js runtime (not Edge) for compatibility
// Edge runtime doesn't support some document processing libraries
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic'; // Prevent static optimization

// Global processor instances (reused across requests)
let lightRagProcessor: DocumentProcessorLightRAG | null = null

async function getDocumentProcessor() {
  // Always use LightRAG processor as primary if available
  // The feature flags are checked inside the services themselves or assumed true for this new architecture

  if (!lightRagProcessor) {
    console.log('🟣 Initializing LightRAG Document Processor...')
    lightRagProcessor = new DocumentProcessorLightRAG()
    await lightRagProcessor.initialize()
  }
  return lightRagProcessor
}

export async function POST(request: NextRequest) {
  // Enhanced logging for debugging production 405 errors
  console.log('🔵 POST /api/process-document called');
  console.log('🔵 Method:', request.method);
  console.log('🔵 URL:', request.url);
  console.log('🔵 Headers:', {
    'content-type': request.headers.get('content-type'),
    'user-agent': request.headers.get('user-agent'),
  });

  try {
    const body: DocumentProcessRequest = await request.json();

    // Validate required fields
    const { node_id, file_url, file_name, file_type, user_id, canvas_id } = body;

    // SECURITY: Verify authentication
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      console.warn(`⚠️ Unauthorized access attempt to process-document`);
      return NextResponse.json({ error: 'Unauthorized: User not authenticated' }, { status: 401 });
    }

    // SECURITY: Verify user identity matches request
    if (user.id !== user_id) {
      console.warn(`⚠️ IDOR attempt caught: User ${user.id} tried to process for ${user_id}`);
      return NextResponse.json(
        { error: 'Forbidden: You can only process documents for your own account' },
        { status: 403 }
      );
    }

    if (!node_id || !file_url || !file_name || !file_type || !user_id || !canvas_id) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    console.log(`📄 Processing document for node ${node_id}: ${file_name}`)
    console.log(`🔧 Using LightRAG processor`)

    // Get processor instance
    const processor = await getDocumentProcessor();

    // Process the document
    const result = await processor.processDocument(
      node_id,
      file_url,
      file_name,
      file_type,
      user_id,
      canvas_id,
      body.is_low_cost_mode
    );

    const response: DocumentProcessResponse = {
      success: true,
      node_id: result.node_id,
      chunks_created: result.chunks_created,
      pages_processed: result.pages_processed,
      processing_time: result.processing_time,
      message: result.message,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error processing document:', error);

    const errorResponse = {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Failed to process document',
    };

    return NextResponse.json(errorResponse, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    message: 'Document processing endpoint',
    method: 'POST',
    required_fields: ['node_id', 'file_url', 'file_name', 'file_type', 'user_id', 'canvas_id'],
  });
}

// Add OPTIONS handler for CORS preflight requests
export async function OPTIONS() {
  console.log('🔵 OPTIONS /api/process-document called');

  return new NextResponse(null, {
    status: 204,
    headers: {
      Allow: 'GET, POST, OPTIONS',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400', // 24 hours
    },
  });
}
