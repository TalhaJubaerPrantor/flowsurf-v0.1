/**
 * Inngest API route for handling background jobs
 * 
 * This endpoint receives events from Inngest and triggers
 * the appropriate background functions
 */

import { serve } from 'inngest/next'
import { functions } from '@/lib/inngest/functions'
import { inngest } from '@/lib/inngest/client'

// Serve Inngest functions
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions,
  streaming: false,
})
