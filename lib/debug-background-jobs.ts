/**
 * DEBUG SCRIPT: Test Background Job Processing
 * 
 * This script will help us debug why background job processing isn't working
 */

import { createServiceRoleClient } from '@/lib/supabase/server'
// import { triggerDocumentProcessingStream } from '@/lib/inngest/client'

async function debugBackgroundJobs() {
  console.log('🔍 Starting Background Job Debug...')

  const supabase = createServiceRoleClient()

  try {
    // 1. Check if we have any file nodes with uploaded files
    console.log('\n📁 Step 1: Check file nodes with uploaded files')
    const { data: fileNodes, error: fileNodesError } = await supabase
      .from('canvas_nodes')
      .select('id, file_name, file_url, node_data')
      .eq('node_type', 'file')
      .not('file_url', 'is', null)
      .limit(5)

    if (fileNodesError) {
      console.error('❌ Error querying file nodes:', fileNodesError)
      return
    }

    console.log(`✅ Found ${fileNodes?.length || 0} file nodes with uploaded files`)
    if (fileNodes && fileNodes.length > 0) {
      console.log('Sample file node:', {
        id: fileNodes[0].id,
        file_name: fileNodes[0].file_name,
        has_file_url: !!fileNodes[0].file_url,
        processing_status: fileNodes[0].node_data?.processingStatus
      })
    }

    // 2. Check if we have any embeddings for these files
    console.log('\n📊 Step 2: Check embeddings for file nodes')
    let embeddingsCount = 0
    if (fileNodes && fileNodes.length > 0) {
      const nodeIds = fileNodes.map(n => n.id)
      const { data: embeddings, error: embeddingsError } = await supabase
        .from('document_embeddings')
        .select('node_id, processing_status, created_at')
        .in('node_id', nodeIds)

      if (embeddingsError) {
        console.error('❌ Error querying embeddings:', embeddingsError)
      } else {
        embeddingsCount = embeddings?.length || 0
        console.log(`✅ Found ${embeddingsCount} embeddings for file nodes`)
        if (embeddings && embeddings.length > 0) {
          console.log('Sample embedding:', {
            node_id: embeddings[0].node_id,
            processing_status: embeddings[0].processing_status,
            created_at: embeddings[0].created_at
          })
        }
      }
    }

    // 3. Inngest trigger test removed (now using direct API)
    console.log('\n⚡ Step 3: Inngest trigger test (SKIPPED - moved to direct API)')
    /*
    if (fileNodes && fileNodes.length > 0) {
      const testNode = fileNodes[0]
      try {
        await triggerDocumentProcessingStream(
          testNode.id,
          testNode.file_url || '',
          testNode.file_name || 'test.pdf',
          'application/pdf',
          'test-user-id',
          'test-canvas-id'
        )
        console.log('✅ Inngest trigger succeeded')
      } catch (error) {
        console.error('❌ Inngest trigger failed:', error)
        console.log('This means the Inngest dev server is not running')
      }
    }
    */

    // 4. Check environment variables
    console.log('\n🔧 Step 4: Check environment variables')
    console.log('INNGEST_EVENT_KEY:', process.env.INNGEST_EVENT_KEY || 'NOT SET')
    console.log('NODE_ENV:', process.env.NODE_ENV || 'NOT SET')
    console.log('NEXT_PUBLIC_APP_URL:', process.env.NEXT_PUBLIC_APP_URL || 'NOT SET')

    console.log('\n🎯 Debug Summary:')
    console.log(`- File nodes with files: ${fileNodes?.length || 0}`)
    console.log(`- Embeddings found: ${embeddingsCount}`)
    console.log(`- Inngest dev server: ${process.env.INNGEST_EVENT_KEY ? 'CONFIGURED' : 'NOT CONFIGURED'}`)

  } catch (error) {
    console.error('💥 Debug script error:', error)
  }
}

// Export for use in API route
export { debugBackgroundJobs }
