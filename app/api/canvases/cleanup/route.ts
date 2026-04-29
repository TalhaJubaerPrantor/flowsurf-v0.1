import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Cleanup endpoint to permanently delete trashed canvases older than 15 days
 * This should be called periodically (e.g., via cron job or scheduled task)
 */
export async function POST(request: Request) {
  try {
    // Optional: Add API key or auth check for scheduled jobs
    const authHeader = request.headers.get('authorization')
    const expectedToken = process.env.CLEANUP_API_TOKEN
    
    if (expectedToken && authHeader !== `Bearer ${expectedToken}`) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const supabase = await createClient()
    
    // Calculate date 15 days ago
    const fifteenDaysAgo = new Date()
    fifteenDaysAgo.setDate(fifteenDaysAgo.getDate() - 15)
    const cutoffDate = fifteenDaysAgo.toISOString()

    // Permanently delete canvases archived more than 15 days ago
    const { data, error } = await supabase
      .from('canvases')
      .delete()
      .not('archived_at', 'is', null)
      .lt('archived_at', cutoffDate)
      .select('id')

    if (error) {
      console.error('[API /api/canvases/cleanup] Database error:', error)
      return NextResponse.json(
        { success: false, error: 'Failed to cleanup old canvases' },
        { status: 500 }
      )
    }

    const deletedCount = data?.length || 0
    console.log(`[API /api/canvases/cleanup] Permanently deleted ${deletedCount} canvas(es) older than 15 days`)

    return NextResponse.json({
      success: true,
      deletedCount,
      message: `Successfully deleted ${deletedCount} old trashed canvas(es)`
    })
  } catch (error) {
    console.error('[API /api/canvases/cleanup] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}

