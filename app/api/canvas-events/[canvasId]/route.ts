import { NextResponse } from 'next/server'
import { getCanvasEvents, recordCanvasEvent } from '@/lib/actions/canvas-events'

// Explicitly configure this route as a dynamic API route
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ canvasId: string }> }
) {
  try {
    const { canvasId } = await params
    const events = await getCanvasEvents(canvasId)
    return NextResponse.json({ events })
  } catch (error) {
    console.error('Error fetching canvas events:', error)
    return NextResponse.json({ error: 'Failed to fetch canvas events' }, { status: 500 })
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ canvasId: string }> }
) {
  try {
    const body = await request.json()
    const { eventType, eventData } = body ?? {}

    if (typeof eventType !== 'string' || !eventType) {
      return NextResponse.json({ error: 'eventType is required' }, { status: 400 })
    }

    const safeEventData =
      eventData && typeof eventData === 'object' ? (eventData as Record<string, unknown>) : {}

    const { canvasId } = await params
    const event = await recordCanvasEvent(canvasId, eventType, safeEventData)
    return NextResponse.json({ event })
  } catch (error) {
    console.error('Error recording canvas event:', error)
    return NextResponse.json({ error: 'Failed to record canvas event' }, { status: 500 })
  }
}
