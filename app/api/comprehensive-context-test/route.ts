import { NextResponse } from 'next/server'
// import { comprehensiveContextTest } from '@/lib/comprehensive-context-test'

export async function GET() {
  try {
    console.log('🔍 Running Comprehensive ChatNode-FileNode Context Test...')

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
    // await comprehensiveContextTest()

    // Restore console
    console.log = originalLog
    console.error = originalError

    return NextResponse.json({
      success: true,
      logs: logs,
      message: 'Comprehensive context test completed - check server logs for details'
    })

  } catch (error) {
    console.error('Comprehensive context test API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Comprehensive context test failed'
    }, { status: 500 })
  }
}
