#!/usr/bin/env node
// Test the new multi-topic retrieval logic by querying DB directly
// Usage: node scripts/test-multi-topic-retrieval.js

require('dotenv').config({ path: '.env.local' })

const { createClient } = require('@supabase/supabase-js')

async function main() {
  const userId = '69585cf8-c818-4efa-b0a6-0f43af5269d3'
  const canvasId = 'a392f85f-3f44-4200-b3bb-bcb5fbf5b145'
  const chatNodeId = '1763050096883'
  
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
  const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
  
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('Missing Supabase credentials')
    process.exit(1)
  }
  
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
  
  console.log('\n🧪 Testing multi-topic retrieval logic\n')
  
  // Step 1: Extract query keywords
  const query = 'what was my startup idea?'
  const queryKeywords = query.toLowerCase().match(/\b(idea|startup|project|cost|implement|pdf|chat|app)\b/g) || []
  console.log('📌 Query keywords:', queryKeywords)
  
  // Step 2: Get all user topics (from metadata.topic_cluster)
  const { data: allTurns, error: allErr } = await supabase
    .from('conversation_turns')
    .select('metadata')
    .eq('user_id', userId)
    .eq('canvas_id', canvasId)
    .order('created_at', { ascending: false })
    .limit(50)
  
  if (allErr) {
    console.error('Error fetching topics:', allErr)
    return
  }
  
  const allTopics = [...new Set(allTurns.map(t => t.metadata?.topic_cluster).filter(t => t && t !== 'general'))]
  console.log('📚 All user topics:', allTopics)
  
  // Step 3: Find query-relevant topics
  const relevantTopics = allTopics.filter(topic => {
    const topicLower = topic.toLowerCase()
    return queryKeywords.some(kw => topicLower.includes(kw))
  })
  console.log('🎯 Query-relevant topics:', relevantTopics)
  
  // Step 4: Retrieve memories from relevant topics
  if (relevantTopics.length > 0) {
    // Fetch all turns, then filter by metadata.topic_cluster in memory
    const { data: allMems, error: memErr } = await supabase
      .from('conversation_turns')
      .select('*')
      .eq('user_id', userId)
      .eq('canvas_id', canvasId)
      .order('importance', { ascending: false })
      .limit(50)
    
    if (memErr) {
      console.error('Error fetching memories:', memErr)
      return
    }
    
    // Filter by relevant topics
    const memories = allMems.filter(m => relevantTopics.includes(m.metadata?.topic_cluster)).slice(0, 10)
    
    console.log(`\n✅ Retrieved ${memories.length} memories from ${relevantTopics.length} topics`)
    
    console.log('\n📝 Topic Memories:')
    memories.forEach((m, i) => {
      console.log(`\n${i + 1}. [${m.metadata?.topic_cluster}] ${m.role}:`)
      console.log(`   Importance: ${m.importance}`)
      console.log(`   Summary: ${m.summary}`)
      if (m.role === 'user') {
        console.log(`   Content: ${m.content_clean}`)
      } else {
        console.log(`   Content (first 200 chars): ${m.content_clean.substring(0, 200)}...`)
      }
    })
    
    // Check if PDF-to-chat idea was retrieved
    const hasPdfChatIdea = memories.some(m => 
      m.metadata?.topic_cluster === 'pdf_to_chat_startup' || 
      m.content_clean.toLowerCase().includes('pdf to chat')
    )
    
    if (hasPdfChatIdea) {
      console.log('\n🎉 SUCCESS: PDF-to-chat startup idea was retrieved!')
    } else {
      console.log('\n❌ FAIL: PDF-to-chat startup idea was NOT retrieved')
    }
  } else {
    console.log('\n❌ No query-relevant topics found')
  }
}

main().catch(console.error)
