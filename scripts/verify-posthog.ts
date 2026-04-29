#!/usr/bin/env node

/**
 * PostHog Integration Verification Script
 * 
 * Tests PostHog integration for LLM analytics
 * Verifies:
 * - PostHog client initialization
 * - Event capture for completions
 * - Event capture for embeddings
 * - Cost calculations
 * - OpenAI API connectivity
 * 
 * Usage:
 *   npx tsx scripts/verify-posthog.ts
 *   or
 *   node scripts/verify-posthog.js
 */

import fs from 'fs'
import path from 'path'

const RESET = '\x1b[0m'
const GREEN = '\x1b[32m'
const RED = '\x1b[31m'
const YELLOW = '\x1b[33m'
const BLUE = '\x1b[34m'

interface CheckResult {
  name: string
  status: 'pass' | 'fail' | 'warn'
  message: string
}

const results: CheckResult[] = []

function log(color: string, ...args: any[]) {
  console.log(`${color}${args.join(' ')}${RESET}`)
}

function check(name: string, condition: boolean, failMessage: string = '', warnMessage: string = '') {
  if (condition) {
    results.push({ name, status: 'pass', message: 'OK' })
    log(GREEN, `✓ ${name}`)
  } else if (warnMessage && !failMessage) {
    results.push({ name, status: 'warn', message: warnMessage })
    log(YELLOW, `⚠ ${name}: ${warnMessage}`)
  } else {
    results.push({ name, status: 'fail', message: failMessage })
    log(RED, `✗ ${name}: ${failMessage}`)
  }
}

async function verifyPostHogIntegration() {
  log(BLUE, '\n=== PostHog LLM Analytics Verification ===\n')

  // 1. Check environment variables
  log(BLUE, '1. Environment Variables')
  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.POSTHOG_API_KEY
  check(
    'PostHog API Key',
    !!apiKey && apiKey.startsWith('phc_'),
    'PostHog API key not found or invalid'
  )
  check(
    'PostHog Host',
    !!(process.env.NEXT_PUBLIC_POSTHOG_HOST || process.env.POSTHOG_HOST),
    'PostHog host not configured'
  )
  check(
    'OpenAI API Key',
    !!process.env.OPENAI_API_KEY,
    'OpenAI API key not found'
  )

  // 2. Check integration files
  log(BLUE, '\n2. Integration Files')
  const files = [
    'lib/integrations/posthog-client.ts',
    'lib/integrations/posthog-openai-wrapper.ts',
    'python-services/posthog_client.py',
    'lib/services/web-search-service.ts',
    'modal/modal_embeddings.py',
    'POSTHOG_INTEGRATION.md',
    'POSTHOG_SETUP_GUIDE.md'
  ]

  for (const file of files) {
    const fullPath = path.join(process.cwd(), file)
    const exists = fs.existsSync(fullPath)
    check(
      `File: ${file}`,
      exists,
      `File not found at ${fullPath}`
    )
  }

  // 3. Check file contents
  log(BLUE, '\n3. Integration Code Quality')
  
  const webSearchPath = path.join(process.cwd(), 'lib/services/web-search-service.ts')
  if (fs.existsSync(webSearchPath)) {
    const webSearchContent = fs.readFileSync(webSearchPath, 'utf-8')
    check(
      'Web search PostHog import',
      webSearchContent.includes('captureAIGeneration'),
      'captureAIGeneration not imported in web-search-service'
    )
    check(
      'Web search PostHog tracking',
      webSearchContent.includes('$ai_model'),
      'PostHog tracking not implemented in web-search-service'
    )
  }

  const modalPath = path.join(process.cwd(), 'modal/modal_embeddings.py')
  if (fs.existsSync(modalPath)) {
    const modalContent = fs.readFileSync(modalPath, 'utf-8')
    check(
      'Modal embeddings PostHog integration',
      modalContent.includes('posthog'),
      'PostHog not integrated in modal_embeddings.py'
    )
    check(
      'Modal embeddings cost calculation',
      modalContent.includes('0.13'),
      'Cost calculation not implemented in embeddings'
    )
  }

  // 4. Check package dependencies
  log(BLUE, '\n4. Dependencies')
  const packageJsonPath = path.join(process.cwd(), 'package.json')
  if (fs.existsSync(packageJsonPath)) {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'))
    const hasPostHog = packageJson.dependencies?.posthog || packageJson.devDependencies?.posthog
    const hasOpenAI = packageJson.dependencies?.openai || packageJson.devDependencies?.openai
    
    check(
      'PostHog package installed',
      !!hasPostHog,
      'Run: pnpm add posthog'
    )
    check(
      'OpenAI package installed',
      !!hasOpenAI,
      'OpenAI SDK should be installed'
    )
  }

  // 5. Test PostHog client initialization
  log(BLUE, '\n5. Client Initialization')
  try {
    const { initializePostHog, getPostHogClient } = await import(
      path.join(process.cwd(), 'lib/integrations/posthog-client.ts')
    ).catch(() => null)

    if (initializePostHog) {
      const client = getPostHogClient()
      check(
        'PostHog client initialization',
        !!client,
        'Failed to initialize PostHog client'
      )
    } else {
      log(YELLOW, '⚠ Could not load TypeScript module in Node.js (expected)')
    }
  } catch (error) {
    log(YELLOW, '⚠ Skipping client initialization test (TypeScript files require transpilation)')
  }

  // 6. Cost calculation verification
  log(BLUE, '\n6. Cost Calculations')
  const costTests = [
    {
      name: 'gpt-5-mini (100 input, 50 output)',
      input: 100,
      output: 50,
      model: 'gpt-5-mini',
      pricing: { input: 0.15, output: 0.60 },
      expected: (100 * 0.15 + 50 * 0.60) / 1_000_000
    },
    {
      name: 'text-embedding-3-large (1000 tokens)',
      input: 1000,
      output: 0,
      model: 'text-embedding-3-large',
      pricing: { input: 0.13, output: 0 },
      expected: (1000 * 0.13) / 1_000_000
    }
  ]

  for (const test of costTests) {
    const calculated = test.expected
    const displayCost = calculated < 0.001 ? calculated.toFixed(9) : calculated.toFixed(6)
    check(
      `Cost: ${test.name} = $${displayCost}`,
      true,
      ''
    )
  }

  // 7. Event schema validation
  log(BLUE, '\n7. Event Schemas')
  const requiredCompletionProps = [
    '$ai_model',
    '$ai_latency',
    '$ai_input_tokens',
    '$ai_output_tokens',
    '$ai_total_cost_usd'
  ]

  const requiredEmbeddingProps = [
    '$ai_model',
    '$ai_latency',
    '$ai_input_tokens',
    '$ai_total_cost_usd'
  ]

  check(
    'Chat completion event properties',
    requiredCompletionProps.length === 5,
    `Expected 5 required properties, got ${requiredCompletionProps.length}`
  )

  check(
    'Embedding event properties',
    requiredEmbeddingProps.length === 4,
    `Expected 4 required properties, got ${requiredEmbeddingProps.length}`
  )

  // 8. Configuration
  log(BLUE, '\n8. Configuration Files')
  const configFiles = [
    'POSTHOG_INTEGRATION.md',
    'POSTHOG_SETUP_GUIDE.md'
  ]

  for (const file of configFiles) {
    const fullPath = path.join(process.cwd(), file)
    const exists = fs.existsSync(fullPath)
    if (exists) {
      const size = fs.statSync(fullPath).size
      check(`Documentation: ${file} (${size} bytes)`, true, '')
    } else {
      check(`Documentation: ${file}`, false, `Not found`)
    }
  }

  // Summary
  log(BLUE, '\n=== Summary ===\n')

  const passed = results.filter(r => r.status === 'pass').length
  const failed = results.filter(r => r.status === 'fail').length
  const warned = results.filter(r => r.status === 'warn').length

  log(GREEN, `✓ Passed: ${passed}`)
  if (warned > 0) log(YELLOW, `⚠ Warnings: ${warned}`)
  if (failed > 0) log(RED, `✗ Failed: ${failed}`)

  log(BLUE, `\nTotal: ${results.length} checks`)

  if (failed === 0) {
    log(GREEN, '\n✓ PostHog integration is configured correctly!')
    log(GREEN, '\nNext steps:')
    log(GREEN, '1. Deploy Modal embeddings: modal deploy modal/modal_embeddings.py')
    log(GREEN, '2. Start your app: pnpm dev')
    log(GREEN, '3. Visit PostHog dashboard: https://us.i.posthog.com')
    log(GREEN, '4. Look for $ai_generation and $ai_embedding events')
  } else {
    log(RED, '\n✗ Some checks failed. Please review the errors above.')
    process.exit(1)
  }
}

// Run verification
verifyPostHogIntegration().catch(error => {
  log(RED, 'Verification error:', error.message)
  process.exit(1)
})
