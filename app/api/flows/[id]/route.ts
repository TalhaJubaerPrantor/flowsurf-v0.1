import { NextResponse } from 'next/server'
import {
  archiveCanvas,
  deleteCanvas,
  getCanvas,
  renameCanvas,
  restoreCanvas,
} from '@/lib/actions/canvas'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json().catch(() => ({}))
    const action = body?.action as string | undefined

    if (!action) {
      return NextResponse.json({ error: 'Action is required' }, { status: 400 })
    }

    let updatedCanvas

    switch (action) {
      case 'rename': {
        if (typeof body?.title !== 'string') {
          return NextResponse.json({ error: 'Title is required' }, { status: 400 })
        }
        updatedCanvas = await renameCanvas(id, body.title)
        break
      }
      case 'archive': {
        updatedCanvas = await archiveCanvas(id)
        break
      }
      case 'restore': {
        updatedCanvas = await restoreCanvas(id)
        break
      }
      default:
        return NextResponse.json({ error: 'Unsupported action' }, { status: 400 })
    }

    return NextResponse.json({ flow: updatedCanvas })
  } catch (error) {
    console.error('Failed to update flow:', error)
    return NextResponse.json({ error: 'Failed to update flow' }, { status: 500 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    await deleteCanvas(id)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to delete flow:', error)
    return NextResponse.json({ error: 'Failed to delete flow' }, { status: 500 })
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const flow = await getCanvas(id)
    return NextResponse.json({ flow })
  } catch (error) {
    console.error('Failed to fetch flow:', error)
    return NextResponse.json({ error: 'Failed to fetch flow' }, { status: 500 })
  }
}
