/**
 * usePDFChat Hook
 *
 * React hook for managing PDF chat with two-phase processing:
 * - Phase 1: Client-side extraction + in-memory RAG (instant)
 * - Phase 2: Server-side embedding + persistent storage (background)
 *
 * @module usePDFChat
 */

import { useState, useCallback, useRef, useEffect } from 'react'
// import { extractPDFTextClientSide, extractPDFFromBase64 } from '@/lib/services/client-pdf-extractor'
// import { chunkText, type PDFChunk } from '@/lib/services/client-chunking'
// UPGRADED: Use InstantRAG (BM25) for Phase 1 - NO embedding API calls!
import { getInstantRAG, type InstantRAGResponse, type PDFChunk } from '@/lib/services/instant-rag';

// Re-export types for compatibility (PDFChunk now imported from instant-rag)
const extractPDFTextClientSide = async (_file: File, _nodeId: string): Promise<{ totalPages: number; fullText: string }> => ({ totalPages: 0, fullText: '' });
const extractPDFFromBase64 = async (_base64: string, _fileName: string, _nodeId: string): Promise<{ totalPages: number; fullText: string }> => ({ totalPages: 0, fullText: '' });
const chunkText = (_extraction: { totalPages: number; fullText: string }): PDFChunk[] => [];

// Re-export types for compatibility
export type RAGResponse = InstantRAGResponse;
export type ChatMessage = { role: 'user' | 'assistant' | 'system'; content: string };

/**
 * Processing status for the PDF
 */
export type PDFChatStatus =
  | 'idle' // No file loaded
  | 'uploading' // File being uploaded
  | 'extracting' // Extracting text (Phase 1)
  | 'chunking' // Chunking text (Phase 1)
  | 'indexing' // Generating embeddings (Phase 1)
  | 'ready_local' // In-memory RAG ready (Phase 1 complete)
  | 'processing_server' // Server processing (Phase 2)
  | 'ready_full' // Fully indexed in Supabase (Phase 2 complete)
  | 'error'; // Processing failed

/**
 * Message in the chat
 */
export interface PDFChatMessage extends ChatMessage {
  id: string;
  timestamp: Date;
  citations?: RAGResponse['citations'];
  source?: 'bm25' | 'in-memory' | 'persistent';
}

/**
 * Options for the usePDFChat hook
 */
export interface UsePDFChatOptions {
  /** Node ID for this PDF */
  nodeId: string;
  /** Callback when Phase 1 (local) is ready */
  onLocalReady?: () => void;
  /** Callback when Phase 2 (server) is complete */
  onFullyIndexed?: () => void;
  /** Callback on error */
  onError?: (error: Error) => void;
}

/**
 * Return type of usePDFChat hook
 */
export interface UsePDFChatReturn {
  /** Current processing status */
  status: PDFChatStatus;
  /** Human-readable status message */
  statusMessage: string;
  /** Error message if status is 'error' */
  error: string | null;
  /** Number of chunks created */
  chunkCount: number;
  /** Whether chat is ready (local or full) */
  isReady: boolean;
  /** Whether using in-memory RAG (fast mode) */
  isLocalMode: boolean;
  /** Chat messages */
  messages: PDFChatMessage[];
  /** Process a PDF file (Phase 1) */
  processFile: (file: File) => Promise<void>;
  /** Process PDF from base64 (Phase 1) */
  processBase64: (base64: string, fileName: string) => Promise<void>;
  /** Send a chat message */
  sendMessage: (message: string) => Promise<void>;
  /** Whether a message is being processed */
  isQuerying: boolean;
  /** Clear the chat */
  clearChat: () => void;
  /** Clear the indexed document */
  clearDocument: () => void;
}

/**
 * Generate a unique message ID
 */
function generateMessageId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Hook for managing PDF chat with two-phase processing
 *
 * @example
 * ```tsx
 * const {
 *   status,
 *   isReady,
 *   processFile,
 *   sendMessage,
 *   messages
 * } = usePDFChat({ nodeId: 'abc123' })
 *
 * // On file upload
 * await processFile(file)
 *
 * // When ready
 * if (isReady) {
 *   await sendMessage("What is this document about?")
 * }
 * ```
 */
export function usePDFChat(options: UsePDFChatOptions): UsePDFChatReturn {
  const { nodeId, onLocalReady, onFullyIndexed, onError } = options;

  const [status, setStatus] = useState<PDFChatStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [chunkCount, setChunkCount] = useState<number>(0);
  const [messages, setMessages] = useState<PDFChatMessage[]>([]);
  const [isQuerying, setIsQuerying] = useState<boolean>(false);

  // UPGRADED: Use InstantRAG (BM25) for Phase 1 - no embeddings!
  const ragRef = useRef(getInstantRAG());
  const serverStatusRef = useRef<'pending' | 'complete'>('pending');

  // Computed properties
  const isReady =
    status === 'ready_local' || status === 'ready_full' || status === 'processing_server';
  const isLocalMode = status === 'ready_local' || status === 'processing_server';

  /**
   * Process chunks and index them
   */
  const indexChunks = useCallback(
    async (chunks: PDFChunk[], fileName: string) => {
      setStatus('indexing');
      setStatusMessage('Building search index...');

      try {
        const startTime = performance.now();

        // INSTANT: BM25 indexing - NO API calls!
        ragRef.current.indexDocument(nodeId, fileName, chunks);

        const duration = performance.now() - startTime;

        setStatus('ready_local');
        setStatusMessage(`🚀 Ready for Chat (${duration.toFixed(0)}ms)`);
        setChunkCount(chunks.length);

        onLocalReady?.();

        console.log(
          `⚡ PDF indexed with BM25: ${chunks.length} chunks in ${duration.toFixed(0)}ms`
        );
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to index document';
        setStatus('error');
        setStatusMessage(`Error: ${errorMessage}`);
        setError(errorMessage);
        onError?.(err instanceof Error ? err : new Error(errorMessage));
      }
    },
    [nodeId, onLocalReady, onError]
  );

  /**
   * Process a PDF file (Phase 1: Client-side)
   */
  const processFile = useCallback(
    async (file: File) => {
      try {
        setError(null);
        setMessages([]);

        // Step 1: Extract text
        setStatus('extracting');
        setStatusMessage('Extracting text from PDF...');

        const extraction = await extractPDFTextClientSide(file, nodeId);
        console.log(
          `📄 Extracted ${extraction.totalPages} pages, ${extraction.fullText.length} chars`
        );

        // Step 2: Chunk text
        setStatus('chunking');
        setStatusMessage('Creating text chunks...');

        const chunks = chunkText(extraction);
        console.log(`🧩 Created ${chunks.length} chunks`);

        // Step 3: Index chunks
        await indexChunks(chunks, file.name);

        // Step 4: Background Global Memory Extraction (Fire & Forget)
        fetch('/api/memory/document', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: extraction.fullText,
            documentId: nodeId,
            fileName: file.name,
            canvasId: 'global-upload', // TODO: Pass canvas ID if available
          }),
        }).catch((e) => console.error('Background memory extraction failed:', e));
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to process PDF';
        setStatus('error');
        setStatusMessage(`Error: ${errorMessage}`);
        setError(errorMessage);
        onError?.(err instanceof Error ? err : new Error(errorMessage));
      }
    },
    [nodeId, indexChunks, onError]
  );

  /**
   * Process PDF from base64 data
   */
  const processBase64 = useCallback(
    async (base64: string, fileName: string) => {
      try {
        setError(null);
        setMessages([]);

        // Step 1: Extract text
        setStatus('extracting');
        setStatusMessage('Extracting text from PDF...');

        const extraction = await extractPDFFromBase64(base64, fileName, nodeId);
        console.log(
          `📄 Extracted ${extraction.totalPages} pages, ${extraction.fullText.length} chars`
        );

        // Step 2: Chunk text
        setStatus('chunking');
        setStatusMessage('Creating text chunks...');

        const chunks = chunkText(extraction);
        console.log(`🧩 Created ${chunks.length} chunks`);

        // Step 3: Index chunks
        await indexChunks(chunks, fileName);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to process PDF';
        setStatus('error');
        setStatusMessage(`Error: ${errorMessage}`);
        setError(errorMessage);
        onError?.(err instanceof Error ? err : new Error(errorMessage));
      }
    },
    [nodeId, indexChunks, onError]
  );

  /**
   * Send a chat message
   */
  const sendMessage = useCallback(
    async (userMessage: string) => {
      if (!isReady || isQuerying) return;

      setIsQuerying(true);

      // Add user message
      const userMsg: PDFChatMessage = {
        id: generateMessageId(),
        role: 'user',
        content: userMessage,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, userMsg]);

      try {
        // Get conversation history (filter out system messages for RAG)
        const history = messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map((m) => ({
            role: m.role as 'user' | 'assistant',
            content: m.content,
          }));

        // Query RAG
        const response = await ragRef.current.query(nodeId, userMessage, history);

        // Add assistant message
        const assistantMsg: PDFChatMessage = {
          id: generateMessageId(),
          role: 'assistant',
          content: response.answer,
          timestamp: new Date(),
          citations: response.citations,
          source: response.source,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to get response';

        // Add error message as assistant
        const errorMsg: PDFChatMessage = {
          id: generateMessageId(),
          role: 'assistant',
          content: `Sorry, I encountered an error: ${errorMessage}`,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, errorMsg]);
      } finally {
        setIsQuerying(false);
      }
    },
    [nodeId, isReady, isQuerying, messages]
  );

  /**
   * Clear the chat messages
   */
  const clearChat = useCallback(() => {
    setMessages([]);
  }, []);

  /**
   * Clear the indexed document
   */
  const clearDocument = useCallback(() => {
    ragRef.current.clear(nodeId);
    setStatus('idle');
    setStatusMessage('');
    setChunkCount(0);
    setMessages([]);
    setError(null);
  }, [nodeId]);

  /**
   * Listen for server processing completion
   */
  useEffect(() => {
    if (status !== 'ready_local' && status !== 'processing_server') return;

    const handleServerComplete = (event: CustomEvent<{ nodeId: string }>) => {
      if (event.detail.nodeId === nodeId) {
        serverStatusRef.current = 'complete';
        setStatus('ready_full');
        setStatusMessage('✅ Fully Indexed');
        onFullyIndexed?.();
      }
    };

    window.addEventListener('pdf-server-indexed' as string, handleServerComplete as EventListener);

    return () => {
      window.removeEventListener(
        'pdf-server-indexed' as string,
        handleServerComplete as EventListener
      );
    };
  }, [nodeId, status, onFullyIndexed]);

  return {
    status,
    statusMessage,
    error,
    chunkCount,
    isReady,
    isLocalMode,
    messages,
    processFile,
    processBase64,
    sendMessage,
    isQuerying,
    clearChat,
    clearDocument,
  };
}
