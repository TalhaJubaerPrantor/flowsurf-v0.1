/**
 * DEBUG SCRIPT: Test ChatNode to FileNode Context Flow
 * 
 * This script will help us debug why ChatNode cannot get context from FileNode
 */

import { createServiceRoleClient } from '@/lib/supabase/server'

// NOTE: simplifiedRAGService has been removed. This debug script is deprecated.
async function debugChatFileContext() {
  console.log('🔍 Starting ChatNode-FileNode Context Debug...')
  
  const supabase = createServiceRoleClient()
  
  try {
    // 1. Find a chat node and a file node in the same canvas
    console.log('\n📁 Step 1: Find connected chat and file nodes')
    const { data: nodes, error: nodesError } = await supabase
      .from('canvas_nodes')
      .select('id, node_type, canvas_id, user_id, file_name, file_url, node_data')
      .order('created_at', { ascending: false })
      .limit(20)
    
    if (nodesError) {
      console.error('❌ Error querying nodes:', nodesError)
      return
    }
    
    console.log(`✅ Found ${nodes?.length || 0} total nodes`)
    
    // Find chat and file nodes
    const chatNodes = nodes?.filter(n => n.node_type === 'chat') || []
    const fileNodes = nodes?.filter(n => n.node_type === 'file' && n.file_url) || []
    
    console.log(`📱 Chat nodes: ${chatNodes.length}`)
    console.log(`📄 File nodes with files: ${fileNodes.length}`)
    
    if (chatNodes.length === 0 || fileNodes.length === 0) {
      console.log('❌ Need at least one chat node and one file node to test')
      return
    }
    
    // 2. Check if there are edges connecting chat and file nodes
    console.log('\n🔗 Step 2: Check node connections')
    const { data: edges, error: edgesError } = await supabase
      .from('canvas_edges')
      .select('source_node_id, target_node_id, canvas_id')
      .limit(50)
    
    if (edgesError) {
      console.error('❌ Error querying edges:', edgesError)
    } else {
      console.log(`✅ Found ${edges?.length || 0} total edges`)
      
      // Find connections between chat and file nodes
      const chatFileConnections = edges?.filter(edge => {
        const sourceIsChat = chatNodes.some(chat => chat.id === edge.source_node_id)
        const targetIsFile = fileNodes.some(file => file.id === edge.target_node_id)
        const sourceIsFile = fileNodes.some(file => file.id === edge.source_node_id)
        const targetIsChat = chatNodes.some(chat => chat.id === edge.target_node_id)
        
        return (sourceIsChat && targetIsFile) || (sourceIsFile && targetIsChat)
      }) || []
      
      console.log(`🔗 Chat-File connections: ${chatFileConnections.length}`)
      if (chatFileConnections.length > 0) {
        console.log('Sample connection:', chatFileConnections[0])
      }
    }
    
    // 3. Test the connected-files API endpoint
    console.log('\n🌐 Step 3: Test connected-files API')
    if (chatNodes.length > 0) {
      const testChatNode = chatNodes[0]
      const userId = testChatNode.user_id
      const canvasId = testChatNode.canvas_id
      
      console.log(`Testing with chat node: ${testChatNode.id}`)
      console.log(`User ID: ${userId}, Canvas ID: ${canvasId}`)
      
      try {
        const response = await fetch(`http://localhost:3000/api/connected-files/${testChatNode.id}?user_id=${userId}&canvas_id=${canvasId}`)
        
        if (response.ok) {
          const data = await response.json()
          console.log('✅ Connected-files API works!')
          console.log(`📁 Connected files: ${data.connected_files?.length || 0}`)
          if (data.connected_files && data.connected_files.length > 0) {
            console.log('Sample connected file:', data.connected_files[0])
          }
        } else {
          const errorText = await response.text()
          console.error('❌ Connected-files API failed:', response.status, errorText)
        }
      } catch (error) {
        console.error('❌ Connected-files API error:', error)
      }
    }
    
    // 4. Test RAG service directly
    console.log('\n🧠 Step 4: Test RAG service directly')
    console.log('⚠️ simplifiedRAGService has been removed - this test is deprecated')
    if (chatNodes.length > 0 && fileNodes.length > 0) {
      // Variables intentionally unused - deprecated test code
      void chatNodes[0]
      
      try {
        console.log('❌ RAG service getConnectedFiles is no longer available')
        void ([] as unknown[])
        
        console.log('📁 Connected files via RAG: 0 (service deprecated)')
        
        // Test a simple query
        console.log('\n🔍 RAG query test - deprecated')
        console.log('❌ RAG service queryWithContext is no longer available')
        
        void 0
        // queryGenerator is no longer available - service removed
        console.log('⚠️ This debug script is no longer functional')
        
      } catch (error) {
        console.error('❌ RAG service error:', error)
      }
    }
    
    console.log('\n🎯 Debug Summary:')
    console.log(`- Total nodes: ${nodes?.length || 0}`)
    console.log(`- Chat nodes: ${chatNodes.length}`)
    console.log(`- File nodes with files: ${fileNodes.length}`)
    console.log(`- Total edges: ${edges?.length || 0}`)
    
  } catch (error) {
    console.error('💥 Debug script error:', error)
  }
}

// Export for use in API route
export { debugChatFileContext }
