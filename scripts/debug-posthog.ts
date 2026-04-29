#!/usr/bin/env node
/**
 * Debug PostHog Event Sending
 * 
 * This script checks what's actually being sent to PostHog
 * and helps diagnose why events aren't appearing in LLM Analytics
 */

import { initializePostHog, captureAIGeneration, captureAIEmbedding } from '../lib/integrations/posthog-client'

async function debugPostHogEvents() {
  console.log('🔍 PostHog Event Debug\n')
  
  const client = initializePostHog()
  console.log('✓ PostHog client initialized')
  console.log(`  API Key: ${process.env.NEXT_PUBLIC_POSTHOG_KEY ? '✓ Set' : '✗ Missing'}`)
  console.log(`  Host: ${process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com'}\n`)
  
  const testUserId = `debug-user-${Date.now()}`
  const traceId = `debug-trace-${Date.now()}`
  
  // Test 1: Minimal AI Generation Event
  console.log('📝 Test 1: Minimal AI Generation Event')
  console.log('Sending event with ALL required properties...\n')
  
  try {
    captureAIGeneration({
      user_id: testUserId,
      trace_id: traceId,
      $ai_model: 'gpt-4-turbo',
      $ai_latency: 1.5,
      $ai_input_tokens: 100,
      $ai_output_tokens: 200,
      $ai_total_cost_usd: 0.005
    })
    
    console.log('✓ Event sent')
    console.log('  Properties sent:')
    console.log('    - $ai_model: gpt-4-turbo')
    console.log('    - $ai_latency: 1.5')
    console.log('    - $ai_input_tokens: 100')
    console.log('    - $ai_output_tokens: 200')
    console.log('    - $ai_total_cost_usd: 0.005')
    console.log('    - trace_id:', traceId)
    console.log('    - user_id:', testUserId, '\n')
  } catch (error) {
    console.error('✗ Error:', error)
  }
  
  // Test 2: Minimal Embedding Event
  console.log('📝 Test 2: Minimal Embedding Event')
  console.log('Sending embedding event with ALL required properties...\n')
  
  try {
    captureAIEmbedding({
      user_id: testUserId,
      trace_id: traceId,
      $ai_model: 'text-embedding-3-large',
      $ai_latency: 0.5,
      $ai_input_tokens: 50,
      $ai_total_cost_usd: 0.00005
    })
    
    console.log('✓ Event sent')
    console.log('  Properties sent:')
    console.log('    - $ai_model: text-embedding-3-large')
    console.log('    - $ai_latency: 0.5')
    console.log('    - $ai_input_tokens: 50')
    console.log('    - $ai_total_cost_usd: 0.00005')
    console.log('    - trace_id:', traceId)
    console.log('    - user_id:', testUserId, '\n')
  } catch (error) {
    console.error('✗ Error:', error)
  }
  
  // Wait for flush
  console.log('⏳ Waiting for events to be sent...')
  await new Promise(resolve => setTimeout(resolve, 2000))
  
  console.log('\n✅ Debug complete!')
  console.log('\n📊 Next steps:')
  console.log('1. Go to https://app.posthog.com')
  console.log('2. Navigate to "LLM Analytics" tab')
  console.log('3. You should see events for user: ' + testUserId)
  console.log('4. Check "Generations" tab to see AI generation events')
  console.log('5. Check "Traces" tab to see event chains\n')
  console.log('If events don\'t appear in 30 seconds, check:')
  console.log('- API key is correct')
  console.log('- Network request was sent (check browser DevTools)')
  console.log('- PostHog dashboard for any error messages\n')
}

debugPostHogEvents().catch(error => {
  console.error('❌ Debug failed:', error)
  process.exit(1)
})
