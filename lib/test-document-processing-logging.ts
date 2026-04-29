/**
 * TEST SCRIPT: Document Processing with Enhanced Logging
 * 
 * This script will help you see the detailed parsing output
 * when a file is uploaded and processed
 */

import { createServiceRoleClient } from '@/lib/supabase/server'
import { DocumentProcessor } from '@/lib/services/document-processor'

async function testDocumentProcessingLogging() {
  console.log('🔍 Testing Document Processing with Enhanced Logging...')
  
  const supabase = createServiceRoleClient()
  
  try {
    // 1. Find a file node with an uploaded file
    console.log('\n📁 Step 1: Find file node with uploaded file')
    const { data: fileNodes, error: fileNodesError } = await supabase
      .from('canvas_nodes')
      .select('id, file_name, file_url, file_type, canvas_id, user_id')
      .eq('node_type', 'file')
      .not('file_url', 'is', null)
      .limit(1)
    
    if (fileNodesError || !fileNodes || fileNodes.length === 0) {
      console.error('❌ No file nodes with uploaded files found:', fileNodesError)
      return
    }
    
    const fileNode = fileNodes[0]
    console.log('✅ Found file node:', {
      id: fileNode.id,
      file_name: fileNode.file_name,
      file_type: fileNode.file_type,
      has_file_url: !!fileNode.file_url
    })
    
    // 2. Check if file already has embeddings
    console.log('\n📊 Step 2: Check existing embeddings')
    const { data: existingEmbeddings, error: embeddingsError } = await supabase
      .from('document_embeddings')
      .select('id, content, created_at')
      .eq('node_id', fileNode.id)
      .limit(3)
    
    if (embeddingsError) {
      console.error('❌ Error checking embeddings:', embeddingsError)
    } else {
      console.log(`✅ Found ${existingEmbeddings?.length || 0} existing embeddings`)
      if (existingEmbeddings && existingEmbeddings.length > 0) {
        console.log('Sample existing embedding:', {
          id: existingEmbeddings[0].id,
          content_preview: existingEmbeddings[0].content.substring(0, 100) + '...',
          created_at: existingEmbeddings[0].created_at
        })
      }
    }
    
    // 3. Process the document with enhanced logging
    console.log('\n🔄 Step 3: Process document with enhanced logging')
    console.log('=' .repeat(80))
    console.log('STARTING DOCUMENT PROCESSING WITH DETAILED LOGGING')
    console.log('=' .repeat(80))
    
    const processor = new DocumentProcessor()
    await processor.initialize()
    
    try {
      const result = await processor.processDocument(
        fileNode.id,
        fileNode.file_url,
        fileNode.file_name,
        fileNode.file_type,
        fileNode.user_id,
        fileNode.canvas_id
      )
      
      console.log('=' .repeat(80))
      console.log('DOCUMENT PROCESSING COMPLETED SUCCESSFULLY!')
      console.log('=' .repeat(80))
      console.log('Final Result:', result)
      
    } catch (processingError) {
      console.error('❌ Document processing failed:', processingError)
    }
    
    // 4. Show final embeddings
    console.log('\n📊 Step 4: Check final embeddings')
    const { data: finalEmbeddings, error: finalEmbeddingsError } = await supabase
      .from('document_embeddings')
      .select('id, content, created_at')
      .eq('node_id', fileNode.id)
      .order('created_at', { ascending: false })
      .limit(5)
    
    if (finalEmbeddingsError) {
      console.error('❌ Error checking final embeddings:', finalEmbeddingsError)
    } else {
      console.log(`✅ Final embeddings count: ${finalEmbeddings?.length || 0}`)
      if (finalEmbeddings && finalEmbeddings.length > 0) {
        console.log('Latest embeddings:')
        finalEmbeddings.forEach((embedding, index) => {
          console.log(`   ${index + 1}. ${embedding.content.substring(0, 150)}...`)
        })
      }
    }
    
  } catch (error) {
    console.error('💥 Test script error:', error)
  }
}

export { testDocumentProcessingLogging }
