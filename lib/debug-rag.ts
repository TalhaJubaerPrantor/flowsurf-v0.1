/**
 * DEBUG SCRIPT: Test RAG System Connection
 * 
 * This script will help us debug why the chat node can't read embeddings
 * from connected file nodes.
 */

import { createServiceRoleClient } from '@/lib/supabase/server'

async function debugRAGSystem() {
  console.log('🔍 Starting RAG System Debug...')
  
  const supabase = createServiceRoleClient()
  
  try {
    // 1. Check if document_embeddings table exists and has data
    console.log('\n📊 Step 1: Check document_embeddings table')
    const { data: embeddings, error: embeddingsError } = await supabase
      .from('document_embeddings')
      .select('id, node_id, content, processing_status, created_at')
      .limit(5)
    
    if (embeddingsError) {
      console.error('❌ Error querying document_embeddings:', embeddingsError)
      return
    }
    
    console.log(`✅ Found ${embeddings?.length || 0} embeddings in database`)
    if (embeddings && embeddings.length > 0) {
      console.log('Sample embedding:', {
        id: embeddings[0].id,
        node_id: embeddings[0].node_id,
        processing_status: embeddings[0].processing_status,
        content_preview: embeddings[0].content?.substring(0, 100) + '...'
      })
    }
    
    // 2. Check if match_documents function exists
    console.log('\n🔧 Step 2: Check match_documents function')
    const { data: functions, error: functionsError } = await supabase
      .rpc('match_documents', {
        query_embedding: new Array(1536).fill(0.1), // Dummy embedding
        match_count: 1,
        similarity_threshold: 0.1,
        filter_node_ids: null,
        filter_canvas_id: null, // UUID type
        filter_user_id: null    // UUID type
      })
    
    if (functionsError) {
      console.error('❌ Error calling match_documents function:', functionsError)
      console.log('This means the function either doesn\'t exist or has wrong parameters')
    } else {
      console.log('✅ match_documents function works!')
      console.log(`Found ${functions?.length || 0} results`)
    }
    
    // 3. Check canvas_edges table for connections
    console.log('\n🔗 Step 3: Check canvas connections')
    const { data: edges, error: edgesError } = await supabase
      .from('canvas_edges')
      .select('source_node_id, target_node_id, canvas_id')
      .limit(10)
    
    if (edgesError) {
      console.error('❌ Error querying canvas_edges:', edgesError)
    } else {
      console.log(`✅ Found ${edges?.length || 0} edges in database`)
      if (edges && edges.length > 0) {
        console.log('Sample edge:', edges[0])
      }
    }
    
    // 4. Check canvas_nodes table
    console.log('\n📁 Step 4: Check canvas nodes')
    const { data: nodes, error: nodesError } = await supabase
      .from('canvas_nodes')
      .select('id, node_type, file_name, file_type, node_data')
      .limit(10)
    
    if (nodesError) {
      console.error('❌ Error querying canvas_nodes:', nodesError)
    } else {
      console.log(`✅ Found ${nodes?.length || 0} nodes in database`)
      if (nodes && nodes.length > 0) {
        console.log('Sample nodes:', nodes.map(n => ({
          id: n.id,
          node_type: n.node_type,
          file_name: n.file_name,
          has_file_data: !!n.file_name
        })))
      }
    }
    
    console.log('\n🎯 Debug Summary:')
    console.log(`- Embeddings: ${embeddings?.length || 0}`)
    console.log(`- Edges: ${edges?.length || 0}`)
    console.log(`- Nodes: ${nodes?.length || 0}`)
    console.log(`- match_documents function: ${functionsError ? '❌ BROKEN' : '✅ WORKING'}`)
    
  } catch (error) {
    console.error('💥 Debug script error:', error)
  }
}

// Export for use in API route
export { debugRAGSystem }
