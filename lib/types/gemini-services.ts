/**
 * Gemini Services Type Definitions
 *
 * Complete TypeScript interfaces for type-safe usage
 * throughout the application
 */

// ============================================================================
// AI Service Types
// ============================================================================

export type AIServiceType = 'openai' | 'gemini' | 'claude'

export interface AIServiceConfig {
  service: AIServiceType
  model: string
  useFileSearch: boolean
  useMemory: boolean
  fileSearchStoreName?: string
  metadata?: Record<string, unknown>
}

export interface ChatNodeSettings {
  chatNodeId: string
  aiService: AIServiceType
  model: string
  useFileSearch: boolean
  useMemory: boolean
  fileSearchStoreId?: string
  systemPrompt?: string
  maxContextMemories?: number
  responseTemperature?: number
  maxTokens?: number
  enableCitations?: boolean
  enableStreaming?: boolean
  metadata?: Record<string, unknown>
}

// ============================================================================
// File Search Types
// ============================================================================

export interface FileSearchStoreConfig {
  displayName: string
  chunkingConfig?: {
    maxTokensPerChunk: number
    maxOverlapTokens: number
  }
}

export interface FileSearchStore {
  name: string // Format: fileSearchStores/xxx
  displayName: string
  createTime: string
  updateTime: string
  activeDocumentsCount: number
  pendingDocumentsCount: number
  failedDocumentsCount: number
  sizeBytes: number
}

export interface FileSearchDocument {
  name: string // Format: fileSearchStores/xxx/documents/yyy
  displayName: string
  customMetadata?: Array<{
    key: string
    value: string | number
  }>
  updateTime: string
  createTime: string
  state: 'STATE_UNSPECIFIED' | 'STATE_PENDING' | 'STATE_ACTIVE' | 'STATE_FAILED'
  sizeBytes: number
  mimeType: string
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
  relevantChunks: Array<{
    content: string
    sourceIndex: number
  }>
  score?: number
}

export interface UploadProgress {
  status: 'pending' | 'processing' | 'completed' | 'failed'
  progress?: number
  error?: string
}

// ============================================================================
// Memory Types
// ============================================================================

export interface MemoryInput {
  messages: Array<{
    role: 'user' | 'assistant'
    content: string
  }>
  userId?: string
  appId?: string
  metadata?: Record<string, unknown>
  version?: 'v1' | 'v2'
}

export interface Memory {
  id: string
  memory: string
  userId?: string
  metadata?: Record<string, unknown>
  categories?: string[]
  created_at: string
  updated_at: string
}

export interface MemorySearchInput {
  query: string
  userId?: string
  topK?: number
  filters?: Record<string, unknown>
  version?: 'v1' | 'v2'
}

export interface MemorySearchResult {
  results: Memory[]
  count?: number
}

export interface MemoryFeedback {
  memoryId: string
  feedback: 'POSITIVE' | 'NEGATIVE' | 'VERY_NEGATIVE'
  feedbackReason?: string
}

// ============================================================================
// Chat Types
// ============================================================================

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  timestamp?: string
  sources?: Array<{
    name: string
    url?: string
    content?: string
  }>
  isError?: boolean
}

export interface ChatNodeData {
  label?: string
  messages?: ChatMessage[]
  userId?: string
  canvasId?: string
  nodeType?: string
  aiService?: AIServiceType
  useFileSearch?: boolean
  useMemory?: boolean
  fileSearchStoreName?: string
  systemPrompt?: string
  maxContextMemories?: number
  temperature?: number
  [key: string]: any
}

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
  groundingMetadata?: Record<string, unknown>
}

// ============================================================================
// Context Types
// ============================================================================

export interface ContextInfo {
  memories: string[]
  documents: string[]
}

export interface ContextResult {
  contextText: string
  memories: Memory[]
}

// ============================================================================
// API Types
// ============================================================================

export interface GeminiQueryRequest {
  query: string
  chatNodeId: string
  userId: string
  canvasId: string
  fileSearchStoreName?: string
  useFileSearch?: boolean
  useMemory?: boolean
  systemPrompt?: string
}

export interface ServiceStatus {
  status: 'ok' | 'error'
  services: {
    fileSearch: boolean
    memory: boolean
    llm: boolean
  }
  fileSearchInfo?: ServiceInfo
  memoryInfo?: ServiceInfo
  error?: string
}

export interface ServiceInfo {
  service: string
  model?: string
  version?: string
  features?: string[]
}

// ============================================================================
// Database Types
// ============================================================================

export interface GeminiFileSearchStoreRow {
  id: string
  store_name: string
  store_display_name: string
  user_id: string
  canvas_id?: string
  workspace_id?: string
  is_active: boolean
  documents_count: number
  store_size_bytes: number
  last_updated_at?: string
  created_at: string
  updated_at: string
}

export interface GeminiDocumentRow {
  id: string
  document_name: string
  document_display_name: string
  original_file_name: string
  file_size_bytes?: number
  mime_type?: string
  store_id: string
  status: 'pending' | 'processing' | 'active' | 'failed'
  error_message?: string
  custom_metadata: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface MemoryContextRow {
  id: string
  memory_id: string
  chat_node_id: string
  user_id: string
  canvas_id?: string
  memory_content?: string
  memory_summary?: string
  relevance_score?: number
  usage_count: number
  last_used_at?: string
  memory_type: string
  metadata: Record<string, unknown>
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface ChatNodeSettingsRow {
  id: string
  chat_node_id: string
  ai_service: AIServiceType
  model: string
  use_file_search: boolean
  use_memory: boolean
  file_search_store_id?: string
  system_prompt?: string
  max_context_memories: number
  response_temperature: number
  max_tokens: number
  enable_citations: boolean
  enable_streaming: boolean
  metadata: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface GeminiAPIUsageRow {
  id: string
  user_id: string
  chat_node_id?: string
  service: 'file_search' | 'memory' | 'llm'
  endpoint?: string
  method?: string
  tokens_used?: number
  input_tokens?: number
  output_tokens?: number
  estimated_cost: number
  status_code?: number
  error_message?: string
  created_at: string
  response_time_ms?: number
}

// ============================================================================
// Hook Types
// ============================================================================

export interface UseGeminiChatOptions {
  fileSearchStoreName?: string
  systemPrompt?: string
  maxContextMemories?: number
  autoRecord?: boolean // Auto-record to memory
}

export interface UseGeminiChatState {
  isLoading: boolean
  error?: string
  response: string
  contextUsed?: ContextInfo
}

// ============================================================================
// Error Types
// ============================================================================

export class GeminiServiceError extends Error {
  constructor(
    message: string,
    public code: string,
    public details?: Record<string, unknown>
  ) {
    super(message)
    this.name = 'GeminiServiceError'
  }
}

export class FileSearchError extends GeminiServiceError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'FILE_SEARCH_ERROR', details)
    this.name = 'FileSearchError'
  }
}

export class MemoryError extends GeminiServiceError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'MEMORY_ERROR', details)
    this.name = 'MemoryError'
  }
}

export class ConfigurationError extends GeminiServiceError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'CONFIGURATION_ERROR', details)
    this.name = 'ConfigurationError'
  }
}

// ============================================================================
// Utility Types
// ============================================================================

export type AsyncGenerator<T> = {
  [Symbol.asyncIterator](): AsyncIterator<T>
}

export interface StreamChunk {
  type: 'text' | 'error' | 'end'
  content: string
  metadata?: Record<string, unknown>
}

export type StreamHandler = (chunk: StreamChunk) => void

// ============================================================================
// Configuration Types
// ============================================================================

export interface GeminiConfig {
  apiKey: string
  baseUrl?: string
  timeout?: number
  retryCount?: number
  retryDelay?: number
}

export interface Mem0Config {
  apiKey: string
  orgId: string
  projectId: string
  baseUrl?: string
  timeout?: number
  retryCount?: number
}

export interface GeminiServicesConfig {
  gemini: GeminiConfig
  mem0: Mem0Config
  defaultModel?: string
  enableLogging?: boolean
  logLevel?: 'debug' | 'info' | 'warn' | 'error'
}

// ============================================================================
// All types are defined in this file for single source of truth
// ============================================================================
