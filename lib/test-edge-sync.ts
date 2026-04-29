/**
 * DEBUG SCRIPT: Test Edge Sync Process
 */

import { createServiceRoleClient } from '@/lib/supabase/server'
import { syncEdgesToDatabase } from '@/lib/actions/canvas-nodes'

async function testEdgeSync() {
  console.log('🔍 Testing Edge Sync Process...')

  const supabase = createServiceRoleClient()

  try {
    // 1. Get a canvas with edges in JSONB content
    console.log('\n📁 Step 1: Find canvas with edges in JSONB')
    const { data: canvases, error: canvasesError } = await supabase
      .from('canvases')
      .select('id, title, content, user_id')
      .not('content', 'is', null)
      .limit(5)

    if (canvasesError) {
      console.error('❌ Error querying canvases:', canvasesError)
      return
    }

    console.log(`✅ Found ${canvases?.length || 0} canvases with content`)

    let canvasWithEdges = null
    for (const canvas of canvases || []) {
      if (canvas.content && canvas.content.edges && Array.isArray(canvas.content.edges) && canvas.content.edges.length > 0) {
        canvasWithEdges = canvas
        break
      }
    }

    if (!canvasWithEdges) {
      console.log('❌ No canvas found with edges in JSONB content')
      return
    }

    console.log('Canvas with edges:', {
      id: canvasWithEdges.id,
      title: canvasWithEdges.title,
      edges_count: canvasWithEdges.content.edges.length,
      user_id: canvasWithEdges.user_id
    })

    // 2. Check current edges in relational table
    console.log('\n🔗 Step 2: Check current edges in relational table')
    const { data: currentEdges, error: currentEdgesError } = await supabase
      .from('canvas_edges')
      .select('id, source_node_id, target_node_id, canvas_id, user_id')
      .eq('canvas_id', canvasWithEdges.id)

    if (currentEdgesError) {
      console.error('❌ Error querying current edges:', currentEdgesError)
    } else {
      console.log(`✅ Current edges in relational table: ${currentEdges?.length || 0}`)
      if (currentEdges && currentEdges.length > 0) {
        console.log('Sample current edge:', currentEdges[0])
      }
    }

    // 3. Test the sync function
    console.log('\n🔄 Step 3: Test syncEdgesToDatabase function')
    try {
      await syncEdgesToDatabase(canvasWithEdges.id, canvasWithEdges.content.edges, canvasWithEdges.user_id)
      console.log('✅ syncEdgesToDatabase completed successfully')
    } catch (syncError) {
      console.error('❌ syncEdgesToDatabase failed:', syncError)
    }

    // 4. Check edges after sync
    console.log('\n🔍 Step 4: Check edges after sync')
    const { data: edgesAfterSync, error: edgesAfterSyncError } = await supabase
      .from('canvas_edges')
      .select('id, source_node_id, target_node_id, canvas_id, user_id')
      .eq('canvas_id', canvasWithEdges.id)

    if (edgesAfterSyncError) {
      console.error('❌ Error querying edges after sync:', edgesAfterSyncError)
    } else {
      console.log(`✅ Edges after sync: ${edgesAfterSync?.length || 0}`)
      if (edgesAfterSync && edgesAfterSync.length > 0) {
        console.log('Sample edge after sync:', edgesAfterSync[0])
      }
    }

    // 5. Compare JSONB edges vs relational edges
    console.log('\n📊 Step 5: Compare JSONB vs Relational edges')
    const jsonbEdges = canvasWithEdges.content.edges
    const relationalEdges = edgesAfterSync || []

    console.log(`JSONB edges: ${jsonbEdges.length}`)
    console.log(`Relational edges: ${relationalEdges.length}`)

    if (jsonbEdges.length !== relationalEdges.length) {
      console.log('❌ MISMATCH: JSONB and relational edge counts differ!')
      console.log('JSONB edge IDs:', jsonbEdges.map((e: Record<string, unknown>) => e.id))
      console.log('Relational edge IDs:', relationalEdges.map((e: Record<string, unknown>) => e.id))
    } else {
      console.log('✅ Edge counts match between JSONB and relational storage')
    }

  } catch (error) {
    console.error('💥 Test script error:', error)
  }
}

export { testEdgeSync }
