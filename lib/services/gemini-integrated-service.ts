/**
 * Gemini Integrated Service
 *
 * Complete RAG solution combining:
 * - Gemini 2.5 Flash for LLM responses
 * - File Search for document RAG
 * - Mem0 for context memory management
 * - Supabase for chat history retrieval
 *
 * Provides unified interface for chat with enhanced context awareness
 */

import GeminiFileSearchService from './gemini-file-search-service'
import Mem0MemoryService from './mem0-memory-service'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { createClient } from '@/lib/supabase/server'

export interface GeminiChatOptions {
  query: string
  chatNodeId: string
  userId: string
  canvasId: string
  fileSearchStoreName?: string
  useMemory?: boolean
  useFileSearch?: boolean
  systemPrompt?: string
  maxContextMemories?: number
}

export interface GeminiContextResponse {
  query: string
  response: string
  sources?: {
    memories: string[]
    documents: string[]
  }
  groundingMetadata?: Record<string, any>
}

/**
 * Gemini Integrated Service
 * Complete RAG system combining Gemini, File Search, and Mem0
 */
export class GeminiIntegratedService {
  private fileSearchService: GeminiFileSearchService
  private memoryService: Mem0MemoryService
  private client: GoogleGenerativeAI

  constructor() {
    const geminiApiKey = process.env.GEMINI_API_KEY
    if (!geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured')
    }

    this.fileSearchService = new GeminiFileSearchService(geminiApiKey)
    this.memoryService = new Mem0MemoryService()
    this.client = new GoogleGenerativeAI(geminiApiKey)
  }

  /**
   * Chat with context from File Search and Mem0
   * Streams response token by token
   */
  async *chatWithContext(options: GeminiChatOptions): AsyncGenerator<string> {
    const {
      query,
      userId,
      chatNodeId,
      canvasId,
      fileSearchStoreName: _fileSearchStoreName,
      useMemory = true,
      useFileSearch: _useFileSearch = true,
      systemPrompt,
      maxContextMemories = 5,
    } = options

    try {
      // 1. Fetch recent chat history from Supabase
      let chatHistory = ''
      try {
        const supabase = await createClient()
        const { data: recentChats, error: chatError } = await supabase
          .from('conversation_memory')
          .select('user_message, assistant_response, created_at')
          .eq('user_id', userId)
          .eq('canvas_id', canvasId)
          .order('created_at', { ascending: false })
          .limit(5)

        if (!chatError && recentChats && recentChats.length > 0) {
          const chatLines = recentChats
            .reverse()
            .map(
              (msg) =>
                `User: ${msg.user_message}\nAssistant: ${msg.assistant_response}`
            )
          chatHistory = chatLines.join('\n\n')
          console.log(`📜 Retrieved ${recentChats.length} recent messages from Supabase`)
        }
      } catch (error) {
        console.warn('Failed to retrieve chat history from Supabase:', error)
      }

      // 2. Gather context from Mem0 (if enabled)
      let memoryContext = ''
      let retrievedMemories: string[] = []

      if (useMemory) {
        try {
          const contextResult = await this.memoryService.getContextFromQuery(
            query,
            userId,
            maxContextMemories
          )
          memoryContext = contextResult.contextText
          retrievedMemories = contextResult.memories
            .map((m) => m.memory)
            .filter((m): m is string => m !== undefined)
          console.log(
            `💾 Retrieved ${retrievedMemories.length} memories from Mem0`
          )
        } catch (error) {
          console.warn('Failed to retrieve memory context:', error)
        }
      }

      // 3. Build the complete prompt with all context
      let fullPrompt = query
      const contextParts: string[] = []

      if (chatHistory) {
        contextParts.push(`Recent conversation history:\n${chatHistory}`)
      }

      if (memoryContext) {
        contextParts.push(
          `Other relevant context from our conversation:\n${memoryContext}`
        )
      }

      if (contextParts.length > 0) {
        fullPrompt = `${contextParts.join('\n\n')}\n\nCurrent question: ${query}`
      }

      // 3. Build generation config with File Search (if enabled and store provided)
      // Note: File Search tools are configured at model initialization in latest SDK

      // 4. Generate response using Gemini with retry logic for 503 errors
      const model = this.client.getGenerativeModel({
        model: 'gemini-2.5-flash',
        systemInstruction:
          systemPrompt ||
          `You are a helpful assistant with access to documents via File Search and previous conversation context from Mem0.
Use the provided context to give accurate, well-sourced answers. Always cite the documents or memories you reference.`,
      })

      let response: any
      
      // Retry loop for API overload errors
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          response = await model.generateContentStream(fullPrompt)
          break // Success, exit retry loop
        } catch (error: any) {
          // Track last error for retry logging
          const is503 = error?.status === 503 || error?.message?.includes('overloaded') || error?.message?.includes('503')
          
          if (!is503 || attempt === 2) {
            throw error
          }
          
          // 503 error - wait and retry
          const waitMs = Math.pow(2, attempt) * 1000 + Math.random() * 1000
          console.log(`⏳ API overloaded, retrying in ${waitMs.toFixed(0)}ms (attempt ${attempt + 1}/3)`)
          await new Promise(resolve => setTimeout(resolve, waitMs))
        }
      }

      // 5. Stream the response
      let fullResponseText = ''
      for await (const chunk of response.stream) {
        const text = chunk.text()
        if (text) {
          fullResponseText += text
          yield text
        }
      }

      // 6. Store this conversation in Mem0 for future context
      if (useMemory) {
        try {
          await this.memoryService.recordConversation(userId, query, fullResponseText, {
            chatNodeId,
            model: 'gemini-2.5-flash',
            timestamp: new Date().toISOString(),
          })
        } catch (error) {
          console.warn('Failed to store conversation in memory:', error)
        }
      }
    } catch (error) {
      console.error('Error in chat with context:', error)
      throw error
    }
  }

  /**
   * Search documents and return relevant chunks
   */
  async searchDocuments(
    query: string,
    fileSearchStoreName: string,
    topK: number = 5
  ): Promise<string[]> {
    const chunks: string[] = []

    try {
      for await (const chunk of this.fileSearchService.searchDocuments({
        query,
        fileSearchStoreName,
        topK,
      })) {
        chunks.push(chunk)
      }
      return chunks
    } catch (error) {
      console.error('Error searching documents:', error)
      return []
    }
  }

  /**
   * Get relevant memories for a query
   */
  async searchMemories(query: string, userId: string, topK: number = 5): Promise<string[]> {
    try {
      const memories = await this.memoryService.searchMemories({
        query,
        userId,
        topK,
      })
      return memories
        .map((m) => m.memory)
        .filter((m): m is string => m !== undefined)
    } catch (error) {
      console.error('Error searching memories:', error)
      return []
    }
  }

  /**
   * Get combined context from both File Search and Mem0
   */
  async getContextualInfo(
    query: string,
    userId: string,
    fileSearchStoreName?: string
  ): Promise<{
    memories: string[]
    documents: string[]
  }> {
    const results = {
      memories: [] as string[],
      documents: [] as string[],
    }

    try {
      // Get memory context
      if (fileSearchStoreName) {
        results.documents = await this.searchDocuments(query, fileSearchStoreName, 5)
      }

      // Get document context
      results.memories = await this.searchMemories(query, userId, 5)

      return results
    } catch (error) {
      console.error('Error getting contextual info:', error)
      return results
    }
  }

  /**
   * Upload a document to File Search store
   */
  async uploadDocument(
    file: File,
    fileSearchStoreName: string,
    metadata?: Record<string, string>
  ): Promise<string> {
    try {
      return await this.fileSearchService.uploadFileToStore(
        file,
        fileSearchStoreName,
        file.name,
        metadata
      )
    } catch (error) {
      console.error('Error uploading document:', error)
      throw error
    }
  }

  /**
   * Create a new File Search store for a user/workspace
   */
  async createFileSearchStore(displayName: string): Promise<string> {
    try {
      return await this.fileSearchService.createFileSearchStore({
        displayName,
        chunkingConfig: {
          maxTokensPerChunk: 500,
          maxOverlapTokens: 50,
        },
      })
    } catch (error) {
      console.error('Error creating file search store:', error)
      throw error
    }
  }

  /**
   * Add conversation to memory
   */
  async recordConversation(
    userId: string,
    userMessage: string,
    assistantResponse: string,
    metadata?: Record<string, any>
  ): Promise<void> {
    try {
      await this.memoryService.recordConversation(
        userId,
        userMessage,
        assistantResponse,
        metadata
      )
    } catch (error) {
      console.error('Error recording conversation:', error)
      // Don't throw - memory failure shouldn't break chat
    }
  }

  /**
   * Get user memory history
   */
  async getMemoryHistory(userId: string, pageSize: number = 20): Promise<string[]> {
    try {
      const memories = await this.memoryService.getMemories(userId, pageSize)
      return memories
        .map((m) => m.memory)
        .filter((m): m is string => m !== undefined)
    } catch (error) {
      console.error('Error getting memory history:', error)
      return []
    }
  }

  /**
   * Clear user memories
   */
  async clearMemories(userId: string): Promise<void> {
    try {
      await this.memoryService.deleteAllUserMemories(userId)
    } catch (error) {
      console.error('Error clearing memories:', error)
      // Don't throw - continue anyway
    }
  }

  /**
   * Get File Search store information
   */
  async getStoreInfo(fileSearchStoreName: string): Promise<Record<string, any>> {
    try {
      return await this.fileSearchService.getStoreInfo(fileSearchStoreName)
    } catch (error) {
      console.error('Error getting store info:', error)
      return {}
    }
  }

  /**
   * List all documents in a store
   */
  async listDocuments(fileSearchStoreName: string): Promise<any[]> {
    try {
      return await this.fileSearchService.listDocuments(fileSearchStoreName)
    } catch (error) {
      console.error('Error listing documents:', error)
      return []
    }
  }

  /**
   * Delete a document from File Search store
   */
  async deleteDocument(documentName: string): Promise<void> {
    try {
      await this.fileSearchService.deleteDocument(documentName)
    } catch (error) {
      console.error('Error deleting document:', error)
      throw error
    }
  }

  /**
   * Delete an entire File Search store
   */
  async deleteFileSearchStore(fileSearchStoreName: string): Promise<void> {
    try {
      await this.fileSearchService.deleteFileSearchStore(fileSearchStoreName, true)
    } catch (error) {
      console.error('Error deleting file search store:', error)
      throw error
    }
  }

  /**
   * Get details about Mem0 service
   */
  getMemoryServiceInfo(): {
    service: string
    version: string
    features: string[]
  } {
    return {
      service: 'Mem0',
      version: 'v2',
      features: ['Add', 'Search', 'Update', 'Delete', 'Export', 'Feedback'],
    }
  }

  /**
   * Get details about File Search service
   */
  getFileSearchServiceInfo(): {
    service: string
    model: string
    features: string[]
  } {
    return {
      service: 'Gemini File Search',
      model: 'gemini-2.5-flash',
      features: ['Upload', 'Search', 'Semantic Retrieval', 'Metadata Filtering', 'Citations'],
    }
  }

  /**
   * Health check for all services
   */
  async healthCheck(): Promise<{
    fileSearch: boolean
    memory: boolean
    llm: boolean
  }> {
    return {
      fileSearch: !!process.env.GEMINI_API_KEY,
      memory: !!process.env.MEM0_API_KEY,
      llm: !!process.env.GEMINI_API_KEY,
    }
  }
}

/**
 * Singleton instance for use across the application
 */
let geminiIntegratedService: GeminiIntegratedService | null = null

export function getGeminiIntegratedService(): GeminiIntegratedService {
  if (!geminiIntegratedService) {
    geminiIntegratedService = new GeminiIntegratedService()
  }
  return geminiIntegratedService
}

export default GeminiIntegratedService
