import { NextResponse } from 'next/server'
import { testEdgeSync } from '@/lib/test-edge-sync'

export async function POST() {
  try {
    console.log('🔍 Testing Edge Sync Process...')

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

    // Run test
    await testEdgeSync()

    // Restore console
    console.log = originalLog
    console.error = originalError

    return NextResponse.json({
      success: true,
      logs: logs,
      message: 'Edge sync test completed - check server logs for details'
    })

  } catch (error) {
    console.error('Edge sync test API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Edge sync test failed'
    }, { status: 500 })
  }
}
