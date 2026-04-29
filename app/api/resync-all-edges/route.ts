import { NextResponse } from 'next/server'
import { resyncAllEdges } from '@/lib/resync-all-edges'

export async function POST() {
  try {
    console.log('🔍 Re-syncing All Existing Edges...')

    // Capture console output
    const originalLog = console.log
    const originalError = console.error
    const logs: string[] = []

    console.log = (...args) => {
      logs.push(args.join(' '))
      originalLog(...args)
    }

    console.error = (...args) => {
      logs.push('ERROR: ' + args.join(' '))
      originalError(...args)
    }

    // Run re-sync
    await resyncAllEdges()

    // Restore console
    console.log = originalLog
    console.error = originalError

    return NextResponse.json({
      success: true,
      logs: logs,
      message: 'Re-sync completed - check server logs for details'
    })

  } catch (error) {
    console.error('Re-sync API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Re-sync failed'
    }, { status: 500 })
  }
}
