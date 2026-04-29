/**
 * DEBUG SCRIPT: Re-sync All Existing Edges
 */

import { createServiceRoleClient } from '@/lib/supabase/server'
import { syncEdgesToDatabase } from '@/lib/actions/canvas-nodes'

async function resyncAllEdges() {
  console.log('🔍 Re-syncing All Existing Edges...')
  
  const supabase = createServiceRoleClient()
  
  try {
    // 1. Get all canvases with content
    console.log('\n📁 Step 1: Get all canvases with content')
    const { data: canvases, error: canvasesError } = await supabase
      .from('canvases')
      .select('id, title, content, user_id')
      .not('content', 'is', null)
    
    if (canvasesError) {
      console.error('❌ Error querying canvases:', canvasesError)
      return
    }
    
    console.log(`✅ Found ${canvases?.length || 0} canvases with content`)
    
    let totalSynced = 0
    let totalErrors = 0
    
    // 2. Process each canvas
    for (const canvas of canvases || []) {
      if (!canvas.content || !canvas.content.edges || !Array.isArray(canvas.content.edges)) {
        continue
      }
      
      console.log(`\n🔄 Processing canvas: ${canvas.title} (${canvas.id})`)
      console.log(`Edges in JSONB: ${canvas.content.edges.length}`)
      
      // Check current edges in relational table
      const { data: currentEdges, error: currentEdgesError } = await supabase
        .from('canvas_edges')
        .select('id')
        .eq('canvas_id', canvas.id)
      
      if (currentEdgesError) {
        console.error(`❌ Error querying current edges for canvas ${canvas.id}:`, currentEdgesError)
        continue
      }
      
      console.log(`Current edges in relational table: ${currentEdges?.length || 0}`)
      
      // Sync edges if there's a mismatch
      if (canvas.content.edges.length !== (currentEdges?.length || 0)) {
        console.log(`🔄 Syncing ${canvas.content.edges.length} edges...`)
        
        try {
          await syncEdgesToDatabase(canvas.id, canvas.content.edges, canvas.user_id)
          console.log(`✅ Successfully synced edges for canvas ${canvas.id}`)
          totalSynced++
        } catch (syncError) {
          console.error(`❌ Failed to sync edges for canvas ${canvas.id}:`, syncError)
          totalErrors++
        }
      } else {
        console.log(`✅ Canvas ${canvas.id} already in sync`)
      }
    }
    
    console.log('\n🎯 Re-sync Summary:')
    console.log(`- Canvases processed: ${canvases?.length || 0}`)
    console.log(`- Canvases synced: ${totalSynced}`)
    console.log(`- Errors: ${totalErrors}`)
    
  } catch (error) {
    console.error('💥 Re-sync script error:', error)
  }
}

export { resyncAllEdges }
