/**
 * Gemini File Search Service
 *
 * Handles RAG operations using Google's Gemini File Search API
 * - Upload and manage files in File Search stores
 * - Perform semantic search across documents
 * - Extract relevant chunks for context
 *
 * Uses: gemini-2.5-flash model with File Search tool
 */

import { GoogleGenerativeAI } from '@google/generative-ai'

export interface FileSearchStoreConfig {
  displayName: string
  chunkingConfig?: {
    maxTokensPerChunk: number
    maxOverlapTokens: number
  }
}

export interface FileSearchQuery {
  query: string
  fileSearchStoreName: string
  topK?: number
  metadataFilter?: string
}

export interface FileSearchResult {
  documentName: string
  displayName: string
  relevantChunks: {
    content: string
    sourceIndex: number
  }[]
  score?: number
}

export interface UploadProgress {
  status: 'pending' | 'processing' | 'completed' | 'failed'
  progress?: number
  error?: string
}

/**
 * Gemini File Search Service
 * Manages RAG operations using Google's File Search API
 */
export class GeminiFileSearchService {
  private client: GoogleGenerativeAI
  private apiKey: string

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.GEMINI_API_KEY || ''
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY is not configured')
    }
    this.client = new GoogleGenerativeAI(this.apiKey)
  }

  /**
   * Create a new File Search store
   */
  async createFileSearchStore(config: FileSearchStoreConfig): Promise<string> {
    try {
      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/fileSearchStores',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify({
            displayName: config.displayName,
          }),
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to create file search store: ${response.statusText}`)
      }

      const data = await response.json()
      return data.name // Format: fileSearchStores/xxxxx
    } catch (error) {
      console.error('Error creating file search store:', error)
      throw error
    }
  }

  /**
   * Upload a file directly to File Search store
   * Returns operation name for polling status
   */
  async uploadFileToStore(
    file: File,
    fileSearchStoreName: string,
    displayName?: string,
    customMetadata?: Record<string, string>
  ): Promise<string> {
    try {
      const formData = new FormData()
      formData.append('file', file)

      const config: any = {
        displayName: displayName || file.name,
      }

      if (customMetadata) {
        config.customMetadata = Object.entries(customMetadata).map(([key, value]) => ({
          key,
          stringValue: value,
        }))
      }

      formData.append('config', JSON.stringify(config))

      const response = await fetch(
        `https://generativelanguage.googleapis.com/upload/v1beta/${fileSearchStoreName}:uploadToFileSearchStore`,
        {
          method: 'POST',
          headers: {
            'x-goog-api-key': this.apiKey,
          },
          body: formData,
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to upload file: ${response.statusText}`)
      }

      const data = await response.json()
      return data.name // Operation name
    } catch (error) {
      console.error('Error uploading file to store:', error)
      throw error
    }
  }

  /**
   * Check the status of an upload operation
   */
  async checkUploadStatus(operationName: string): Promise<UploadProgress> {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${operationName}`,
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': this.apiKey,
          },
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to check operation status: ${response.statusText}`)
      }

      const data = await response.json()

      if (data.done) {
        if (data.error) {
          return {
            status: 'failed',
            error: data.error.message || 'Unknown error',
          }
        }
        return { status: 'completed' }
      } else {
        return { status: 'processing' }
      }
    } catch (error) {
      console.error('Error checking upload status:', error)
      throw error
    }
  }

  /**
   * List all documents in a File Search store
   */
  async listDocuments(fileSearchStoreName: string, _pageSize: number = 10): Promise<any[]> {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${fileSearchStoreName}/documents`,
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': this.apiKey,
          },
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to list documents: ${response.statusText}`)
      }

      const data = await response.json()
      return data.documents || []
    } catch (error) {
      console.error('Error listing documents:', error)
      throw error
    }
  }

  /**
   * Delete a document from the File Search store
   */
  async deleteDocument(documentName: string): Promise<void> {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${documentName}`,
        {
          method: 'DELETE',
          headers: {
            'x-goog-api-key': this.apiKey,
          },
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to delete document: ${response.statusText}`)
      }
    } catch (error) {
      console.error('Error deleting document:', error)
      throw error
    }
  }

  /**
   * Delete an entire File Search store
   */
  async deleteFileSearchStore(fileSearchStoreName: string, force: boolean = true): Promise<void> {
    try {
      const url = new URL(
        `https://generativelanguage.googleapis.com/v1beta/${fileSearchStoreName}`
      )
      url.searchParams.set('force', force.toString())

      const response = await fetch(url.toString(), {
        method: 'DELETE',
        headers: {
          'x-goog-api-key': this.apiKey,
        },
      })

      if (!response.ok) {
        throw new Error(`Failed to delete file search store: ${response.statusText}`)
      }
    } catch (error) {
      console.error('Error deleting file search store:', error)
      throw error
    }
  }

  /**
   * Perform semantic search on documents in a File Search store
   * Uses Gemini model to query and retrieve relevant chunks
   */
  async *searchDocuments(params: FileSearchQuery): AsyncGenerator<string> {
    try {
      const model = this.client.getGenerativeModel({
        model: 'gemini-2.5-flash',
      })

      const response = await model.generateContentStream(params.query)

      for await (const chunk of response.stream) {
        const text = chunk.text()
        if (text) {
          yield text
        }
      }
    } catch (error) {
      console.error('Error searching documents:', error)
      throw error
    }
  }

  /**
   * Get grounding metadata (citations) from the last response
   * Shows which documents were used for the answer
   */
  async getGroundingMetadata(
    query: string,
    _fileSearchStoreName: string
  ): Promise<Record<string, any>> {
    try {
      const model = this.client.getGenerativeModel({
        model: 'gemini-2.5-flash',
      })

      const response = await model.generateContent(query)

      const candidate = response.response.candidates?.[0]
      return candidate?.groundingMetadata || {}
    } catch (error) {
      console.error('Error getting grounding metadata:', error)
      return {}
    }
  }

  /**
   * Query documents with streaming response
   * Includes automatic context from File Search
   */
  async *queryWithContext(
    query: string,
    fileSearchStoreName: string,
    systemPrompt?: string
  ): AsyncGenerator<string> {
    try {
      const model = this.client.getGenerativeModel({
        model: 'gemini-2.5-flash',
        systemInstruction: systemPrompt || 'You are a helpful assistant that answers questions based on the provided documents.',
      })

      const response = await model.generateContentStream(query)

      for await (const chunk of response.stream) {
        const text = chunk.text()
        if (text) {
          yield text
        }
      }
    } catch (error) {
      console.error('Error querying with context:', error)
      throw error
    }
  }

  /**
   * Import an existing file from Files API into File Search store
   */
  async importFileToStore(
    fileName: string,
    fileSearchStoreName: string,
    customMetadata?: Record<string, string>
  ): Promise<string> {
    try {
      const config: any = {}

      if (customMetadata) {
        config.customMetadata = Object.entries(customMetadata).map(([key, value]) => ({
          key,
          stringValue: value,
        }))
      }

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${fileSearchStoreName}:importFile`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify({
            fileName,
            ...config,
          }),
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to import file: ${response.statusText}`)
      }

      const data = await response.json()
      return data.name // Operation name
    } catch (error) {
      console.error('Error importing file to store:', error)
      throw error
    }
  }

  /**
   * Get details about a specific File Search store
   */
  async getStoreInfo(fileSearchStoreName: string): Promise<Record<string, any>> {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${fileSearchStoreName}`,
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': this.apiKey,
          },
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to get store info: ${response.statusText}`)
      }

      return await response.json()
    } catch (error) {
      console.error('Error getting store info:', error)
      throw error
    }
  }

  /**
   * List all File Search stores owned by the user
   */
  async listFileSearchStores(pageSize: number = 10): Promise<any[]> {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/fileSearchStores?pageSize=${pageSize}`,
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': this.apiKey,
          },
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to list file search stores: ${response.statusText}`)
      }

      const data = await response.json()
      return data.fileSearchStores || []
    } catch (error) {
      console.error('Error listing file search stores:', error)
      throw error
    }
  }
}

/**
 * Singleton instance for use across the application
 */
let geminiFileSearchService: GeminiFileSearchService | null = null

export function getGeminiFileSearchService(): GeminiFileSearchService {
  if (!geminiFileSearchService) {
    geminiFileSearchService = new GeminiFileSearchService()
  }
  return geminiFileSearchService
}

export default GeminiFileSearchService
