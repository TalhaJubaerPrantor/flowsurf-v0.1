import { NextResponse } from 'next/server'
import { createCanvasWithTitle, getCanvases } from '@/lib/actions/canvas'

export async function GET() {
  try {
    const flows = await getCanvases({ includeArchived: false })
    return NextResponse.json({ flows })
  } catch (error) {
    console.error('Failed to fetch flows:', error)
    return NextResponse.json({ error: 'Failed to fetch flows' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const title = typeof body?.title === 'string' ? body.title : 'Untitled Flow'
    const flow = await createCanvasWithTitle(title)
    return NextResponse.json({ flow })
  } catch (error) {
    console.error('Failed to create flow:', error)
    return NextResponse.json({ error: 'Failed to create flow' }, { status: 500 })
  }
}
