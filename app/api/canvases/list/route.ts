import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const startTime = Date.now()
  console.log('[API /api/canvases/list] Request received')

  try {
    const authStart = Date.now()
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    console.log(`[API /api/canvases/list] Auth check: ${Date.now() - authStart}ms`)

    if (authError || !user) {
      console.log('[API /api/canvases/list] Auth failed')
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const queryStart = Date.now()
    const { data: canvases, error } = await supabase
      .from('canvases')
      .select('id, title, updated_at')
      .eq('user_id', user.id)
      .is('archived_at', null)
      .order('updated_at', { ascending: false })
      .limit(100)

    console.log(`[API /api/canvases/list] Database query: ${Date.now() - queryStart}ms`)
    console.log(`[API /api/canvases/list] Total time: ${Date.now() - startTime}ms`)
    console.log(`[API /api/canvases/list] Canvases count: ${canvases?.length || 0}`)

    if (error) {
      console.error('[API /api/canvases/list] Database error:', error)
      return NextResponse.json(
        { success: false, error: 'Failed to fetch canvases' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      canvases: canvases || []
    })
  } catch (error) {
    console.error('[API /api/canvases/list] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
