/**
 * Browser-side Supabase configuration
 * 
 * - Initialize Supabase client for browser-side operations
 * - Handle authentication state management
 * - Provide typed client for React components
 * 
 * Dependencies: @supabase/supabase-js
 * Used by: Client-side components, authentication hooks
 */

import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
