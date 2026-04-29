/**
 * AUTH CHECK - Utility to check authentication status
 * 
 * - Check if user is authenticated
 * - Provide authentication state information
 * - Handle authentication redirects
 * 
 */

import { createClient } from '@/lib/supabase/server'

export async function checkAuth() {
  const supabase = await createClient()
  
  try {
    const { data: { user }, error } = await supabase.auth.getUser()
    
    if (error) {
      console.error('Auth check error:', error)
      return { user: null, error: error.message }
    }
    
    return { user, error: null }
  } catch (error) {
    console.error('Unexpected auth check error:', error)
    return { user: null, error: 'Authentication check failed' }
  }
}

export async function requireAuth() {
  const { user } = await checkAuth()
  
  if (!user) {
    throw new Error('Authentication required')
  }
  
  return user
}
