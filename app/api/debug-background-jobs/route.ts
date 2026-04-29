import { NextResponse } from 'next/server'
import { debugBackgroundJobs } from '@/lib/debug-background-jobs'

export async function GET() {
  try {
    console.log('🔍 Running Background Job Debug...')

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

    // Run debug
    await debugBackgroundJobs()

    // Restore console
    console.log = originalLog
    console.error = originalError

    return NextResponse.json({
      success: true,
      logs: logs,
      message: 'Background job debug completed - check server logs for details'
    })

  } catch (error) {
    console.error('Background job debug API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Background job debug failed'
    }, { status: 500 })
  }
}
