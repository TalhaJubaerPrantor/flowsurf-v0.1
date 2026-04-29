import { NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/server'

export async function POST() {
  try {
    const supabase = createServiceRoleClient()

    // Test the match_documents function with a dummy embedding
    const dummyEmbedding = new Array(1536).fill(0.1)

    console.log('🧪 Testing match_documents function...')

    const { data, error } = await supabase
      .rpc('match_documents', {
        query_embedding: dummyEmbedding,
        match_count: 5,
        similarity_threshold: 0.0, // Very low threshold to get any results
        filter_node_ids: null,
        filter_canvas_id: null, // Will be passed as null (no UUID conversion needed)
        filter_user_id: null   // Will be passed as null (no UUID conversion needed)
      })

    if (error) {
      console.error('❌ match_documents function error:', error)
      return NextResponse.json({
        success: false,
        error: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        message: 'match_documents function failed'
      }, { status: 500 })
    }

    console.log('✅ match_documents function works!')
    console.log(`Found ${data?.length || 0} results`)

    return NextResponse.json({
      success: true,
      results: data,
      count: data?.length || 0,
      message: 'match_documents function is working correctly'
    })

  } catch (error) {
    console.error('Test API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Test failed'
    }, { status: 500 })
  }
}
