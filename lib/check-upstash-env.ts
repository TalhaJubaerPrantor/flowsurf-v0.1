/**
 * ENVIRONMENT CHECK: Upstash Redis Configuration
 * 
 * Verifies that all required environment variables are set.
 */

import * as dotenv from 'dotenv'
import { resolve } from 'path'

// Load .env.local
dotenv.config({ path: resolve(process.cwd(), '.env.local') })

console.log('🔍 Checking Upstash Redis Configuration...\n')

const checks = [
  {
    name: 'UPSTASH_REDIS_REST_URL',
    value: process.env.UPSTASH_REDIS_REST_URL,
    required: true,
    format: (v: string) => v?.startsWith('https://') ? '✅ Valid HTTPS URL' : '❌ Must start with https://'
  },
  {
    name: 'UPSTASH_REDIS_REST_TOKEN',
    value: process.env.UPSTASH_REDIS_REST_TOKEN,
    required: true,
    format: (v: string) => v?.length > 20 ? '✅ Token present' : '❌ Token too short'
  },
  {
    name: 'REDIS_URL (fallback)',
    value: process.env.REDIS_URL,
    required: false,
    format: (v: string) => v ? `ℹ️  Set to: ${v.substring(0, 30)}...` : 'ℹ️  Not set (using Upstash vars)'
  }
]

let allValid = true

checks.forEach(check => {
  const status = check.value ? '✅' : (check.required ? '❌' : '⚠️ ')
  const valuePreview = check.value 
    ? check.format(check.value)
    : check.required ? '❌ MISSING (REQUIRED)' : 'ℹ️  Not set (optional)'
  
  console.log(`${status} ${check.name}`)
  console.log(`   ${valuePreview}\n`)
  
  if (check.required && !check.value) {
    allValid = false
  }
})

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')

if (allValid) {
  console.log('✅ All required environment variables are set!')
  console.log('   Ready to test Upstash Redis memory system.')
  console.log('\n📝 Next step: Run the test script')
  console.log('   tsx lib/test-upstash-memory.ts')
} else {
  console.log('❌ Missing required environment variables!')
  console.log('\n📝 Setup instructions:')
  console.log('1. Go to https://console.upstash.com/redis')
  console.log('2. Create a new Redis database (or use existing)')
  console.log('3. Copy the REST API credentials')
  console.log('4. Add to .env.local:')
  console.log('   UPSTASH_REDIS_REST_URL=https://your-endpoint.upstash.io')
  console.log('   UPSTASH_REDIS_REST_TOKEN=your_token_here')
}

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')

process.exit(allValid ? 0 : 1)
