/**
 * AUTH CALLBACK ROUTE - Handle OAuth provider callbacks
 * 
 * Key Responsibilities:
 * - Process OAuth provider callbacks (Google, etc.)
 * - Create user profiles in database after successful authentication
 * - Handle authentication errors and redirects
 * 
 * Dependencies: @supabase/ssr, drizzle-orm
 * Used by: OAuth providers, authentication flow
 */

import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const error = searchParams.get('error')
  const next = searchParams.get('next') ?? '/'

  // Handle OAuth errors
  if (error) {
    console.error('OAuth error:', error)
    return NextResponse.redirect(`${origin}/auth?error=oauth_error&message=${error}`)
  }

  if (code) {
    const supabase = await createClient()
    
    try {
      // EXTERNAL INTEGRATION: Exchange code for session
      // This handles the OAuth callback from providers like Google
      const { data, error: authError } = await supabase.auth.exchangeCodeForSession(code)
      
      if (authError) {
        console.error('Auth callback error:', authError)
        return NextResponse.redirect(`${origin}/auth?error=auth_callback_error&message=${authError.message}`)
      }

      // STEP 1: Check if user profile exists in database
      if (data.user) {
        try {
          const { data: existingProfile, error: profileError } = await supabase
            .from('profiles')
            .select('id')
            .eq('id', data.user.id)
            .single()

          // STEP 2: Create profile if it doesn't exist
          if (profileError && profileError.code === 'PGRST116') {
            // Profile doesn't exist, create it
            const { error: insertError } = await supabase
              .from('profiles')
              .insert({
                id: data.user.id,
                email: data.user.email!,
                full_name: data.user.user_metadata?.full_name || data.user.user_metadata?.name || '',
                avatar_url: data.user.user_metadata?.avatar_url || null,
              })

            if (insertError) {
              console.error('Error creating profile:', insertError)
            } else {
              console.log('Profile created for user:', data.user.id)
            }
          } else if (existingProfile) {
            console.log('Profile already exists for user:', existingProfile.id)
          }
        } catch (dbError) {
          console.error('Database error during profile creation:', dbError)
          // Don't fail the auth flow for database errors
        }
      }

      // SUCCESS: Redirect to intended destination
      console.log('Auth successful, redirecting to:', next)
      return NextResponse.redirect(`${origin}${next}`, { status: 302 })
      
    } catch (error) {
      console.error('Unexpected error in auth callback:', error)
      return NextResponse.redirect(`${origin}/auth?error=unexpected_error`)
    }
  }

  // No code provided - redirect to auth page
  return NextResponse.redirect(`${origin}/auth?error=no_code`)
}
