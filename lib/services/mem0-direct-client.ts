/**
 * Mem0 API Client - Direct Integration with Mem0 Cloud
 * 
 * This is the TRUE direct integration that calls Mem0 API directly
 * without any intermediate Python service. Uses official Mem0 v1 API.
 * 
 * https://docs.mem0.ai/api-reference
 */

const MEM0_API_BASE = 'https://api.mem0.ai/v1'
const MEM0_API_KEY = process.env.MEM0_API_KEY || ''

export interface Memory {
  id?: string
  memory?: string
  created_at?: string
  updated_at?: string
  hash?: string
}

export interface AddMemoryRequest {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  user_id?: string
  metadata?: Record<string, any>
}

export interface SearchMemoryRequest {
  query: string
  user_id?: string
  limit?: number
}

export interface ContextRequest {
  query: string
  user_id?: string
  limit?: number
}

export class Mem0DirectClient {
  private apiKey: string = MEM0_API_KEY
  private baseUrl: string = MEM0_API_BASE

  constructor(apiKey?: string) {
    if (apiKey) {
      this.apiKey = apiKey
    }
    
    if (!this.apiKey) {
      console.warn('⚠️ MEM0_API_KEY not configured - memory operations will fail')
    }
  }

  /**
   * Make a request to Mem0 API
   */
  private async request<T>(
    method: string,
    endpoint: string,
    body?: any
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`
    
    try {
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Token ${this.apiKey}`
        },
        body: body ? JSON.stringify(body) : undefined
      })

      if (!response.ok) {
        const error = await response.text()
        console.error(`❌ Mem0 API error [${response.status}]: ${error}`)
        throw new Error(`Mem0 API error: ${response.status} ${error}`)
      }

      return await response.json()
    } catch (error) {
      console.error(`❌ Mem0 API request failed: ${error}`)
      throw error
    }
  }

  /**
   * Add memory - accepts messages from conversation
   */
  async addMemory(request: AddMemoryRequest): Promise<void> {
    try {
      console.log(`💾 Adding memory for user: ${request.user_id}`)
      
      await this.request<void>(
        'POST',
        '/memories/',
        {
          messages: request.messages,
          user_id: request.user_id,
          metadata: request.metadata
        }
      )
      
      console.log(`✅ Memory added successfully`)
    } catch (error) {
      console.error('Error adding memory:', error)
      throw error
    }
  }

  /**
   * Search for memories
   */
  async searchMemories(request: SearchMemoryRequest): Promise<Memory[]> {
    try {
      console.log(`🔍 Searching memories for: "${request.query}"`)
      
      const response = await this.request<{ results: Memory[] }>(
        'POST',
        '/memories/search/',
        {
          query: request.query,
          user_id: request.user_id,
          limit: request.limit || 5
        }
      )

      const memories = response.results || []
      console.log(`   Found ${memories.length} memories`)
      
      return memories
    } catch (error) {
      console.error('Error searching memories:', error)
      return []
    }
  }

  /**
   * Get context for a query (combines search + formatting)
   */
  async getContext(request: ContextRequest): Promise<{ context: string; memories: Memory[] }> {
    try {
      const memories = await this.searchMemories({
        query: request.query,
        user_id: request.user_id,
        limit: request.limit || 5
      })

      // Format memories into context string
      let context = ''
      if (memories.length > 0) {
        context = '## Previous Conversation Context:\n'
        memories.forEach((m, i) => {
          context += `${i + 1}. ${m.memory}\n`
        })
      }

      return { context, memories }
    } catch (error) {
      console.error('Error getting context:', error)
      return { context: '', memories: [] }
    }
  }

  /**
   * Get all memories for a user
   * Uses GET endpoint to retrieve memories list
   */
  async getMemories(userId?: string): Promise<Memory[]> {
    try {
      if (!userId) return []
      
      console.log(`📖 Retrieving memories for user: ${userId}`)
      
      // Use GET request with query params for retrieving memory list
      const url = `${this.baseUrl}/memories/?user_id=${encodeURIComponent(userId)}&limit=20`
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Token ${this.apiKey}`
        }
      })

      if (!response.ok) {
        const error = await response.text()
        console.error(`❌ Mem0 API error [${response.status}]: ${error}`)
        return []
      }

      const data = await response.json() as { results: Memory[] }
      return data.results || []
    } catch (error) {
      console.error('Error getting memories:', error)
      return []
    }
  }

  /**
   * Delete a specific memory
   */
  async deleteMemory(memoryId: string): Promise<void> {
    try {
      console.log(`🗑️ Deleting memory: ${memoryId}`)
      
      await this.request(
        'DELETE',
        `/memories/${memoryId}/`,
        undefined
      )
      
      console.log(`✅ Memory deleted`)
    } catch (error) {
      console.error('Error deleting memory:', error)
      throw error
    }
  }

  /**
   * Delete all memories for a user
   */
  async deleteAllMemories(userId: string): Promise<void> {
    try {
      console.log(`🗑️ Deleting all memories for user: ${userId}`)
      
      await this.request(
        'DELETE',
        '/memories/',
        {
          user_id: userId
        }
      )
      
      console.log(`✅ All memories deleted`)
    } catch (error) {
      console.error('Error deleting all memories:', error)
      throw error
    }
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/memories/`, {
        method: 'POST',
        headers: {
          'Authorization': `Token ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          user_id: 'health-check',
          limit: 1
        })
      })
      
      return response.ok
    } catch {
      return false
    }
  }
}

// Export singleton instance
export const mem0Client = new Mem0DirectClient()

export default Mem0DirectClient
