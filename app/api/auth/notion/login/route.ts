import { redirect } from 'next/navigation'

export async function GET() {
  const clientId = process.env.NOTION_CLIENT_ID
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/auth/callback/notion`
  
  if (!clientId) {
    return new Response('Missing NOTION_CLIENT_ID', { status: 500 })
  }

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    owner: 'user',
    redirect_uri: redirectUri,
  })

  const notionAuthUrl = `https://api.notion.com/v1/oauth/authorize?${params.toString()}`
  
  redirect(notionAuthUrl)
}
