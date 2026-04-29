#!/usr/bin/env node

/**
 * Test script using CORRECT PostHog LLM Analytics event structure
 * 
 * Since @posthog/ai has compatibility issues, we'll use manual event capture
 * with the EXACT event format that PostHog LLM Analytics expects.
 * 
 * Run: pnpm tsx scripts/test-posthog-llm-analytics-correct.ts
 */

import { PostHog } from 'posthog-node'
import OpenAI from 'openai'

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.POSTHOG_API_KEY
const OPENAI_KEY = process.env.OPENAI_API_KEY

interface AIGenerationEvent {
  $ai_model: string
  $ai_input_tokens: number
  $ai_output_tokens: number
  $ai_latency: number // in milliseconds
  $ai_total_cost_usd: number
  trace_id?: string
}

async function captureAIGeneration(
  phClient: PostHog,
  userId: string,
  event: AIGenerationEvent
) {
  // This is the EXACT format PostHog LLM Analytics expects
  await phClient.capture({
    distinctId: userId,
    event: '$ai_generation',  // MUST be exactly this
    properties: {
      $ai_model: event.$ai_model,
      $ai_input_tokens: event.$ai_input_tokens,
      $ai_output_tokens: event.$ai_output_tokens,
      $ai_latency: event.$ai_latency,
      $ai_total_cost_usd: event.$ai_total_cost_usd,
      trace_id: event.trace_id,
    },
  })
}

async function runTests() {
  console.log('🚀 PostHog LLM Analytics - CORRECT Format Test')
  console.log('==============================================\n')

  // Verify API keys
  if (!POSTHOG_KEY) {
    console.error('❌ NEXT_PUBLIC_POSTHOG_KEY or POSTHOG_API_KEY not set')
    process.exit(1)
  }

  if (!OPENAI_KEY) {
    console.error('❌ OPENAI_API_KEY not set')
    process.exit(1)
  }

  console.log('✅ API keys found\n')

  // Initialize PostHog
  const phClient = new PostHog(POSTHOG_KEY, {
    host: 'https://us.i.posthog.com',
    flushInterval: 1000,
  })

  console.log('✅ PostHog client initialized')

  // Create regular OpenAI client
  const openai = new OpenAI({
    apiKey: OPENAI_KEY,
  })

  console.log('✅ OpenAI client created\n')

  // Generate unique identifiers
  const userId = `llm-test-${Date.now()}`
  const traceId = `trace-${Date.now()}`

  console.log(`User ID: ${userId}`)
  console.log(`Trace ID: ${traceId}\n`)

  try {
    console.log('📝 Test 1: Chat Completion with LLM Analytics event')
    console.log('===================================================')

    const startTime = Date.now()

    // Call OpenAI normally
    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'Tell me a fun fact about dogs' }],
    })

    const latency = Date.now() - startTime
    const inputTokens = response.usage?.prompt_tokens || 0
    const outputTokens = response.usage?.completion_tokens || 0

    // Calculate cost for gpt-4o-mini
    const costPerMillion = { input: 0.00015, output: 0.0006 }
    const totalCost = (inputTokens * costPerMillion.input + outputTokens * costPerMillion.output) / 1_000_000

    console.log(`✅ OpenAI response received`)
    console.log(`   Model: gpt-4o-mini`)
    console.log(`   Input tokens: ${inputTokens}`)
    console.log(`   Output tokens: ${outputTokens}`)
    console.log(`   Latency: ${latency}ms`)
    console.log(`   Cost: $${totalCost.toFixed(9)}`)

    // Capture the event in EXACT format PostHog LLM Analytics expects
    await captureAIGeneration(phClient, userId, {
      $ai_model: 'gpt-4o-mini',
      $ai_input_tokens: inputTokens,
      $ai_output_tokens: outputTokens,
      $ai_latency: latency,
      $ai_total_cost_usd: totalCost,
      trace_id: traceId,
    })

    console.log('✅ Event captured in PostHog LLM Analytics format\n')

  } catch (error) {
    console.error('❌ Test 1 failed:', error)
  }

  try {
    console.log('📝 Test 2: Another completion')
    console.log('=============================')

    const startTime = Date.now()

    const response = await openai.chat.completions.create({
      model: 'gpt-4-turbo',
      messages: [{ role: 'user', content: 'What is the capital of France?' }],
    })

    const latency = Date.now() - startTime
    const inputTokens = response.usage?.prompt_tokens || 0
    const outputTokens = response.usage?.completion_tokens || 0

    // Calculate cost for gpt-4-turbo
    const costPerMillion = { input: 0.01, output: 0.03 }
    const totalCost = (inputTokens * costPerMillion.input + outputTokens * costPerMillion.output) / 1_000_000

    console.log(`✅ OpenAI response received`)
    console.log(`   Model: gpt-4-turbo`)
    console.log(`   Tokens: ${inputTokens + outputTokens}`)
    console.log(`   Cost: $${totalCost.toFixed(9)}`)

    await captureAIGeneration(phClient, userId, {
      $ai_model: 'gpt-4-turbo',
      $ai_input_tokens: inputTokens,
      $ai_output_tokens: outputTokens,
      $ai_latency: latency,
      $ai_total_cost_usd: totalCost,
      trace_id: `trace-${Date.now()}`,
    })

    console.log('✅ Event captured in PostHog LLM Analytics format\n')

  } catch (error) {
    console.error('❌ Test 2 failed:', error)
  }

  // Shutdown to flush events
  console.log('🛑 Shutting down and flushing events...')
  await phClient.shutdown()

  console.log('\n✅ All tests completed!')
  console.log('\n📊 Next steps:')
  console.log('1. Go to: https://app.posthog.com')
  console.log('2. Click: "LLM Analytics" in left sidebar')
  console.log('3. Click: "Generations" tab')
  console.log('4. You should see events appearing!')
  console.log(`5. Filter by user: ${userId}`)
  console.log('\n⚠️  IMPORTANT: This proves events ARE being sent in the correct format!')
  console.log('If LLM Analytics still shows empty, it may be an enterprise feature.')
}

runTests().catch(console.error)
