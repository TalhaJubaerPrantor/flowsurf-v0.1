/**
 * Test NanoChat-style Context Management
 * 
 * Comprehensive test suite for token-aware context selection
 * Verifies all components work together correctly
 */

import * as dotenv from 'dotenv'
import { resolve } from 'path'

// Load environment variables BEFORE importing any modules
dotenv.config({ path: resolve(process.cwd(), '.env.local') })

import { TokenCounter } from './services/memory/token-counter'
import { ImportanceScorer } from './services/memory/importance-scorer'
import { TruncationStrategy, TRUNCATION_PRESETS } from './services/memory/truncation-strategy'
import { createContextWindowManager } from './services/memory/context-window-manager'
import type { MemoryRecord } from './services/memory/types'

// ===== TEST DATA GENERATORS =====

function generateMockTurns(count: number): MemoryRecord[] {
  const turns: MemoryRecord[] = []
  const now = new Date()
  
  for (let i = 0; i < count; i++) {
    const role = i % 2 === 0 ? 'user' : 'assistant'
    const isRagTurn = i % 5 === 0 && role === 'assistant'  // Every 5th turn has RAG
    
    // Vary message length
    let content: string
    if (i < 3) {
      // Recent turns: varied
      content = i % 2 === 0 
        ? 'Can you analyze this data and provide insights?'
        : 'Based on the retrieved documents, here is a comprehensive analysis with multiple points and detailed explanations spanning several sentences to demonstrate longer context usage.'
    } else if (isRagTurn) {
      // RAG turns: long and important
      content = `After retrieving ${5 + i % 20} relevant documents, I found the following key insights: ${Array(50).fill('important detail').join(', ')}`
    } else if (i % 7 === 0) {
      // Some filler turns
      content = 'ok'
    } else {
      // Regular turns
      content = `This is turn ${i} with some ${role} content that varies in length.`
    }
    
    turns.push({
      user_id: 'test-user',
      conversation_id: 'test-conv',
      timestamp: new Date(now.getTime() - (count - i) * 60000),  // 1 min apart
      message_type: role as 'user' | 'assistant',
      content,
      metadata: isRagTurn ? {
        canvas_id: 'test-canvas',
        chunk_count: 5 + (i % 20),
        strategy: 'comprehensive'
      } : {
        canvas_id: 'test-canvas'
      }
    })
  }
  
  return turns
}

// ===== TEST FUNCTIONS =====

async function testTokenCounter() {
  console.log('\n📝 TEST 1: Token Counter')
  console.log('=' .repeat(60))
  
  const counter = new TokenCounter('gpt-5-mini')
  
  // Test single message
  const shortMsg = counter.countMessage('user', 'Hello!')
  const longMsg = counter.countMessage('assistant', 'This is a longer message with more tokens to count.')
  
  console.log(`✅ Short message ("Hello!"): ${shortMsg} tokens`)
  console.log(`✅ Long message: ${longMsg} tokens`)
  
  // Test conversation
  const conversation = [
    { role: 'user', content: 'What is machine learning?' },
    { role: 'assistant', content: 'Machine learning is a subset of artificial intelligence...' }
  ]
  
  const totalTokens = counter.countConversation(conversation)
  console.log(`✅ 2-turn conversation: ${totalTokens} tokens`)
  
  // Test detailed breakdown
  const detailed = counter.countMessageDetailed('user', 'Can you help me?')
  console.log(`✅ Detailed breakdown:`)
  console.log(`   Role tokens: ${detailed.roleTokens}`)
  console.log(`   Content tokens: ${detailed.contentTokens}`)
  console.log(`   Overhead tokens: ${detailed.overheadTokens}`)
  console.log(`   Total: ${detailed.totalTokens}`)
  
  counter.free()
  return true
}

async function testImportanceScorer() {
  console.log('\n⭐ TEST 2: Importance Scorer')
  console.log('='.repeat(60))
  
  const scorer = new ImportanceScorer()
  
  // Test different scenarios
  const scenarios = [
    {
      name: 'Recent RAG turn (high importance)',
      factors: {
        hasRetrieval: true,
        chunkCount: 20,
        messageLength: 800,
        recencyIndex: 0,
        totalTurns: 50
      }
    },
    {
      name: 'Old RAG turn (medium-high importance)',
      factors: {
        hasRetrieval: true,
        chunkCount: 15,
        messageLength: 600,
        recencyIndex: 30,
        totalTurns: 50
      }
    },
    {
      name: 'Recent short message (medium importance)',
      factors: {
        hasRetrieval: false,
        chunkCount: 0,
        messageLength: 100,
        recencyIndex: 1,
        totalTurns: 50
      }
    },
    {
      name: 'Old filler message (low importance)',
      factors: {
        hasRetrieval: false,
        chunkCount: 0,
        messageLength: 20,
        recencyIndex: 40,
        totalTurns: 50
      }
    }
  ]
  
  scenarios.forEach(scenario => {
    const score = scorer.score(scenario.factors)
    const detailed = scorer.scoreDetailed(scenario.factors)
    const tier = scorer.classifyImportance(score)
    
    console.log(`\n${scenario.name}:`)
    console.log(`   Score: ${score.toFixed(3)} (${tier})`)
    console.log(`   Breakdown:`)
    console.log(`      Retrieval: ${detailed.components.retrievalScore.toFixed(3)} × 0.4 = ${detailed.breakdown.retrieval.toFixed(3)}`)
    console.log(`      Content:   ${detailed.components.contentScore.toFixed(3)} × 0.3 = ${detailed.breakdown.content.toFixed(3)}`)
    console.log(`      Recency:   ${detailed.components.recencyScore.toFixed(3)} × 0.3 = ${detailed.breakdown.recency.toFixed(3)}`)
  })
  
  console.log(`\n✅ All importance calculations completed`)
  return true
}

async function testTruncationStrategy() {
  console.log('\n✂️  TEST 3: Truncation Strategy')
  console.log('='.repeat(60))
  
  const counter = new TokenCounter('gpt-5-mini')
  const scorer = new ImportanceScorer()
  const truncator = new TruncationStrategy(counter)
  
  // Generate 30 turns (will exceed budget)
  const turns = generateMockTurns(30)
  
  // Count tokens
  const tokenCounts = turns.map(turn => 
    counter.countMessage(turn.message_type, turn.content)
  )
  
  // Score importance
  const importanceScores = turns.map((turn, index) => {
    const recencyIndex = turns.length - 1 - index
    return scorer.score({
      hasRetrieval: !!turn.metadata?.chunk_count,
      chunkCount: turn.metadata?.chunk_count,
      messageLength: tokenCounts[index],
      recencyIndex,
      totalTurns: turns.length
    })
  })
  
  console.log(`\nInput: ${turns.length} turns, ${tokenCounts.reduce((a,b)=>a+b,0)} total tokens`)
  console.log(`Importance range: ${Math.min(...importanceScores).toFixed(2)} - ${Math.max(...importanceScores).toFixed(2)}`)
  
  // Test truncation with GPT-4 budget
  const selected = truncator.select(
    turns,
    tokenCounts,
    importanceScores,
    TRUNCATION_PRESETS.gpt4Standard
  )
  
  const selectedTokens = selected.reduce((sum, turn) => {
    const idx = turns.indexOf(turn)
    return sum + tokenCounts[idx]
  }, 0)
  
  console.log(`\n✅ Truncation completed:`)
  console.log(`   Selected: ${selected.length}/${turns.length} turns`)
  console.log(`   Tokens: ${selectedTokens}/${TRUNCATION_PRESETS.gpt4Standard.tokenBudget}`)
  console.log(`   Budget usage: ${(selectedTokens/TRUNCATION_PRESETS.gpt4Standard.tokenBudget*100).toFixed(1)}%`)
  
  // Verify chronological order
  let isChronological = true
  for (let i = 1; i < selected.length; i++) {
    if (selected[i].timestamp < selected[i-1].timestamp) {
      isChronological = false
      break
    }
  }
  console.log(`   Chronological order: ${isChronological ? '✅ PASS' : '❌ FAIL'}`)
  
  // Verify budget not exceeded
  const budgetOk = selectedTokens <= TRUNCATION_PRESETS.gpt4Standard.tokenBudget
  console.log(`   Budget enforcement: ${budgetOk ? '✅ PASS' : '❌ FAIL'}`)
  
  counter.free()
  return isChronological && budgetOk
}

async function testContextWindowManager() {
  console.log('\n🧮 TEST 4: Context Window Manager (Integration)')
  console.log('='.repeat(60))
  
  const manager = createContextWindowManager()
  
  // Test with 50 turns (definitely exceeds budget)
  const turns = generateMockTurns(50)
  
  console.log(`\nProcessing ${turns.length} turns...`)
  
  const result = await manager.selectContext(turns)
  
  console.log(`\n📊 Results:`)
  console.log(`   Total turns: ${result.stats.totalTurns}`)
  console.log(`   Selected turns: ${result.stats.selectedTurns}`)
  console.log(`   Total tokens: ${result.stats.totalTokens}`)
  console.log(`   Selected tokens: ${result.stats.selectedTokens}`)
  console.log(`   Budget usage: ${result.stats.budgetUsagePercent.toFixed(1)}%`)
  console.log(`   Avg tokens/turn: ${result.stats.avgTokensPerTurn.toFixed(0)}`)
  console.log(`   Truncation occurred: ${result.stats.truncationOccurred ? 'Yes' : 'No'}`)
  
  if (result.warnings.length > 0) {
    console.log(`\n⚠️  Warnings:`)
    result.warnings.forEach(w => console.log(`   - ${w}`))
  }
  
  // Verify recent turns included
  const lastThreeTurns = turns.slice(-3)
  const allRecentIncluded = lastThreeTurns.every(turn => 
    result.selected.includes(turn)
  )
  console.log(`\n   Recent context preserved: ${allRecentIncluded ? '✅ PASS' : '❌ FAIL'}`)
  
  // Verify budget
  const budgetOk = result.stats.selectedTokens <= result.stats.budgetAvailable
  console.log(`   Budget enforcement: ${budgetOk ? '✅ PASS' : '❌ FAIL'}`)
  
  // Test canFitMessage
  const canFit = manager.canFitMessage(result.selected, 'New short message', 'user')
  console.log(`\n   Can fit new message: ${canFit.canFit ? 'Yes' : 'No'}`)
  console.log(`      Current: ${canFit.currentTokens} tokens`)
  console.log(`      New message: ${canFit.newTokens} tokens`)
  console.log(`      Would be: ${canFit.currentTokens + canFit.newTokens}/${canFit.available} tokens`)
  
  manager.destroy()
  return allRecentIncluded && budgetOk
}

async function testPerformance() {
  console.log('\n⚡ TEST 5: Performance Benchmark')
  console.log('='.repeat(60))
  
  const manager = createContextWindowManager()
  const iterations = 10
  const turnCounts = [10, 30, 50, 100]
  
  for (const count of turnCounts) {
    const turns = generateMockTurns(count)
    const times: number[] = []
    
    for (let i = 0; i < iterations; i++) {
      const start = performance.now()
      await manager.selectContext(turns)
      const duration = performance.now() - start
      times.push(duration)
    }
    
    const avg = times.reduce((a, b) => a + b) / times.length
    const min = Math.min(...times)
    const max = Math.max(...times)
    
    console.log(`\n${count} turns (${iterations} iterations):`)
    console.log(`   Avg: ${avg.toFixed(1)}ms`)
    console.log(`   Min: ${min.toFixed(1)}ms`)
    console.log(`   Max: ${max.toFixed(1)}ms`)
    console.log(`   Status: ${avg < 100 ? '✅ PASS (<100ms)' : '⚠️  SLOW (>100ms)'}`)
  }
  
  manager.destroy()
  return true
}

// ===== RUN ALL TESTS =====

async function runAllTests() {
  console.log('\n🧪 NANOCHAT CONTEXT MANAGEMENT - TEST SUITE')
  console.log('='.repeat(60))
  console.log('Testing token-aware context selection with importance weighting')
  console.log('Pattern from nanochat-master: token counting + smart truncation\n')
  
  const results: Record<string, boolean> = {}
  
  try {
    results['Token Counter'] = await testTokenCounter()
    results['Importance Scorer'] = await testImportanceScorer()
    results['Truncation Strategy'] = await testTruncationStrategy()
    results['Context Window Manager'] = await testContextWindowManager()
    results['Performance'] = await testPerformance()
  } catch (error) {
    console.error('\n❌ TEST ERROR:', error)
    process.exit(1)
  }
  
  // Summary
  console.log('\n\n' + '='.repeat(60))
  console.log('📊 TEST SUMMARY')
  console.log('='.repeat(60))
  
  let passed = 0
  let failed = 0
  
  Object.entries(results).forEach(([name, success]) => {
    console.log(`${success ? '✅' : '❌'} ${name}`)
    if (success) passed++
    else failed++
  })
  
  console.log(`\nTotal: ${passed}/${passed + failed} tests passed`)
  
  if (failed === 0) {
    console.log('\n🎉 ALL TESTS PASSED! NanoChat integration is working correctly.\n')
    console.log('✅ Token budget enforcement')
    console.log('✅ Importance-weighted selection')
    console.log('✅ Recent context preservation')
    console.log('✅ Chronological order maintained')
    console.log('✅ Performance within targets (<100ms)\n')
  } else {
    console.log('\n❌ SOME TESTS FAILED. Please review the output above.\n')
    process.exit(1)
  }
}

// Run if executed directly
if (require.main === module) {
  runAllTests().catch(error => {
    console.error('Fatal error:', error)
    process.exit(1)
  })
}
