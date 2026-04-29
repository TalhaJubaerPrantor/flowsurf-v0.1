import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { NextRequest } from 'next/server'

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const code = searchParams.get('code')
  const error = searchParams.get('error')

  if (error) {
    return new Response(`Notion Auth Error: ${error}`, { status: 400 })
  }

  if (!code) {
    return new Response('Missing code', { status: 400 })
  }

  const clientId = process.env.NOTION_CLIENT_ID
  const clientSecret = process.env.NOTION_CLIENT_SECRET
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/auth/callback/notion`

  if (!clientId || !clientSecret) {
    return new Response('Missing Notion credentials', { status: 500 })
  }

  // Exchange code for access token
  const encoded = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
  
  try {
    const response = await fetch('https://api.notion.com/v1/oauth/token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${encoded}`,
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: redirectUri,
      }),
    })

    const data = await response.json()

    if (!response.ok) {
      console.error('Notion Token Error:', data)
      return new Response(`Failed to exchange token: ${data.error_description || data.code}`, { status: 400 })
    }

    // Store token in Supabase
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return new Response('User not authenticated', { status: 401 })
    }

    const { error: dbError } = await supabase
      .from('user_integrations')
      .upsert({
        user_id: user.id,
        provider: 'notion',
        access_token: data.access_token,
        workspace_id: data.workspace_id,
        workspace_name: data.workspace_name,
        bot_id: data.bot_id,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: 'user_id,provider'
      })

    if (dbError) {
      console.error('Database Error:', dbError)
      return new Response('Failed to store token', { status: 500 })
    }

    // Redirect back to home or canvas
    // Ideally we'd redirect to the specific canvas, but for now home is fine
    redirect('/')
    
  } catch (err) {
    console.error('OAuth Callback Error:', err)
    if (err instanceof Error) {
      console.error('Error stack:', err.stack)
      if (err.message === 'NEXT_REDIRECT') {
        throw err
      }
    }
    return new Response(`Internal Server Error: ${err instanceof Error ? err.message : String(err)}`, { status: 500 })
  }
}
