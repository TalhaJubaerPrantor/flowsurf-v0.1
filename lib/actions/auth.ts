/**
 * AUTHENTICATION ACTIONS - Server actions for user authentication.
 * 
 * Handles core identity operations including sign-up, sign-in, password management,
 * and OAuth integration. Integrates with Supabase Auth and Database services.
 * 
 * Key Features:
 * - Rate limiting (Upstash/Redis)
 * - Server-side validation (Zod)
 * - Database profile checks
 * - Secure session management
 */

'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient, createServiceRoleClient } from '@/lib/supabase/server'
import { signUpSchema, signInSchema, resetPasswordSchema } from '@/lib/validations/auth'
import { checkRateLimitSupabase } from '@/lib/utils/rate-limiting'
import type { Profile } from '@/lib/types/database'
/**
 * Enforces rate limiting on authentication actions based on IP address.
 * Throws an error if limit is exceeded.
 */
async function checkRateLimit() {
  try {
    const headersList = await headers()
    const ip = headersList.get('x-forwarded-for') ?? '127.0.0.1'
    // Use service role client to ensure we can read/write rate limits without RLS issues for anon users.
    const serviceClient = createServiceRoleClient()

    const { allowed } = await checkRateLimitSupabase(serviceClient, ip, {
      windowMs: 60 * 1000, // 1 minute
      maxRequests: 5       // 5 requests
    })

    if (!allowed) {
      throw new Error('Too many requests. Please try again later.')
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'Too many requests. Please try again later.') {
      throw error
    }
    console.error('Rate limit check failed:', error)
  }
}

/**
 * Verifies if an email is already registered in the 'profiles' table using the Service Role client.
 * This prevents unnecessary calls to the Auth provider and provides specific user feedback.
 */
async function checkEmailExists(email: string) {
  try {
    const supabase = createServiceRoleClient()
    const { data } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', email)
      .single()

    if (data) {
      throw new Error('An account with this email already exists. Please sign in.')
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) {
      throw error
    }
  }
}

/**
 * Handle new user registration with email and password.
 * Performs validation, rate limiting, and duplication checks before creating the user.
 */
export async function signUpWithEmail(formData: FormData) {
  await checkRateLimit()

  const supabase = await createClient()

  const rawData = {
    email: formData.get('email'),
    password: formData.get('password'),
    fullName: formData.get('fullName'),
  }

  const validatedFields = signUpSchema.safeParse(rawData)

  if (!validatedFields.success) {
    throw new Error(validatedFields.error.issues[0].message)
  }

  const { email, password, fullName } = validatedFields.data

  // Pre-check existence to improve UX and reduce Auth API load
  await checkEmailExists(email)

  let redirectPath = '/canvas'

  // Construct dynamic callback URL.
  // Priority: 1. Request Header (Origin) -> 2. Env Config -> 3. Localhost Fallback
  let origin: string | null = null
  try {
    const headersList = await headers()
    origin = headersList.get('origin') || headersList.get('referer')?.split('/').slice(0, 3).join('/') || null
  } catch {
    origin = null
  }

  let emailRedirectTo: string
  if (origin) {
    emailRedirectTo = `${origin}/auth/callback?next=/canvas`
  } else if (process.env.NEXT_PUBLIC_SITE_URL) {
    const firstUrl = process.env.NEXT_PUBLIC_SITE_URL.split(',')[0].trim()
    emailRedirectTo = `${firstUrl}/auth/callback?next=/canvas`
  } else {
    emailRedirectTo = 'http://localhost:3000/auth/callback?next=/canvas'
  }

  try {
    // Create Auth User. Profile is handled by database trigger `handle_new_user`.
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
        emailRedirectTo,
      },
    })

    if (authError) {
      console.error('signUpWithEmail authError:', { code: (authError as any).code, message: authError.message })
      const msg = authError.message?.toLowerCase() || ''
      if (msg.includes('already registered') || msg.includes('already exists') || msg.includes('email address already in use')) {
        throw new Error('An account with this email already exists. Please sign in or use password reset.')
      }
      throw new Error(authError.message)
    }

    if (authData.user) {
      // If session is missing, email confirmation is required.
      if (!authData.session) {
        redirectPath = '/auth?message=Please check your email to confirm your account.'
      }
    }

  } catch (error) {
    console.error('Sign up error:', error)
    const message = error instanceof Error ? error.message : 'An unexpected error occurred during sign up'
    throw new Error(message)
  }

  revalidatePath('/canvas')
  redirect(redirectPath)
}


/**
 * Initiates Google OAuth flow.
 * Determines the correct redirect URL dynamically to support both local dev and production.
 */
export async function signInWithGoogle(clientOrigin?: string) {
  const supabase = await createClient()

  let origin = clientOrigin

  if (!origin) {
    const headersList = await headers()
    origin = headersList.get('origin') || headersList.get('referer')?.split('/').slice(0, 3).join('/')
  }

  let redirectUrl: string
  if (origin) {
    redirectUrl = `${origin}/auth/callback?next=/canvas`
  } else if (process.env.NEXT_PUBLIC_SITE_URL) {
    const firstUrl = process.env.NEXT_PUBLIC_SITE_URL.split(',')[0].trim()
    redirectUrl = `${firstUrl}/auth/callback?next=/canvas`
  } else {
    redirectUrl = 'http://localhost:3000/auth/callback?next=/canvas'
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: redirectUrl,
    },
  })

  if (error) {
    console.error('OAuth error:', error)
    throw new Error(error.message)
  }

  if (data.url) {
    redirect(data.url)
  }
}

/**
 * Signs out the current user and invalidates the session.
 */
export async function signOut() {
  const supabase = await createClient()
  const { error } = await supabase.auth.signOut()

  if (error) {
    throw new Error(error.message)
  }

  revalidatePath('/')
  redirect('/')
}

/**
 * Retrieves the currently authenticated user from the session.
 */
export async function getUser() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error) {
    console.error('Error getting user:', error)
    return null
  }

  return user
}

/**
 * Fetches the user's public profile from the database.
 */
export async function getUserProfile(userId: string): Promise<Profile | null> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()

    if (error) {
      console.error('Error getting user profile:', error)
      return null
    }

    return data
  } catch (error) {
    console.error('Error getting user profile:', error)
    return null
  }
}

/**
 * Request a password reset email.
 * Delegates email delivery to Supabase and handles redirect URL construction.
 */
export async function requestPasswordReset(formData: FormData) {
  await checkRateLimit()

  const supabase = await createClient()

  const rawData = {
    email: formData.get('email'),
  }

  const validatedFields = resetPasswordSchema.safeParse(rawData)
  if (!validatedFields.success) {
    throw new Error(validatedFields.error.issues[0].message)
  }

  const { email } = validatedFields.data

  let origin: string | null = null
  try {
    const headersList = await headers()
    origin = headersList.get('origin') || headersList.get('referer')?.split('/').slice(0, 3).join('/') || null
  } catch {
    origin = null
  }

  let redirectUrl: string
  if (origin) {
    redirectUrl = `${origin}/auth/reset`
  } else if (process.env.NEXT_PUBLIC_SITE_URL) {
    const firstUrl = process.env.NEXT_PUBLIC_SITE_URL.split(',')[0].trim()
    redirectUrl = `${firstUrl}/auth/reset`
  } else {
    redirectUrl = 'http://localhost:3000/auth/reset'
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: redirectUrl,
  })

  if (error) {
    throw new Error(error.message)
  }

  return { ok: true }
}

/**
 * Sign in with Email/Password.
 * Checks for email confirmation and handles standard credential validation.
 */
export async function signInWithEmail(formData: FormData) {
  await checkRateLimit()

  const supabase = await createClient()

  const rawData = {
    email: formData.get('email'),
    password: formData.get('password'),
  }

  const validatedFields = signInSchema.safeParse(rawData)
  if (!validatedFields.success) {
    throw new Error(validatedFields.error.issues[0].message)
  }

  const { email, password } = validatedFields.data

  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    const msg = error.message?.toLowerCase() || ''
    if (msg.includes('email not confirmed')) {
      throw new Error('Email not confirmed. Please check your inbox for the verification email.')
    }
    if (msg.includes('invalid login credentials')) {
      throw new Error('Invalid credentials. Please check your email and password.')
    }
    throw new Error(error.message)
  }

  // Double-check confirmation status ensures we don't allow unconfirmed users 
  // even if the Auth provider might have lenient settings.
  const { data: userResp } = await supabase.auth.getUser()
  const confirmed = !!userResp.user?.email_confirmed_at
  if (!confirmed) {
    throw new Error('Email not confirmed. Please verify your email before logging in.')
  }

  revalidatePath('/canvas')
  redirect('/canvas')
}

/**
 * Exchange a recovery code (Magic Link) for a session.
 */
export async function exchangeRecoveryCode(code: string) {
  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    throw new Error(error.message)
  }
  return { ok: true }
}

/**
 * Update the authenticated user's password.
 */
export async function updatePassword(newPassword: string) {
  const supabase = await createClient()
  if (!newPassword || newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters long')
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) {
    throw new Error(error.message)
  }
  revalidatePath('/canvas')
  redirect('/canvas')
}
