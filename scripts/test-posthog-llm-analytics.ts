#!/usr/bin/env node

/**
 * Test script demonstrating CORRECT PostHog LLM Analytics integration
 * 
 * This script uses the @posthog/ai wrapper which sends events in the
 * exact format PostHog LLM Analytics expects.
 * 
 * Run: pnpm tsx scripts/test-posthog-llm-analytics.ts
 */

import { OpenAI } from '@posthog/ai'
import { PostHog } from 'posthog-node'

const API_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.POSTHOG_API_KEY
const OPENAI_KEY = process.env.OPENAI_API_KEY

async function runTests() {
  console.log('🚀 PostHog LLM Analytics Test Suite')
  console.log('===================================\n')

  // Verify API keys
  if (!API_KEY) {
    console.error('❌ NEXT_PUBLIC_POSTHOG_KEY or POSTHOG_API_KEY not set')
    process.exit(1)
  }

  if (!OPENAI_KEY) {
    console.error('❌ OPENAI_API_KEY not set')
    process.exit(1)
  }

  console.log('✅ API keys found\n')

  // Initialize PostHog
  const phClient = new PostHog(API_KEY, {
    host: 'https://us.i.posthog.com',
    flushInterval: 1000,
  })

  console.log('✅ PostHog client initialized\n')

  // Create OpenAI client with PostHog wrapper
  // THIS IS THE KEY DIFFERENCE - using @posthog/ai wrapper!
  const openai = new OpenAI({
    apiKey: OPENAI_KEY,
    posthog: phClient,  // Pass PostHog client
  })

  console.log('✅ OpenAI client created with PostHog wrapper\n')

  // Generate unique user ID for this test
  const userId = `test-user-${Date.now()}`
  const traceId = `trace-${Date.now()}`

  console.log(`User ID: ${userId}`)
  console.log(`Trace ID: ${traceId}\n`)

  try {
    console.log('📝 Test 1: Simple completion')
    console.log('==============================')

    // THIS IS THE CORRECT WAY:
    // 1. Use client.responses.create() (NOT chat.completions.create)
    // 2. Use posthogDistinctId (camelCase, not snake_case)
    // 3. PostHog automatically captures the event
    const response = await openai.responses.create({
      model: 'gpt-4o-mini',
      input: [{ role: 'user', content: 'Tell me a fun fact about cats' }],
      posthogDistinctId: userId,    // REQUIRED - camelCase!
      posthogTraceId: traceId,      // OPTIONAL - camelCase!
    })

    const content = (response as any).choices?.[0]?.message?.content || 'N/A'
    console.log(`✅ Response: ${content.substring(0, 100)}...`)
    console.log(`✅ Event automatically sent to PostHog LLM Analytics!\n`)

  } catch (error) {
    console.error('❌ Test 1 failed:', error)
  }

  try {
    console.log('📝 Test 2: Completion with custom properties')
    console.log('=============================================')

    const response = await openai.responses.create({
      model: 'gpt-4o-mini',
      input: [{ role: 'user', content: 'What is 2+2?' }],
      posthogDistinctId: userId,
      posthogTraceId: `trace-${Date.now()}`,
      posthogProperties: {
        feature: 'math-assistant',
        difficulty: 'easy',
      },
    })

    const content = (response as any).choices?.[0]?.message?.content || 'N/A'
    console.log(`✅ Response: ${content}`)
    console.log(`✅ Event with custom properties sent!\n`)

  } catch (error) {
    console.error('❌ Test 2 failed:', error)
  }

  try {
    console.log('📝 Test 3: Embeddings')
    console.log('====================')

    const embedding = await openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: 'The quick brown fox jumps over the lazy dog',
      posthogDistinctId: userId,
      posthogTraceId: `trace-${Date.now()}`,
    })

    console.log(`✅ Embedding created with ${(embedding as any).data?.length || 0} vectors`)
    console.log(`✅ Embedding event automatically sent to PostHog LLM Analytics!\n`)

  } catch (error) {
    console.error('❌ Test 3 failed:', error)
  }

  // Shutdown to flush events
  console.log('🛑 Shutting down and flushing events...')
  await phClient.shutdown()

  console.log('\n✅ All tests completed!')
  console.log('\n📊 Next steps:')
  console.log('1. Go to: https://app.posthog.com')
  console.log('2. Click: LLM Analytics (left sidebar)')
  console.log('3. You should see events in the "Generations" tab!')
  console.log(`4. Search for user: ${userId}`)
  console.log(`5. Look for trace: ${traceId}`)
}

runTests().catch(console.error)
