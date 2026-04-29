export interface MemoryInput {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  userId?: string
  metadata?: Record<string, any>
}

export interface MemorySearchInput {
  query: string
  userId?: string
  topK?: number
}

export interface Memory {
  id?: string
  memory?: string
  userId?: string
  metadata?: Record<string, any>
}

export class Mem0MemoryService {
  private baseUrl: string = process.env.MEM0_SERVICE_URL || 'http://localhost:5000'

  async searchMemories(input: MemorySearchInput): Promise<Memory[]> {
    try {
      const response = await fetch(`${this.baseUrl}/api/memory/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: input.query, user_id: input.userId, limit: input.topK || 10 }),
      })
      if (!response.ok) return []
      const data = await response.json()
      return data.results || []
    } catch (e) {
      console.error('Search error:', e)
      return []
    }
  }

  async recordConversation(userId: string, userMessage: string, assistantResponse: string, metadata?: Record<string, any>): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/api/memory/record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, user_message: userMessage, assistant_response: assistantResponse, metadata: metadata || {} }),
      })
    } catch (e) {
      console.error('Record error:', e)
    }
  }

  async addMemory(input: MemoryInput): Promise<void> {
    try {
      const content = input.messages.map(m => `${m.role}: ${m.content}`).join('\n')
      await fetch(`${this.baseUrl}/api/memory/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: input.userId, memory_content: content, metadata: input.metadata || {} }),
      })
    } catch (e) {
      console.error('Add error:', e)
    }
  }

  async getContextFromQuery(query: string, userId: string, topK: number = 5): Promise<{ contextText: string; memories: Memory[] }> {
    try {
      const response = await fetch(`${this.baseUrl}/api/memory/context`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, user_id: userId, limit: topK }),
      })
      if (!response.ok) return { contextText: '', memories: [] }
      const data = await response.json()
      return { contextText: data.context || '', memories: data.memories || [] }
    } catch (_e) {
      return { contextText: '', memories: [] }
    }
  }

  async getMemories(userId?: string, _pageSize: number = 20): Promise<Memory[]> {
    if (!userId) return []
    try {
      const response = await fetch(`${this.baseUrl}/api/memory/get`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, limit: _pageSize }),
      })
      if (!response.ok) return []
      const data = await response.json()
      return data.results || []
    } catch (_e) {
      return []
    }
  }

  async updateMemory(): Promise<Memory> { throw new Error('Not implemented') }
  async deleteMemory(): Promise<void> { }
  async getMemory(): Promise<Memory> { throw new Error('Not implemented') }
  async getMemoryHistory(): Promise<any[]> { throw new Error('Not implemented') }
  async deleteAllUserMemories(_userId: string): Promise<void> { }
  async submitMemoryFeedback(): Promise<void> { throw new Error('Not implemented') }
  async createMemoryExport(): Promise<string> { throw new Error('Not implemented') }
  async getMemoryExport(): Promise<Record<string, any>> { throw new Error('Not implemented') }
  async healthCheck(): Promise<boolean> { try { return (await fetch(`${this.baseUrl}/health`)).ok } catch { return false } }
}

let instance: Mem0MemoryService | null = null
export function getMem0MemoryService(): Mem0MemoryService {
  if (!instance) instance = new Mem0MemoryService()
  return instance
}
export default Mem0MemoryService
