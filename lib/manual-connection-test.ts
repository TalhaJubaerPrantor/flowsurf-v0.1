// /**
//  * DEBUG SCRIPT: Manual Connection Test
//  */

// import { createServiceRoleClient } from '@/lib/supabase/server'

// async function manualConnectionTest() {
//   console.log('🔍 Starting Manual Connection Test...')

//   const supabase = createServiceRoleClient()

//   try {
//     // 1. Get a chat node and a file node from the same canvas
//     console.log('\n📱 Step 1: Get chat and file nodes from same canvas')
//     const { data: nodes, error: nodesError } = await supabase
//       .from('canvas_nodes')
//       .select('id, node_type, canvas_id, user_id, file_name, file_url')
//       .order('created_at', { ascending: false })
//       .limit(20)

//     if (nodesError) {
//       console.error('❌ Error querying nodes:', nodesError)
//       return
//     }

//     console.log(`✅ Found ${nodes?.length || 0} total nodes`)

//     // Group nodes by canvas
//     const nodesByCanvas = new Map<string, typeof nodes>()
//     nodes?.forEach(node => {
//       if (!nodesByCanvas.has(node.canvas_id)) {
//         nodesByCanvas.set(node.canvas_id, [])
//       }
//       nodesByCanvas.get(node.canvas_id)!.push(node)
//     })

//     console.log(`📁 Found ${nodesByCanvas.size} canvases with nodes`)

//     // Find a canvas with both chat and file nodes
//     let testCanvas = null
//     for (const [canvasId, canvasNodes] of nodesByCanvas) {
//       const chatNodes = canvasNodes.filter(n => n.node_type === 'chat')
//       const fileNodes = canvasNodes.filter(n => n.node_type === 'file' && n.file_url)

//       if (chatNodes.length > 0 && fileNodes.length > 0) {
//         testCanvas = {
//           canvasId,
//           chatNodes,
//           fileNodes,
//           allNodes: canvasNodes
//         }
//         break
//       }
//     }

//     if (!testCanvas) {
//       console.log('❌ No canvas found with both chat and file nodes')
//       return
//     }

//     console.log('✅ Found test canvas:')
//     console.log(`Canvas ID: ${testCanvas.canvasId}`)
//     console.log(`Chat nodes: ${testCanvas.chatNodes.length}`)
//     console.log(`File nodes: ${testCanvas.fileNodes.length}`)
//     console.log('Sample chat node:', testCanvas.chatNodes[0])
//     console.log('Sample file node:', testCanvas.fileNodes[0])

//     // 2. Check existing edges in this canvas
//     console.log('\n🔗 Step 2: Check existing edges in test canvas')
//     const { data: existingEdges, error: existingEdgesError } = await supabase
//       .from('canvas_edges')
//       .select('id, source_node_id, target_node_id, canvas_id, user_id')
//       .eq('canvas_id', testCanvas.canvasId)

//     if (existingEdgesError) {
//       console.error('❌ Error querying existing edges:', existingEdgesError)
//     } else {
//       console.log(`✅ Found ${existingEdges?.length || 0} existing edges`)
//       if (existingEdges && existingEdges.length > 0) {
//         console.log('Sample existing edge:', existingEdges[0])
//       }
//     }

//     // 3. Create a manual connection between chat and file node
//     console.log('\n🔧 Step 3: Create manual connection')
//     const chatNode = testCanvas.chatNodes[0]
//     const fileNode = testCanvas.fileNodes[0]

//     const newEdge = {
//       id: `manual-test-${Date.now()}`,
//       canvas_id: testCanvas.canvasId,
//       user_id: chatNode.user_id,
//       source_node_id: chatNode.id,
//       target_node_id: fileNode.id,
//       source_handle: 'connection',
//       target_handle: 'connection',
//       edge_type: 'default',
//       edge_data: {}
//     }

//     const { data: insertedEdge, error: insertError } = await supabase
//       .from('canvas_edges')
//       .insert(newEdge)
//       .select()
//       .single()

//     if (insertError) {
//       console.error('❌ Error creating manual edge:', insertError)
//     } else {
//       console.log('✅ Manual edge created successfully:', insertedEdge)
//     }

//     // 4. Test RAG service with the new connection - DEPRECATED
//     console.log('\n🧠 Step 4: Test RAG service with new connection (DEPRECATED)')
//     console.log('⚠️ simplifiedRAGService has been removed from codebase')
//     // const { simplifiedRAGService } = await import('@/lib/services/intelligent-rag-service-SIMPLIFIED')

//     try {
//       // simplifiedRAGService has been removed - use new unified pipeline
//       const connectedDocuments = await null  // DEPRECATED

//       console.log(`✅ RAG service found ${connectedDocuments.length} connected documents`)
//       if (connectedDocuments.length > 0) {
//         console.log('Sample connected document:', connectedDocuments[0])
//       }
//     } catch (error) {
//       console.error('❌ RAG service getConnectedDocuments failed:', error)
//     }

//     // 5. Test connected-files API
//     console.log('\n🌐 Step 5: Test connected-files API')
//     try {
//       const response = await fetch(`http://localhost:3000/api/connected-files/${chatNode.id}?user_id=${chatNode.user_id}&canvas_id=${testCanvas.canvasId}`)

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

//     // 6. Check if file node has embeddings
//     console.log('\n📊 Step 6: Check embeddings for file node')
//     const { data: embeddings, error: embeddingsError } = await supabase
//       .from('document_embeddings')
//       .select('node_id, processing_status, created_at')
//       .eq('node_id', fileNode.id)

//     if (embeddingsError) {
//       console.error('❌ Error querying embeddings:', embeddingsError)
//     } else {
//       console.log(`✅ Found ${embeddings?.length || 0} embeddings for file node`)
//       if (embeddings && embeddings.length > 0) {
//         console.log('Sample embedding:', embeddings[0])
//       } else {
//         console.log('❌ File node has no embeddings - this is why ChatNode cannot get context!')
//       }
//     }

//     console.log('\n🎯 Manual Test Summary:')
//     console.log(`- Chat node: ${chatNode.id}`)
//     console.log(`- File node: ${fileNode.id}`)
//     console.log(`- Manual edge created: ${insertedEdge ? 'YES' : 'NO'}`)
//     console.log(`- Embeddings for file node: ${embeddings?.length || 0}`)

//   } catch (error) {
//     console.error('💥 Manual test error:', error)
//   }
// }

// export { manualConnectionTest }
export { }
