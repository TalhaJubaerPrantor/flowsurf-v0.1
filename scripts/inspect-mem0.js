#!/usr/bin/env node
/**
 * Lightweight Mem0 inspector script
 * - Does not import repository modules (avoids .ts import issues)
 * - Uses global fetch (Node 18+) to call Mem0's /memories/ endpoint
 *
 * Usage (PowerShell):
 * $env:MEM0_API_KEY="your_key_here"; node .\scripts\inspect-mem0.js "<namespace>"
 * Example namespace: "69585cf8-c818-4efa-b0a6-0f43af5269d3|018ad71b-...|1762973107255"
 */

const MEM0_API_BASE = 'https://api.mem0.ai/v1'

;(async function main() {
  try {
    const key = process.env.MEM0_API_KEY
    if (!key) {
      console.error('ERROR: MEM0_API_KEY environment variable is not set')
      process.exit(2)
    }

    const namespace = process.argv[2]
    if (!namespace) {
      console.error('Usage: node scripts/inspect-mem0.js "<namespace>"')
      console.error('Example namespace: user|canvas|chatNode')
      process.exit(2)
    }

    console.log('Fetching Mem0 memories for namespace:', namespace)

    const resp = await fetch(`${MEM0_API_BASE}/memories/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Token ${key}`
      },
      body: JSON.stringify({ user_id: namespace, limit: 50 })
    })

    if (!resp.ok) {
      const txt = await resp.text()
      console.error(`Mem0 API error [${resp.status}]: ${txt}`)
      process.exit(3)
    }

    const data = await resp.json()
    console.log('\n=== Mem0 Response ===')
    console.log(JSON.stringify(data, null, 2))

    if (Array.isArray(data.results)) {
      console.log(`\nFound ${data.results.length} memories (showing up to 10):`)
      data.results.slice(0, 10).forEach((m, i) => {
        console.log(`\n[${i + 1}] id=${m.id || 'n/a'} created_at=${m.created_at || 'n/a'}`)
        console.log(`memory: ${String(m.memory || m.content || '').substring(0, 400)}`)
        if (m.metadata) console.log(`metadata: ${JSON.stringify(m.metadata)}`)
      })
    }

    process.exit(0)
  } catch (err) {
    console.error('Inspect failed:', err)
    process.exit(1)
  }
})()
import Mem0DirectClient from '../lib/services/mem0-direct-client.js' // adjust path if needed
const client = new Mem0DirectClient(process.env.MEM0_API_KEY)

async function run() {
  const namespace = '69585cf8-c818-4efa-b0a6-0f43af5269d3|018ad71b-2a54-4cc6-a2bc-f9564189bb96|1762973107255'
  console.log('Fetching Mem0 memories for', namespace)
  const memories = await client.getMemories(namespace)
  console.log('Mem0 memories (latest):', memories.slice(0, 10))
}
run().catch(e => { console.error(e); process.exit(1) })