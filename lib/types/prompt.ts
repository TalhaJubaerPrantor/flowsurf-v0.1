/**
 * Type definitions for single prompt node functionality
 * 
 * Supports multiple prompt modes including web search, code generation,
 * data analysis, document summary, translation, and general queries.
 */

/**
 * Available prompt modes for the single prompt node
 */
export type PromptMode = 
  | 'general'          // General query using GPT's knowledge
  | 'web_search'       // Web search using OpenAI web_search tool
  | 'code_generation'  // Code generation and programming help
  | 'data_analysis'    // Data analysis and insights
  | 'document_summary' // Document summarization
  | 'translation'      // Language translation
  | 'writing'          // Creative and professional writing

/**
 * Display configuration for each prompt mode
 */
export interface PromptModeConfig {
  id: PromptMode
  label: string
  icon: string // SVG path or icon identifier
  description: string
  placeholder: string
  systemPrompt?: string // Optional system prompt override
}

/**
 * Web search citation from OpenAI web_search tool
 */
export interface WebSearchCitation {
  type: 'url_citation'
  start_index: number
  end_index: number
  url: string
  title: string
}

/**
 * Web search source from OpenAI web_search tool
 */
export interface WebSearchSource {
  url: string
  title: string
  snippet?: string
}

/**
 * Web search action details
 */
export interface WebSearchAction {
  type: 'search' | 'open_page' | 'find_in_page'
  query?: string
  domains?: string[]
  sources?: WebSearchSource[]
}

/**
 * Streaming response chunk types
 */
export type StreamChunkType = 
  | 'content'      // Main response content
  | 'thinking'     // Model reasoning (for reasoning models)
  | 'search'       // Web search action
  | 'citation'     // URL citation
  | 'sources'      // Multiple sources
  | 'error'        // Error message
  | 'done'         // Stream complete

/**
 * Streaming response chunk
 */
export interface StreamChunk {
  type: StreamChunkType
  content?: string
  citation?: WebSearchCitation
  sources?: WebSearchSource[]
  search?: WebSearchAction
  error?: string
}

/**
 * Request payload for prompt execution
 */
export interface PromptExecuteRequest {
  prompt: string
  mode: PromptMode
  nodeId: string
  userId?: string
  canvasId?: string
  // Context from connected nodes
  context?: string
  // Optional web search configuration
  webSearchConfig?: {
    allowedDomains?: string[]
    userLocation?: {
      type: 'approximate'
      country?: string
      city?: string
      region?: string
      timezone?: string
    }
  }
}

/**
 * Response from prompt execution
 */
export interface PromptExecuteResponse {
  success: boolean
  content?: string
  citations?: WebSearchCitation[]
  sources?: WebSearchSource[]
  error?: string
}

/**
 * Node data structure for prompt node
 */
export interface PromptNodeData {
  label: string
  canvasId: string
  userId: string
  nodeType: 'prompt'
  // Execution state
  prompt?: string
  mode?: PromptMode
  response?: string
  isExecuted?: boolean
  isLoading?: boolean
  // Web search results
  citations?: WebSearchCitation[]
  sources?: WebSearchSource[]
  error?: string
}
