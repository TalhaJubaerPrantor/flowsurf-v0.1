import { trace, SpanStatusCode } from "@opentelemetry/api";

/**
 * Kreuzberg Client - TypeScript wrapper for Kreuzberg document extraction service
 *
 * Provides type-safe interface to the Kreuzberg Python service for document
 * extraction with OCR, table extraction, and chunking support.
 *
 * @module kreuzberg-client
 *
 * @example
 * ```typescript
 * import { kreuzbergClient } from './kreuzberg-client';
 *
 * const result = await kreuzbergClient.extractDocument({
 *   fileUrl: 'https://storage.supabase.co/...',
 *   enableOcr: true,
 *   enableChunking: true
 * });
 *
 * if (result.success) {
 *   console.log('Content:', result.content);
 *   console.log('Tables:', result.tables);
 * }
 * ```
 */

// =====================================================
// TYPES
// =====================================================

export interface ExtractDocumentParams {
    /** URL of the file to extract */
    fileUrl?: string;
    /** File blob for direct upload */
    fileBlob?: Blob;
    /** Original file name */
    fileName?: string;
    /** Enable OCR for scanned documents */
    enableOcr?: boolean;
    /** OCR backend: tesseract, easyocr, paddleocr */
    ocrBackend?: 'tesseract' | 'easyocr' | 'paddleocr';
    /** OCR language code (e.g., 'eng', 'deu') */
    ocrLanguage?: string;
    /** Enable text chunking for RAG */
    enableChunking?: boolean;
    /** Chunk size in tokens */
    chunkSize?: number;
    /** Overlap between chunks */
    chunkOverlap?: number;
    /** Chunking strategy: fixed, page, or 10_pages */
    chunkingStrategy?: 'fixed' | 'page' | '10_pages';
}

export interface TableData {
    /** Page number where table was found */
    page_number: number | null;
    /** Table index within the document */
    table_index: number;
    /** Number of rows */
    rows: number;
    /** Number of columns */
    columns: number;
    /** Table as markdown */
    markdown: string;
    /** Raw cell data */
    cells?: string[][];
}

export interface ChunkData {
    /** Chunk index */
    index: number;
    /** Chunk text content */
    content: string;
    /** Character start position */
    char_start: number;
    /** Character end position */
    char_end: number;
    /** Estimated token count */
    token_count?: number;
    /** Page numbers this chunk spans */
    page_numbers?: number[];
}

export interface ExtractMetadata {
    /** Total page count */
    page_count: number | null;
    /** Number of tables found */
    tables_found: number;
    /** Number of chunks created */
    chunks_created: number;
    /** Whether OCR was used */
    ocr_used: boolean;
    /** Processing time in milliseconds */
    processing_time_ms: number;
    /** Original file name */
    file_name: string;
    /** MIME type */
    file_type: string;
    /** Detected languages */
    detected_languages?: string[];
}

export interface ExtractResponse {
    /** Whether extraction succeeded */
    success: boolean;
    /** Extracted text content */
    content: string;
    /** Extraction metadata */
    metadata: ExtractMetadata;
    /** Extracted tables */
    tables: TableData[];
    /** Text chunks (if chunking enabled) */
    chunks: ChunkData[];
    /** Error message if failed */
    error?: string;
}

export interface HealthResponse {
    /** Service status */
    status: 'healthy' | 'degraded' | 'unhealthy';
    /** Service version */
    version: string;
    /** Whether Kreuzberg library is available */
    kreuzberg_available: boolean;
    /** Whether OCR is available */
    ocr_available: boolean;
    /** Uptime in seconds */
    uptime_seconds: number;
}

export interface StatsResponse {
    /** Documents processed */
    documents_processed: number;
    /** Total pages processed */
    total_pages_processed: number;
    /** OCR operations count */
    ocr_operations: number;
    /** Tables extracted count */
    tables_extracted: number;
    /** Average processing time */
    average_processing_time_ms: number;
    /** Uptime in hours */
    uptime_hours: number;
}

// =====================================================
// CLIENT CLASS
// =====================================================

export class KreuzbergClient {
    private baseUrl: string;
    private timeout: number;

    constructor(baseUrl?: string) {
        // Determine base URL based on environment
        if (baseUrl) {
            this.baseUrl = baseUrl;
        } else if (typeof window !== 'undefined') {
            // Client-side: use relative URL or env variable
            this.baseUrl =
                process.env.NEXT_PUBLIC_KREUZBERG_URL || 'http://127.0.0.1:8003';
        } else {
            // Server-side: use env variable or default
            this.baseUrl = process.env.KREUZBERG_URL || 'http://127.0.0.1:8003';
        }

        console.log(`🔌 [KreuzbergClient] Resolved baseUrl: ${this.baseUrl} (Config: ${process.env.KREUZBERG_URL || 'default'})`);
        this.timeout = 300000; // 5 minutes for large documents
    }

    /**
     * Check if Kreuzberg service is healthy
     */
    async getServiceHealth(): Promise<HealthResponse> {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        try {
            const response = await fetch(`${this.baseUrl}/health`, {
                method: 'GET',
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`Health check failed: ${response.statusText}`);
            }

            return await response.json();
        } catch (error) {
            clearTimeout(timeoutId);
            console.error(`❌ [KreuzbergClient] Health check failed at ${this.baseUrl}:`, error instanceof Error ? error.message : error);
            return {
                status: 'unhealthy',
                version: 'unknown',
                kreuzberg_available: false,
                ocr_available: false,
                uptime_seconds: 0,
            };
        }
    }

    /**
     * Check if service is available
     */
    async isAvailable(): Promise<boolean> {
        try {
            const health = await this.getServiceHealth();
            const available = health.status === 'healthy';
            if (!available) {
                console.warn(`⚠️ [Kreuzberg] Service unavailable. Status: ${health.status}`);
            }
            return available;
        } catch (error) {
            console.error(`❌ [Kreuzberg] Connection check failed:`, error);
            return false;
        }
    }

    /**
     * Extract content from a document URL
     *
     * @param params - Extraction parameters
     * @returns Extracted content with metadata
     */
    async extractDocument(params: ExtractDocumentParams): Promise<ExtractResponse> {
        const tracer = trace.getTracer('flowsurf');
        const span = tracer.startSpan('DocumentExtractor.extract', {
            attributes: {
                'openinference.span.kind': 'TOOL',
                'input.value': params.fileUrl || params.fileName || 'unknown file',
            }
        });

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);

        try {
            let result: ExtractResponse;

            // Use URL-based extraction if file URL provided
            if (params.fileUrl) {
                // Convert params to URLSearchParams for application/x-www-form-urlencoded
                const formData = new URLSearchParams();
                formData.append('file_url', params.fileUrl);
                if (params.enableOcr) formData.append('enable_ocr', 'true');
                if (params.ocrBackend) formData.append('ocr_backend', params.ocrBackend);
                if (params.ocrLanguage) formData.append('ocr_language', params.ocrLanguage);
                if (params.enableChunking) formData.append('enable_chunking', 'true');
                if (params.chunkSize) formData.append('chunk_size', params.chunkSize.toString());
                if (params.chunkOverlap) formData.append('chunk_overlap', params.chunkOverlap.toString());
                if (params.chunkingStrategy) formData.append('chunking_strategy', params.chunkingStrategy);

                console.log(`🔌 [Kreuzberg] Connecting to: ${this.baseUrl}/extract`);
                const response = await fetch(`${this.baseUrl}/extract`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded',
                    },
                    body: formData.toString(),
                    signal: controller.signal,
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    throw new Error(`Extraction failed: ${response.status} - ${errorText}`);
                }

                result = await response.json();
            }
            // Use upload-based extraction for file blob
            else if (params.fileBlob) {
                const formData = new FormData();
                formData.append(
                    'file',
                    params.fileBlob,
                    params.fileName || 'document'
                );
                formData.append('enable_ocr', String(params.enableOcr ?? false));
                formData.append('ocr_backend', params.ocrBackend ?? 'tesseract');
                formData.append('ocr_language', params.ocrLanguage ?? 'eng');
                formData.append('enable_chunking', String(params.enableChunking ?? false));
                formData.append('chunk_size', String(params.chunkSize ?? 512));
                formData.append('chunk_overlap', String(params.chunkOverlap ?? 50));
                formData.append('chunking_strategy', params.chunkingStrategy ?? 'page');

                const response = await fetch(`${this.baseUrl}/extract/upload`, {
                    method: 'POST',
                    body: formData,
                    signal: controller.signal,
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    throw new Error(`Upload extraction failed: ${response.status} - ${errorText}`);
                }

                result = await response.json();
            } else {
                throw new Error('Either fileUrl or fileBlob must be provided');
            }

            clearTimeout(timeoutId);

            if (result.success) {
                span.setAttribute('output.value', JSON.stringify({
                    char_count: result.content?.length || 0,
                    chunk_count: result.chunks?.length || 0,
                    table_count: result.tables?.length || 0,
                    metadata: result.metadata
                }));
            }

            span.end();
            return result;
        } catch (error) {
            clearTimeout(timeoutId);
            span.recordException(error as Error);
            span.setStatus({ code: SpanStatusCode.ERROR });
            span.end();

            if (error instanceof Error && error.name === 'AbortError') {
                return {
                    success: false,
                    content: '',
                    metadata: {
                        page_count: null,
                        tables_found: 0,
                        chunks_created: 0,
                        ocr_used: false,
                        processing_time_ms: 0,
                        file_name: params.fileName || 'unknown',
                        file_type: 'unknown',
                    },
                    tables: [],
                    chunks: [],
                    error: 'Request timeout',
                };
            }

            return {
                success: false,
                content: '',
                metadata: {
                    page_count: null,
                    tables_found: 0,
                    chunks_created: 0,
                    ocr_used: false,
                    processing_time_ms: 0,
                    file_name: params.fileName || 'unknown',
                    file_type: 'unknown',
                },
                tables: [],
                chunks: [],
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    }

    /**
     * Extract with OCR enabled (convenience method)
     */
    async extractWithOcr(
        params: Omit<ExtractDocumentParams, 'enableOcr'>
    ): Promise<ExtractResponse> {
        return this.extractDocument({
            ...params,
            enableOcr: true,
        });
    }

    /**
     * Extract and chunk (convenience method for RAG)
     */
    async extractForRag(
        params: Omit<ExtractDocumentParams, 'enableChunking'> & {
            chunkSize?: number;
            chunkOverlap?: number;
        }
    ): Promise<ExtractResponse> {
        return this.extractDocument({
            ...params,
            enableChunking: true,
            chunkSize: params.chunkSize ?? 512,
            chunkOverlap: params.chunkOverlap ?? 50,
        });
    }

    /**
     * Get service statistics
     */
    async getStats(): Promise<StatsResponse | null> {
        try {
            const response = await fetch(`${this.baseUrl}/stats`);
            if (!response.ok) return null;
            return await response.json();
        } catch {
            return null;
        }
    }

    /**
     * Set request timeout
     */
    setTimeout(timeout: number): void {
        this.timeout = timeout;
    }
}

// Export singleton instance
export const kreuzbergClient = new KreuzbergClient();

// Export class for custom instances
export { KreuzbergClient as default };
