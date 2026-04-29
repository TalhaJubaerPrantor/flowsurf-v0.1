/**
 * TypeScript types for document processing
 *
 * These types define the structure for document processing operations
 * in the TypeScript-based LlamaIndex implementation
 */

export interface DocumentChunk {
  content: string;
  metadata: {
    file_name?: string;
    file_type?: string;
    source?: string;
    node_id: string;
    user_id: string;
    canvas_id: string;
    content_hash: string;
    [key: string]: unknown;
  };
  pageNumber: number;
  chunkIndex: number;
  totalChunks: number;
}

export interface DocumentProcessRequest {
  node_id: string;
  file_url: string;
  file_name: string;
  file_type: string;
  user_id: string;
  canvas_id: string;
  is_low_cost_mode?: boolean;
}

export interface DocumentProcessResponse {
  success: boolean;
  node_id: string;
  chunks_created: number;
  pages_processed: number;
  processing_time: number;
  message: string;
}

export interface RetrievalResult {
  id: string;
  node_id: string;
  content: string;
  metadata: Record<string, unknown>;
  page_number: number;
  chunk_index: number;
  similarity: number;
}

export interface StreamChunk {
  type: 'content' | 'source' | 'error' | 'done';
  content?: string;
  source?: {
    file_name: string;
    page_number: number;
    chunk_index: number;
    similarity: number;
  };
}

export interface ChatQueryRequest {
  query: string;
  chat_node_id: string;
  user_id: string;
  canvas_id: string;
  connected_file_ids?: string[];
}

export interface ConnectedFileResponse {
  node_id: string;
  file_name: string;
  file_type: string;
  status: string;
  chunks_created: number;
  pages_processed: number;
}

export interface HealthResponse {
  status: string;
  message: string;
  services: {
    document_processor: boolean;
    rag_service: boolean;
    database: boolean;
  };
}
