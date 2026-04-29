/**
 * DEBUG SCRIPT: Detailed Edge and Node Analysis
 */

import { createServiceRoleClient } from '@/lib/supabase/server'

async function debugEdgesAndNodes() {
  console.log('🔍 Starting Detailed Edge and Node Analysis...')
  
  const supabase = createServiceRoleClient()
  
  try {
    // 1. Get a specific chat node and its details
    console.log('\n📱 Step 1: Get specific chat node details')
    const { data: chatNodes, error: chatError } = await supabase
      .from('canvas_nodes')
      .select('id, node_type, canvas_id, user_id, node_data')
      .eq('node_type', 'chat')
      .limit(1)
    
    if (chatError || !chatNodes || chatNodes.length === 0) {
      console.error('❌ No chat nodes found:', chatError)
      return
    }
    
    const chatNode = chatNodes[0]
    console.log('Chat node details:', {
      id: chatNode.id,
      canvas_id: chatNode.canvas_id,
      user_id: chatNode.user_id
    })
    
    // 2. Get edges for this specific chat node
    console.log('\n🔗 Step 2: Get edges for this chat node')
    const { data: edges, error: edgesError } = await supabase
      .from('canvas_edges')
      .select('id, source_node_id, target_node_id, canvas_id, user_id')
      .eq('canvas_id', chatNode.canvas_id)
      .or(`source_node_id.eq.${chatNode.id},target_node_id.eq.${chatNode.id}`)
    
    if (edgesError) {
      console.error('❌ Error querying edges:', edgesError)
    } else {
      console.log(`✅ Found ${edges?.length || 0} edges for chat node`)
      if (edges && edges.length > 0) {
        console.log('Sample edge:', edges[0])
        
        // Check if user_id matches
        const userMatches = edges.filter(edge => edge.user_id === chatNode.user_id)
        console.log(`🔍 Edges with matching user_id: ${userMatches.length}/${edges.length}`)
        
        if (userMatches.length === 0) {
          console.log('❌ NO EDGES HAVE MATCHING USER_ID!')
          console.log('Chat node user_id:', chatNode.user_id)
          console.log('Edge user_ids:', edges.map(e => e.user_id))
        }
      }
    }
    
    // 3. Get all nodes in the same canvas
    console.log('\n📁 Step 3: Get all nodes in the same canvas')
    const { data: allNodes, error: allNodesError } = await supabase
      .from('canvas_nodes')
      .select('id, node_type, canvas_id, user_id, file_name, file_url')
      .eq('canvas_id', chatNode.canvas_id)
    
    if (allNodesError) {
      console.error('❌ Error querying all nodes:', allNodesError)
    } else {
      console.log(`✅ Found ${allNodes?.length || 0} total nodes in canvas`)
      
      const fileNodes = allNodes?.filter(n => n.node_type === 'file' && n.file_url) || []
      console.log(`📄 File nodes with files: ${fileNodes.length}`)
      
      if (fileNodes.length > 0) {
        console.log('Sample file node:', fileNodes[0])
      }
    }
    
    // 4. Test the exact query from getConnectedDocuments
    console.log('\n🧪 Step 4: Test exact getConnectedDocuments query')
    const { data: testEdges, error: testEdgesError } = await supabase
      .from('canvas_edges')
      .select('source_node_id, target_node_id')
      .eq('canvas_id', chatNode.canvas_id)
      .eq('user_id', chatNode.user_id)  // This is the problematic line
      .or(`source_node_id.eq.${chatNode.id},target_node_id.eq.${chatNode.id}`)
    
    if (testEdgesError) {
      console.error('❌ Test edges query error:', testEdgesError)
    } else {
      console.log(`✅ Test query found ${testEdges?.length || 0} edges`)
      if (testEdges && testEdges.length > 0) {
        console.log('Test edge:', testEdges[0])
      }
    }
    
    // 5. Test without user_id filter
    console.log('\n🧪 Step 5: Test without user_id filter')
    const { data: testEdgesNoUser, error: testEdgesNoUserError } = await supabase
      .from('canvas_edges')
      .select('source_node_id, target_node_id')
      .eq('canvas_id', chatNode.canvas_id)
      .or(`source_node_id.eq.${chatNode.id},target_node_id.eq.${chatNode.id}`)
    
    if (testEdgesNoUserError) {
      console.error('❌ Test edges (no user filter) query error:', testEdgesNoUserError)
    } else {
      console.log(`✅ Test query (no user filter) found ${testEdgesNoUser?.length || 0} edges`)
      if (testEdgesNoUser && testEdgesNoUser.length > 0) {
        console.log('Test edge (no user filter):', testEdgesNoUser[0])
      }
    }
    
  } catch (error) {
    console.error('💥 Debug script error:', error)
  }
}

export { debugEdgesAndNodes }
