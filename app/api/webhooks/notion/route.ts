import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    // Notion might send a verification challenge or just events
    // For now, we'll log the body and return 200 to acknowledge receipt
    const body = await request.json()

    console.log('Received Notion Webhook:', JSON.stringify(body, null, 2))

    // TODO: Verify signature if Notion provides one in headers
    // TODO: Process specific events (page_updated, page_created)

    return NextResponse.json({ message: 'Webhook received' }, { status: 200 })
  } catch (error) {
    console.error('Error processing Notion webhook:', error)
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    )
  }
}

// Handle GET for potential verification challenges (some services use this)
export async function GET() {
  return NextResponse.json({ message: 'Notion Webhook Endpoint Ready' }, { status: 200 })
}
