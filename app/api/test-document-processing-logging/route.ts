import { NextResponse } from 'next/server'
import { testDocumentProcessingLogging } from '@/lib/test-document-processing-logging'

export async function GET() {
  try {
    console.log('🔍 Testing Document Processing with Enhanced Logging...')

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
    await testDocumentProcessingLogging()

    // Restore console
    console.log = originalLog
    console.error = originalError

    return NextResponse.json({
      success: true,
      logs: logs,
      message: 'Document processing logging test completed - check server logs for detailed output'
    })

  } catch (error) {
    console.error('Document processing logging test API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Document processing logging test failed'
    }, { status: 500 })
  }
}
