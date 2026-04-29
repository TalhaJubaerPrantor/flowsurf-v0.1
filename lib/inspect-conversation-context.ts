/**
 * CONVERSATION CONTEXT INSPECTOR
 * 
 * View what's actually stored in Redis + PostgreSQL for your conversations
 * Shows the exact context that GPT-4 sees when processing queries
 * 
 * Usage: npx tsx lib/inspect-conversation-context.ts
 */

import { Redis } from '@upstash/redis'
import { createClient } from './supabase/client'
import * as dotenv from 'dotenv'
import * as path from 'path'

// Load environment variables from .env.local
dotenv.config({ path: path.join(__dirname, '..', '.env.local') })

async function inspectConversationContext() {
  console.log('\n🔍 CONVERSATION CONTEXT INSPECTOR\n')
  console.log('=' .repeat(80))

  try {
    // Initialize Redis client
    const redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    })

    console.log('\n🔎 Searching for all conversation keys in Redis...\n')
    
    // Get all memory keys (sorted sets for messages)
    const allKeys = await redis.keys('flowsurf:memory:*:messages')
    
    console.log(`Found ${allKeys.length} conversation(s) in Redis:\n`)
    
    if (allKeys.length === 0) {
      console.log('   ⚠️  No conversations found in Redis')
      console.log('   This might mean:')
      console.log('      - No chat messages have been sent yet')
      console.log('      - All conversations expired (7 day TTL)')
      console.log('\n' + '='.repeat(80))
      return
    }

    // Inspect each conversation
    for (const key of allKeys) {
      // Extract conversation ID from key: flowsurf:memory:{id}:messages
      const conversationId = key.replace('flowsurf:memory:', '').replace(':messages', '')
      
      console.log('─'.repeat(80))
      console.log(`\n📋 Conversation ID: ${conversationId}`)
      console.log(`   Redis Key: ${key}`)
      
      // Get all turns for this conversation (sorted set, newest first)
      const allTurnsRaw = await redis.zrange(key, 0, -1, { rev: true })
      const allTurns = allTurnsRaw.map((turn: any) => 
        typeof turn === 'string' ? JSON.parse(turn) : turn
      )
      
      console.log(`   Total messages: ${allTurns.length}`)
      
      if (allTurns.length > 0) {
        const userTurns = allTurns.filter((t: any) => t.type === 'user').length
        const assistantTurns = allTurns.filter((t: any) => t.type === 'assistant').length
        console.log(`   User: ${userTurns} | Assistant: ${assistantTurns}`)
        
        console.log(`\n   📜 ALL MESSAGES (newest to oldest):\n`)
        allTurns.forEach((turn: any, idx: number) => {
          const role = turn.type.toUpperCase().padEnd(10)
          const timestamp = turn.timestamp ? new Date(turn.timestamp).toLocaleString() : 'N/A'
          const preview = turn.content.substring(0, 100).replace(/\n/g, ' ')
          
          console.log(`   ${idx + 1}. [${role}] ${timestamp}`)
          console.log(`      "${preview}${turn.content.length > 100 ? '...' : ''}"`)
          
          if (turn.metadata && Object.keys(turn.metadata).length > 0) {
            console.log(`      Meta: ${JSON.stringify(turn.metadata)}`)
          }
          console.log()
        })
      }
    }

    // Check PostgreSQL summaries
    console.log('\n' + '='.repeat(80))
    console.log('\n📚 LONG-TERM MEMORY (PostgreSQL Summaries)\n')
    
    const supabase = createClient()
    const { data: summaries, error } = await supabase
      .from('conversation_memory_summaries')
      .select('*')
      .order('created_at', { ascending: false })
    
    if (error) {
      console.log('   ❌ Error fetching summaries:', error.message)
    } else if (!summaries || summaries.length === 0) {
      console.log('   ℹ️  No long-term summaries yet')
      console.log('   Summaries are created after ~100 messages via background job')
    } else {
      console.log(`   Total summaries: ${summaries.length}\n`)
      summaries.forEach((summary, idx) => {
        console.log(`   ${idx + 1}. Summary ID: ${summary.id}`)
        console.log(`      Conversation: ${summary.conversation_id}`)
        console.log(`      User: ${summary.user_id}`)
        console.log(`      Summary: ${summary.summary.substring(0, 150)}...`)
        console.log(`      Importance: ${summary.importance}`)
        console.log(`      Messages: ${summary.message_count}`)
        console.log(`      Created: ${new Date(summary.created_at).toLocaleString()}`)
        console.log()
      })
    }

    // Database connection status
    console.log('=' .repeat(80))
    console.log('\n🔌 DATABASE CONNECTION STATUS\n')
    
    try {
      const testKey = `test_${Date.now()}`
      await redis.set(testKey, 'test', { ex: 10 })
      await redis.del(testKey)
      console.log('✅ Redis (Upstash): Connected & Working')
    } catch (error) {
      console.log('❌ Redis (Upstash): Error -', error)
    }
    
    try {
      const { error } = await supabase.from('conversation_memory_summaries').select('id').limit(1)
      if (error) throw error
      console.log('✅ PostgreSQL (Supabase): Connected & Working')
    } catch (error) {
      console.log('❌ PostgreSQL (Supabase): Error -', error)
    }

    console.log('\n' + '='.repeat(80))
    console.log('\n✨ INSPECTION COMPLETE!\n')
    console.log('💡 Tips:')
    console.log('   - Each chat node has its own conversation ID (chatNodeId)')
    console.log('   - Redis stores the last 7 days of messages in sorted sets')
    console.log('   - NanoChat smart selection happens when chat processes a query')
    console.log('   - Long-term summaries are created by background jobs\n')

  } catch (error) {
    console.error('\n❌ Error during inspection:', error)
    if (error instanceof Error) {
      console.error('   Message:', error.message)
    }
  }
}

// Run the inspector
inspectConversationContext().catch(console.error)
