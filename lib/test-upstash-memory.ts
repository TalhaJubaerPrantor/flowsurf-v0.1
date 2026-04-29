/**
 * TEST SCRIPT: Upstash Redis Memory System
 * 
 * Verifies that the RedisMemoryManager works with Upstash serverless Redis.
 * Tests all core operations: addMemory, getRecentMemories, getConversationStats, clearConversation.
 * 
 * SETUP:
 * 1. Ensure .env.local has:
 *    UPSTASH_REDIS_REST_URL=https://your-endpoint.upstash.io
 *    UPSTASH_REDIS_REST_TOKEN=your_token_here
 * 
 * 2. Run: tsx lib/test-upstash-memory.ts
 * 
 * EXPECTED OUTPUT:
 * ✅ All tests pass with <50ms retrieval latency
 */

import * as dotenv from 'dotenv'
import { resolve } from 'path'

// Load .env.local BEFORE importing RedisMemoryManager
dotenv.config({ path: resolve(process.cwd(), '.env.local') })

import { RedisMemoryManager } from './services/memory/redis-memory'
import type { MemoryRecord } from './services/memory/types'

async function testUpstashMemory() {
  console.log('🧪 Testing Upstash Redis Memory System\n')
  
  // Initialize manager
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL || 'dummy-url'
  const manager = new RedisMemoryManager(redisUrl, {
    ttlDays: 7,
    maxMemoriesPerConversation: 100
  })
  
  const conversationId = `test-conversation-${Date.now()}`
  const userId = 'test-user-123'
  
  console.log(`📌 Conversation ID: ${conversationId}\n`)
  
  // Test 1: Add memories
  console.log('Test 1: Adding 5 conversation turns...')
  const startAdd = Date.now()
  
  const turns = [
    { role: 'user', content: 'Hello! Can you help me with a task?' },
    { role: 'assistant', content: 'Of course! I\'d be happy to help. What task do you need assistance with?' },
    { role: 'user', content: 'I need to analyze some data from a PDF document.' },
    { role: 'assistant', content: 'I can help with that. Please upload the PDF document.' },
    { role: 'user', content: 'Here it is. Can you explain figure 1?' }
  ]
  
  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i]
    const record: MemoryRecord = {
      user_id: userId,
      conversation_id: conversationId,
      timestamp: new Date(Date.now() - (turns.length - i) * 1000), // Stagger timestamps
      message_type: turn.role as 'user' | 'assistant',
      content: turn.content,
      metadata: {
        canvas_id: 'test-canvas-123',
        topic: 'PDF Analysis',
        importance: 0.7 + (i * 0.05)
      }
    }
    await manager.addMemory(record)
  }
  
  const addDuration = Date.now() - startAdd
  console.log(`   ✅ Added 5 turns in ${addDuration}ms (${(addDuration/5).toFixed(1)}ms avg)\n`)
  
  // Test 2: Retrieve recent memories
  console.log('Test 2: Retrieving recent memories...')
  const startRetrieve = Date.now()
  
  const recentMemories = await manager.getRecentMemories(conversationId, {
    k: 10,
    time_window: 24 // 24 hours
  })
  
  const retrieveDuration = Date.now() - startRetrieve
  console.log(`   ✅ Retrieved ${recentMemories.length} memories in ${retrieveDuration}ms`)
  console.log(`   📊 Performance: ${retrieveDuration < 50 ? '✅ EXCELLENT' : retrieveDuration < 150 ? '⚠️  ACCEPTABLE' : '❌ SLOW'} (<50ms target)\n`)
  
  console.log('   Recent conversation turns:')
  recentMemories.slice(-3).forEach((mem, idx) => {
    const preview = mem.content.substring(0, 60) + (mem.content.length > 60 ? '...' : '')
    console.log(`   ${idx + 1}. [${mem.message_type}] ${preview}`)
  })
  console.log('')
  
  // Test 3: Get conversation stats
  console.log('Test 3: Getting conversation statistics...')
  const stats = await manager.getConversationStats(conversationId)
  console.log(`   ✅ Total turns: ${stats.total_turns}`)
  console.log(`   📅 Oldest message: ${stats.oldest_message?.toLocaleString() || 'N/A'}`)
  console.log(`   📅 Newest message: ${stats.newest_message?.toLocaleString() || 'N/A'}\n`)
  
  // Test 4: Time window filtering
  console.log('Test 4: Testing time window filtering...')
  const veryRecentMemories = await manager.getRecentMemories(conversationId, {
    k: 10,
    time_window: 0.001 // Only last few seconds
  })
  console.log(`   ✅ Recent messages (last few seconds): ${veryRecentMemories.length}`)
  console.log(`   📊 Time filtering: ${veryRecentMemories.length < recentMemories.length ? '✅ WORKING' : '⚠️  CHECK TIME LOGIC'}\n`)
  
  // Test 5: Verify data integrity
  console.log('Test 5: Verifying data integrity...')
  const firstMemory = recentMemories[0]
  const validations = [
    { check: 'Has conversation_id', pass: firstMemory.conversation_id === conversationId },
    { check: 'Has message_type', pass: ['user', 'assistant'].includes(firstMemory.message_type) },
    { check: 'Has content', pass: firstMemory.content.length > 0 },
    { check: 'Has timestamp', pass: firstMemory.timestamp instanceof Date },
    { check: 'Has metadata', pass: firstMemory.metadata !== undefined }
  ]
  
  validations.forEach(v => {
    console.log(`   ${v.pass ? '✅' : '❌'} ${v.check}`)
  })
  console.log('')
  
  // Test 6: Clear conversation
  console.log('Test 6: Clearing conversation...')
  await manager.clearConversation(conversationId)
  
  const clearedMemories = await manager.getRecentMemories(conversationId, { k: 10 })
  console.log(`   ✅ Memories after clear: ${clearedMemories.length}`)
  console.log(`   📊 Clear operation: ${clearedMemories.length === 0 ? '✅ SUCCESS' : '❌ FAILED'}\n`)
  
  // Cleanup
  await manager.disconnect()
  
  // Summary
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('📊 TEST SUMMARY')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log(`✅ Add performance: ${addDuration}ms for 5 records`)
  console.log(`✅ Retrieval performance: ${retrieveDuration}ms`)
  console.log(`✅ Retrieved memories: ${recentMemories.length}/${turns.length}`)
  console.log(`✅ Time filtering: ${veryRecentMemories.length} recent vs ${recentMemories.length} total`)
  console.log(`✅ Data integrity: ${validations.filter(v => v.pass).length}/${validations.length} checks passed`)
  console.log(`✅ Clear operation: ${clearedMemories.length === 0 ? 'SUCCESS' : 'FAILED'}`)
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')
  
  const allTestsPassed = 
    recentMemories.length === turns.length &&
    stats.total_turns === turns.length &&
    validations.every(v => v.pass) &&
    clearedMemories.length === 0 &&
    retrieveDuration < 150
  
  if (allTestsPassed) {
    console.log('🎉 ALL TESTS PASSED! Upstash Redis memory system is working correctly.')
    console.log(`   Performance: ${retrieveDuration < 50 ? 'EXCELLENT' : 'ACCEPTABLE'}`)
  } else {
    console.log('⚠️  SOME TESTS FAILED - Check output above for details')
  }
  
  return allTestsPassed
}

// Run tests
testUpstashMemory()
  .then(success => {
    process.exit(success ? 0 : 1)
  })
  .catch(error => {
    console.error('❌ Test failed with error:', error)
    process.exit(1)
  })
