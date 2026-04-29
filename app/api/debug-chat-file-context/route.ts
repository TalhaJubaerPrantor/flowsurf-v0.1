import { NextResponse } from 'next/server'
import { debugChatFileContext } from '@/lib/debug-chat-file-context'

export async function GET() {
  try {
    console.log('🔍 Running ChatNode-FileNode Context Debug...')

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
    await debugChatFileContext()

    // Restore console
    console.log = originalLog
    console.error = originalError

    return NextResponse.json({
      success: true,
      logs: logs,
      message: 'ChatNode-FileNode context debug completed - check server logs for details'
    })

  } catch (error) {
    console.error('ChatNode-FileNode context debug API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'ChatNode-FileNode context debug failed'
    }, { status: 500 })
  }
}
