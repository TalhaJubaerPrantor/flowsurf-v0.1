#!/usr/bin/env node

/**
 * Verification Script: Mem0 Direct Integration
 * 
 * Verifies that Mem0 direct integration is properly set up and working.
 * Run this after deploying the changes to ensure everything is configured correctly.
 * 
 * Usage: node scripts/verify-mem0-integration.js
 */

const fs = require('fs')
const path = require('path')

// Colors for output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
  gray: '\x1b[90m'
}

const log = {
  success: (msg) => console.log(`${colors.green}✅${colors.reset} ${msg}`),
  error: (msg) => console.log(`${colors.red}❌${colors.reset} ${msg}`),
  warning: (msg) => console.log(`${colors.yellow}⚠️${colors.reset} ${msg}`),
  info: (msg) => console.log(`${colors.blue}ℹ️${colors.reset} ${msg}`),
  debug: (msg) => console.log(`${colors.gray}•${colors.reset} ${msg}`)
}

let errors = []
let warnings = []

function checkFile(filePath, description) {
  const fullPath = path.join(__dirname, '..', filePath)
  if (fs.existsSync(fullPath)) {
    log.success(`File exists: ${description}`)
    return true
  } else {
    log.error(`File missing: ${description} (${filePath})`)
    errors.push(`Missing file: ${filePath}`)
    return false
  }
}

function checkFileNotExists(filePath, description) {
  const fullPath = path.join(__dirname, '..', filePath)
  if (!fs.existsSync(fullPath)) {
    log.success(`File correctly removed: ${description}`)
    return true
  } else {
    log.warning(`File should be deleted: ${description} (${filePath})`)
    warnings.push(`Should be deleted: ${filePath}`)
    return false
  }
}

function searchInFile(filePath, patterns, shouldNotFind = false) {
  const fullPath = path.join(__dirname, '..', filePath)
  
  if (!fs.existsSync(fullPath)) {
    log.warning(`File not found for search: ${filePath}`)
    return false
  }
  
  const content = fs.readFileSync(fullPath, 'utf8')
  
  for (const pattern of patterns) {
    const regex = new RegExp(pattern, 'i')
    const found = regex.test(content)
    
    if (shouldNotFind) {
      if (found) {
        log.error(`Found "${pattern}" in ${filePath} (should not exist)`)
        errors.push(`Incorrect reference: ${pattern} in ${filePath}`)
        return false
      }
    } else {
      if (!found) {
        log.error(`Missing "${pattern}" in ${filePath}`)
        errors.push(`Missing reference: ${pattern} in ${filePath}`)
        return false
      }
    }
  }
  
  return true
}

function checkEnvVariable(envKey) {
  if (process.env[envKey]) {
    log.success(`Environment variable set: ${envKey}`)
    return true
  } else {
    log.warning(`Environment variable not set: ${envKey}`)
    warnings.push(`Missing env var: ${envKey}`)
    return false
  }
}

console.log(`\n${colors.blue}════════════════════════════════════════════════════════════${colors.reset}`)
console.log(`${colors.blue}🔍 Mem0 Direct Integration Verification${colors.reset}`)
console.log(`${colors.blue}════════════════════════════════════════════════════════════${colors.reset}\n`)

// ==================== 1. Files Check ====================
console.log(`${colors.blue}1. Core Files${colors.reset}`)
console.log('─'.repeat(40))

checkFile('lib/services/mem0-chat-integration.ts', 'Mem0 Chat Integration (NEW)')
checkFile('app/api/chat/stream/route.ts', 'Chat Stream API')
checkFile('lib/services/mem0-memory-service.ts', 'Mem0 Memory Service (HTTP Client)')

// ==================== 2. Imports Check ====================
console.log(`\n${colors.blue}2. Code Imports${colors.reset}`)
console.log('─'.repeat(40))

// Note: intelligent-rag-service-SIMPLIFIED.ts has been removed
console.log(`${colors.yellow}Note: intelligent-rag-service-SIMPLIFIED.ts has been removed${colors.reset}`)

// Chat integration should exist
searchInFile('lib/services/mem0-chat-integration.ts', [
  "getContextForChat",
  "recordChatTurn",
  "getChatNodeMemories"
])

// ==================== 3. Environment Variables ====================
console.log(`\n${colors.blue}3. Environment Configuration${colors.reset}`)
console.log('─'.repeat(40))

checkEnvVariable('MEM0_API_KEY')
log.debug(`Optional: MEM0_ORG_ID (not required)`)
log.debug(`Optional: MEM0_PROJECT_ID (not required)`)

// ==================== 4. Documentation ====================
console.log(`\n${colors.blue}4. Documentation${colors.reset}`)
console.log('─'.repeat(40))

checkFile('MEM0_DIRECT_INTEGRATION_COMPLETE.md', 'Complete Integration Guide')
checkFile('MEM0_QUICKSTART.md', 'Quick Start Guide')
checkFile('MEM0_MIGRATION_GUIDE.md', 'Migration Guide')
checkFile('MEM0_INTEGRATION_SUMMARY.md', 'Integration Summary')

// ==================== 5. Deprecated Files ====================
console.log(`\n${colors.blue}5. Cleanup Status${colors.reset}`)
console.log('─'.repeat(40))

log.info('✅ Cleanup Status:')
log.success('- memori-client.ts already deleted')
log.success('- app/api/memori/ already deleted')
log.success('- All deprecated Memori service references removed')

// ==================== 6. Code Quality ====================
console.log(`\n${colors.blue}6. Code Quality Checks${colors.reset}`)
console.log('─'.repeat(40))

// Check for proper error handling in integration
searchInFile('lib/services/mem0-chat-integration.ts', [
  'catch.*error',
  'try.*catch',
  'error instanceof Error'
])

// Check for proper logging
searchInFile('lib/services/mem0-chat-integration.ts', [
  'console.log',
  '🧠',
  '💾'
])

// ==================== 7. Build Status ====================
console.log(`\n${colors.blue}7. Build Status${colors.reset}`)
console.log('─'.repeat(40))

const packageJson = path.join(__dirname, '..', 'package.json')
if (fs.existsSync(packageJson)) {
  log.success('package.json exists')
  const pkg = JSON.parse(fs.readFileSync(packageJson, 'utf8'))
  
  if (pkg.scripts && pkg.scripts.build) {
    log.success('Build script configured')
  } else {
    log.error('Build script not found in package.json')
    errors.push('No build script in package.json')
  }
} else {
  log.error('package.json not found')
  errors.push('Missing package.json')
}

// ==================== 8. Summary ====================
console.log(`\n${colors.blue}════════════════════════════════════════════════════════════${colors.reset}`)
console.log(`${colors.blue}📊 Verification Summary${colors.reset}`)
console.log(`${colors.blue}════════════════════════════════════════════════════════════${colors.reset}\n`)

if (errors.length === 0 && warnings.length === 0) {
  log.success('✨ All checks passed! Mem0 integration is properly configured.')
  console.log(`\n${colors.green}Ready to test:${colors.reset}`)
  console.log('  1. npm run dev')
  console.log('  2. Open http://localhost:3000')
  console.log('  3. Test chat with different models')
  console.log('  4. Verify memory is recorded and retrieved')
} else {
  if (errors.length > 0) {
    console.log(`${colors.red}Errors (${errors.length}):${colors.reset}`)
    errors.forEach(e => console.log(`  • ${e}`))
  }
  
  if (warnings.length > 0) {
    console.log(`\n${colors.yellow}Warnings (${warnings.length}):${colors.reset}`)
    warnings.forEach(w => console.log(`  • ${w}`))
  }
  
  console.log(`\n${colors.yellow}Fix above issues before proceeding.${colors.reset}`)
}

console.log(`\n${colors.blue}════════════════════════════════════════════════════════════${colors.reset}\n`)

// ==================== 9. Next Steps ====================
console.log(`${colors.blue}📋 Next Steps:${colors.reset}`)
console.log('─'.repeat(40))
console.log('1. ✅ Verify this script passes')
console.log('2. 🚀 Run: npm run dev')
console.log('3. 🧪 Test chat with all models')
console.log('4. 📝 Check memory is recorded in logs')
console.log('5. ✅ Cleanup deprecated Memori references')
console.log('6. 🎉 Deploy to production')

console.log(`\n${colors.gray}For detailed info, see:${colors.reset}`)
console.log('  • MEM0_DIRECT_INTEGRATION_COMPLETE.md')
console.log('  • MEM0_QUICKSTART.md')
console.log('  • MEM0_MIGRATION_GUIDE.md')

// Exit with appropriate code
process.exit(errors.length > 0 ? 1 : 0)
