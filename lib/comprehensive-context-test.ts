// /**
//  * DEBUG SCRIPT: Comprehensive ChatNode-FileNode Context Test
//  */

// import { createServiceRoleClient } from '@/lib/supabase/server'
// simplifiedRAGService has been removed from codebase

// async function comprehensiveContextTest() {
//   console.log('🔍 Starting Comprehensive ChatNode-FileNode Context Test...')

//   const supabase = createServiceRoleClient()

//   try {
//     // 1. Find a chat node with connected file nodes
//     console.log('\n📱 Step 1: Find chat node with connected file nodes')
//     const { data: chatNodes, error: chatNodesError } = await supabase
//       .from('canvas_nodes')
//       .select('id, node_type, canvas_id, user_id')
//       .eq('node_type', 'chat')
//       .limit(5)

//     if (chatNodesError || !chatNodes || chatNodes.length === 0) {
//       console.error('❌ No chat nodes found:', chatNodesError)
//       return
//     }

//     console.log(`✅ Found ${chatNodes.length} chat nodes`)

//     // Find chat node with connected file nodes
//     let chatNodeWithFiles = null
//     for (const chatNode of chatNodes) {
//       // Get edges connected to this chat node
//       const { data: edges, error: edgesError } = await supabase
//         .from('canvas_edges')
//         .select('source_node_id, target_node_id')
//         .eq('canvas_id', chatNode.canvas_id)
//         .or(`source_node_id.eq.${chatNode.id},target_node_id.eq.${chatNode.id}`)

//       if (edgesError || !edges || edges.length === 0) continue

//       // Get connected nodes
//       const connectedNodeIds = new Set<string>()
//       edges.forEach(edge => {
//         if (edge.source_node_id !== chatNode.id) connectedNodeIds.add(edge.source_node_id)
//         if (edge.target_node_id !== chatNode.id) connectedNodeIds.add(edge.target_node_id)
//       })

//       if (connectedNodeIds.size === 0) continue

//       // Check if any connected nodes are file nodes with files
//       const { data: connectedNodes, error: connectedNodesError } = await supabase
//         .from('canvas_nodes')
//         .select('id, node_type, file_name, file_url')
//         .eq('canvas_id', chatNode.canvas_id)
//         .in('id', Array.from(connectedNodeIds))
//         .eq('node_type', 'file')
//         .not('file_url', 'is', null)

//       if (connectedNodesError || !connectedNodes || connectedNodes.length === 0) continue

//       chatNodeWithFiles = {
//         chatNode,
//         connectedFileNodes: connectedNodes,
//         edges
//       }
//       break
//     }

//     if (!chatNodeWithFiles) {
//       console.log('❌ No chat node found with connected file nodes')
//       return
//     }

//     console.log('✅ Found chat node with connected file nodes:')
//     console.log('Chat node:', chatNodeWithFiles.chatNode.id)
//     console.log('Connected file nodes:', chatNodeWithFiles.connectedFileNodes.length)
//     console.log('Sample file node:', chatNodeWithFiles.connectedFileNodes[0])

//     // 2. Check if file nodes have embeddings
//     console.log('\n📊 Step 2: Check embeddings for connected file nodes')
//     const fileNodeIds = chatNodeWithFiles.connectedFileNodes.map(f => f.id)
//     const { data: embeddings, error: embeddingsError } = await supabase
//       .from('document_embeddings')
//       .select('node_id, processing_status, created_at')
//       .in('node_id', fileNodeIds)

//     if (embeddingsError) {
//       console.error('❌ Error querying embeddings:', embeddingsError)
//     } else {
//       console.log(`✅ Found ${embeddings?.length || 0} embeddings for connected file nodes`)
//       if (embeddings && embeddings.length > 0) {
//         console.log('Sample embedding:', embeddings[0])
//       }
//     }

//     // 3. Test RAG service getConnectedDocuments method - DEPRECATED
//     console.log('\n🧠 Step 3: Test RAG service getConnectedDocuments (DEPRECATED)')
//     console.log('⚠️ simplifiedRAGService has been removed from codebase')
//     // const connectedDocuments = await null  // DEPRECATED

//     // 4. Test the connected-files API
//     console.log('\n🌐 Step 4: Test connected-files API')
//     try {
//       const response = await fetch(`http://localhost:3000/api/connected-files/${chatNodeWithFiles.chatNode.id}?user_id=${chatNodeWithFiles.chatNode.user_id}&canvas_id=${chatNodeWithFiles.chatNode.canvas_id}`)

//       if (response.ok) {
//         const data = await response.json()
//         console.log('✅ Connected-files API works!')
//         console.log(`📁 Connected files: ${data.connected_files?.length || 0}`)
//         if (data.connected_files && data.connected_files.length > 0) {
//           console.log('Sample connected file:', data.connected_files[0])
//         }
//       } else {
//         const errorText = await response.text()
//         console.error('❌ Connected-files API failed:', response.status, errorText)
//       }
//     } catch (error) {
//       console.error('❌ Connected-files API error:', error)
//     }

//     // 5. Test a simple RAG query - DEPRECATED
//     console.log('\n🔍 Step 5: Test RAG query (DEPRECATED)')
//     console.log('⚠️ simplifiedRAGService.queryWithContext has been removed')
//     // const queryGenerator = null  // DEPRECATED

//       let chunkCount = 0
//       for await (const chunk of queryGenerator) {
//         chunkCount++
//         if (chunkCount <= 2) { // Show first 2 chunks
//           console.log(`Chunk ${chunkCount}:`, chunk)
//         }
//         if (chunkCount >= 3) break // Limit output
//       }

//       console.log(`✅ RAG query completed! Processed ${chunkCount} chunks`)

//     } catch (error) {
//       console.error('❌ RAG query failed:', error)
//     }

//     console.log('\n🎯 Test Summary:')
//     console.log(`- Chat node: ${chatNodeWithFiles.chatNode.id}`)
//     console.log(`- Connected file nodes: ${chatNodeWithFiles.connectedFileNodes.length}`)
//     console.log(`- Embeddings found: ${embeddings?.length || 0}`)

//   } catch (error) {
//     console.error('💥 Comprehensive test error:', error)
//   }
// }

// export { comprehensiveContextTest }
export { }
