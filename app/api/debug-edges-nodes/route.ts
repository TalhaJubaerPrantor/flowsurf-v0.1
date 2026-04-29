import { NextResponse } from 'next/server'
import { debugEdgesAndNodes } from '@/lib/debug-edges-nodes'

export async function GET() {
  try {
    console.log('🔍 Running Detailed Edge and Node Analysis...')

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
    await debugEdgesAndNodes()

    // Restore console
    console.log = originalLog
    console.error = originalError

    return NextResponse.json({
      success: true,
      logs: logs,
      message: 'Detailed edge and node analysis completed - check server logs for details'
    })

  } catch (error) {
    console.error('Detailed edge and node analysis API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Detailed edge and node analysis failed'
    }, { status: 500 })
  }
}
