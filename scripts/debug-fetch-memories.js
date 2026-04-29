#!/usr/bin/env node
// Debug script: fetch conversation_turns, conversation_memory and Mem0 memories
// Usage:
//  node scripts/debug-fetch-memories.js --userId=<userId> --canvasId=<canvasId> --chatNodeId=<chatNodeId>

// Load .env.local for local dev (if present)
try {
  require('dotenv').config({ path: '.env.local' })
} catch (e) {
  // continue if dotenv not available
}

const { createClient } = require('@supabase/supabase-js')
const fetch = global.fetch || require('node-fetch')

function getEnv(name) {
  const v = process.env[name]
  if (!v) {
    console.error(`Missing env var: ${name}`)
    process.exit(1)
  }
  return v
}

async function main() {
  const args = require('minimist')(process.argv.slice(2))
  const userId = args.userId || args.user || process.env.DEBUG_USER_ID
  const canvasId = args.canvasId || args.canvas || process.env.DEBUG_CANVAS_ID
  const chatNodeId = args.chatNodeId || args.nodeId || process.env.DEBUG_CHAT_NODE_ID

  if (!userId || !canvasId || !chatNodeId) {
    console.error('Usage: node scripts/debug-fetch-memories.js --userId=<userId> --canvasId=<canvasId> --chatNodeId=<chatNodeId>')
    process.exit(1)
  }

  const SUPABASE_URL = getEnv('NEXT_PUBLIC_SUPABASE_URL')
  const SUPABASE_SERVICE_ROLE_KEY = getEnv('SUPABASE_SERVICE_ROLE_KEY')
  const MEM0_API_KEY = process.env.MEM0_API_KEY || ''
  const MEM0_API_BASE = process.env.MEM0_API_BASE || 'https://api.mem0.ai/v1'

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

  console.log('\n=== Fetching conversation_turns rows ===')
  const { data: turns, error: turnsErr } = await supabase
    .from('conversation_turns')
    .select('*')
    .eq('user_id', userId)
    .eq('canvas_id', canvasId)
    .eq('chat_node_id', chatNodeId)
    .order('created_at', { ascending: false })
    .limit(200)

  if (turnsErr) {
    console.error('Error querying conversation_turns:', turnsErr)
  } else {
    console.log(`Found ${turns.length} conversation_turns rows`)
    for (const t of turns) {
      console.log('\n---')
      console.log('id:', t.id)
      console.log('created_at:', t.created_at)
      console.log('role:', t.role)
      console.log('intent:', t.intent)
      console.log('importance:', t.importance)
      console.log('summary:', (t.summary || '').substring(0, 400))
      console.log('metadata:', JSON.stringify(t.metadata || {}, null, 2))
      console.log('content_clean:', (t.content_clean || '').substring(0, 800))
      console.log('content_raw:', (t.content_raw || '').substring(0, 800))
    }
  }

  console.log('\n=== Fetching conversation_memory rows (raw chat turns) ===')
  const { data: memRows, error: memErr } = await supabase
    .from('conversation_memory')
    .select('*')
    .eq('user_id', userId)
    .eq('canvas_id', canvasId)
    .eq('chat_node_id', chatNodeId)
    .order('created_at', { ascending: false })
    .limit(200)

  if (memErr) {
    console.error('Error querying conversation_memory:', memErr)
  } else {
    console.log(`Found ${memRows.length} conversation_memory rows`)
    for (const m of memRows) {
      console.log('\n---')
      console.log('id:', m.id)
      console.log('created_at:', m.created_at)
      console.log('user_message:', (m.user_message || '').substring(0, 800))
      console.log('assistant_message:', (m.assistant_message || '').substring(0, 800))
      console.log('metadata:', JSON.stringify(m.metadata || {}, null, 2))
    }
  }

  if (!MEM0_API_KEY) {
    console.warn('\nMEM0_API_KEY not set - skipping Mem0 fetch (set MEM0_API_KEY env var to enable)')
    process.exit(0)
  }

  console.log('\n=== Fetching Mem0 memories for user ===')
  const mem0Namespace = `${userId}|${canvasId}|${chatNodeId}`
  try {
    // First try: list endpoint (older client used POST /memories/)
    let resp = await fetch(`${MEM0_API_BASE}/memories/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Token ${MEM0_API_KEY}`
      },
      body: JSON.stringify({ user_id: mem0Namespace, limit: 200 })
    })

    if (!resp.ok) {
      // Try fallback: search endpoint
      const bodyText = await resp.text().catch(() => '')
      console.warn('Mem0 list endpoint failed, trying search endpoint:', resp.status, bodyText)

      resp = await fetch(`${MEM0_API_BASE}/memories/search/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Token ${MEM0_API_KEY}`
        },
        body: JSON.stringify({ user_id: mem0Namespace, query: chatNodeId, limit: 200 })
      })
    }

    if (!resp.ok) {
      console.error('Mem0 API error (both list and search endpoints):', resp.status, await resp.text())
      process.exit(1)
    }

    const json = await resp.json()
    const memResults = json.results || json || []
    console.log(`Mem0 returned ${memResults.length} memories for user ${userId}`)

    // Print full Mem0 response for debugging (forensic inspection)
    try {
      console.log('\n=== Full Mem0 response ===')
      console.log(JSON.stringify(json, null, 2))
    } catch (e) {
      console.warn('Failed to stringify full Mem0 response:', e)
    }

    // Filter by canvasId/chatNodeId in metadata (support both camelCase and snake_case)
    const filtered = memResults.filter(m => {
      const meta = m.metadata || {}
      // Check both naming conventions
      return (
        meta.canvas_id === canvasId || 
        meta.canvasId === canvasId ||
        meta.chat_node_id === chatNodeId || 
        meta.chatNodeId === chatNodeId ||
        (m.memory && m.memory.includes(String(chatNodeId)))
      )
    })

    console.log(`Filtered to ${filtered.length} memories matching canvas/chatNode`)
    for (const m of filtered) {
      console.log('\n--- Full Mem0 memory object ---')
      try {
        console.log(JSON.stringify(m, null, 2))
      } catch (e) {
        // Fallback to previous, safer prints
        console.log('id:', m.id)
        console.log('created_at:', m.created_at)
        console.log('memory:', (m.memory || '').substring(0, 800))
        console.log('metadata:', JSON.stringify(m.metadata || {}, null, 2))
      }
    }
  } catch (err) {
    console.error('Mem0 fetch failed:', err)
  }
}

main().catch(err => { console.error(err); process.exit(1) })
