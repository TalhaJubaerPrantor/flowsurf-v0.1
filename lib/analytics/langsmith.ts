import { Client } from 'langsmith'

export interface StartRunOptions {
  name: string
  inputs?: Record<string, unknown>
  metadata?: Record<string, unknown>
  tags?: string[]
  runType?: 'chain' | 'llm' | 'tool' | 'retriever'
}

export interface RunHandle {
  runId: string | null
  startedAt: number
}

export interface FinishRunOptions {
  runId: string | null
  outputs?: Record<string, unknown>
  usage?: Record<string, unknown>
  error?: unknown
  latencyMs?: number
}

let cachedClient: Client | null = null

function getClient(): Client | null {
  if (!process.env.LANGSMITH_API_KEY) {
    return null
  }

  if (!cachedClient) {
    cachedClient = new Client({
      apiKey: process.env.LANGSMITH_API_KEY,
      apiUrl: process.env.LANGSMITH_ENDPOINT
    })
  }

  return cachedClient
}

export async function startLangSmithRun(options: StartRunOptions): Promise<RunHandle> {
  try {
    const client = getClient()
    if (!client) {
      return { runId: null, startedAt: Date.now() }
    }

    // Generate a UUID for the run since createRun returns void in langsmith 0.3.1
    const runId = crypto.randomUUID()

    await client.createRun({
      id: runId,
      name: options.name,
      inputs: options.inputs ?? {},
      project_name: process.env.LANGSMITH_PROJECT,
      run_type: options.runType ?? 'chain',
      start_time: new Date().toISOString(),
      extra: {
        ...(options.metadata ? { metadata: options.metadata } : {}),
        ...(options.tags ? { tags: options.tags } : { tags: ['flowsurf'] })
      }
    })

    return { runId, startedAt: Date.now() }
  } catch (error) {
    console.warn('[LangSmith] Failed to start run:', error)
    return { runId: null, startedAt: Date.now() }
  }
}

export async function finishLangSmithRun(options: FinishRunOptions): Promise<void> {
  try {
    const client = getClient()
    if (!client || !options.runId) {
      return
    }

    await client.updateRun(options.runId, {
      outputs: options.outputs ?? {},
      error: options.error
        ? options.error instanceof Error
          ? options.error.message
          : String(options.error)
        : undefined,
      end_time: new Date().toISOString(),
      extra: {
        ...(options.usage ? { usage: options.usage } : {}),
        ...(options.latencyMs ? { latency_ms: options.latencyMs } : {})
      }
    })
  } catch (error) {
    console.warn('[LangSmith] Failed to finish run:', error)
  }
}
