/**
 * Backend Services Client (GCP Cloud Run)
 * 
 * Provides TypeScript client for calling GCP Cloud Run services:
 * - Text extraction (formerly Docling)
 * - Embedding generation
 * 
 * Usage:
 *   import { parseDocumentWithModal, generateEmbeddingWithModal } from './modal-client'
 *   
 *   const result = await parseDocumentWithModal(fileBuffer, 'document.pdf')
 *   const embedding = await generateEmbeddingWithModal('What is the summary?')
 */

interface ModalDoclingResult {
    success: boolean
    content: string
    metadata: {
        pages: number
        tables_found: number
        ocr_used: boolean
        file_name: string
        file_size_bytes: number
        timing: {
            file_write_ms: number
            converter_init_ms: number
            docling_convert_ms: number
            content_export_ms: number
            total_ms: number
        }
    }
    tables: Array<{
        index: number
        content: string
    }>
    parser_used: string
    error?: string
}

interface ModalEmbeddingResult {
    embedding?: number[]
    embeddings?: number[][]
    dimensions: number
    latency_ms: number
    error?: string
}

/**
 * GCP Cloud Run service URLs
 * Migrated from Modal Labs to GCP for cost savings and better control
 */
const TEXT_EXTRACTION_URL = process.env.GCP_TEXT_EXTRACTION_URL || process.env.MODAL_DOCLING_URL || 'https://text-extraction-service-406307690105.us-east4.run.app'
const EMBEDDINGS_URL = process.env.GCP_EMBEDDINGS_URL || process.env.MODAL_EMBEDDINGS_URL || 'https://embeddings-service-406307690105.us-east4.run.app'

/**
 * Parse document using GCP Cloud Run text extraction service
 * 
 * @param fileBuffer - Raw file content
 * @param fileName - Original filename with extension
 * @param options - Parsing options
 * @returns Parsed content with metadata
 */
export async function parseDocument(
    fileBuffer: Buffer,
    fileName: string,
    options: {
        enableOcr?: boolean
        extractTables?: boolean
        outputFormat?: 'markdown' | 'html' | 'json'
    } = {}
): Promise<ModalDoclingResult> {
    const {
        enableOcr = false,
        extractTables = true,
        outputFormat = 'markdown'
    } = options

    const formData = new FormData()
    // Convert Buffer to ArrayBuffer for Blob compatibility
    // Buffer.buffer may be shared, so we slice to get a clean ArrayBuffer
    const arrayBuffer = fileBuffer.buffer.slice(
        fileBuffer.byteOffset,
        fileBuffer.byteOffset + fileBuffer.byteLength
    ) as ArrayBuffer
    formData.append('file', new Blob([arrayBuffer]), fileName)
    formData.append('enable_ocr', enableOcr.toString())
    formData.append('extract_tables', extractTables.toString())
    formData.append('output_format', outputFormat)

    const response = await fetch(`${TEXT_EXTRACTION_URL}/api/document/parse`, {
        method: 'POST',
        body: formData,
    })

    if (!response.ok) {
        const error = await response.text()
        throw new Error(`Text extraction error: ${error}`)
    }

    return await response.json()
}

/**
 * Generate embedding for a single query using GCP Cloud Run service
 * 
 * @param query - Query text
 * @returns 2000-dimensional embedding vector
 */
export async function generateEmbedding(query: string): Promise<number[]> {
    const response = await fetch(EMBEDDINGS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
    })

    if (!response.ok) {
        const error = await response.text()
        throw new Error(`Embeddings error: ${error}`)
    }

    const result: ModalEmbeddingResult = await response.json()

    if (result.error) {
        throw new Error(result.error)
    }

    return result.embedding || []
}

/**
 * Generate embeddings for multiple texts using GCP Cloud Run service
 * 
 * @param texts - List of text chunks
 * @returns List of 2000-dimensional embedding vectors
 */
export async function generateBatchEmbeddings(texts: string[]): Promise<number[][]> {
    const response = await fetch(`${EMBEDDINGS_URL}/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts }),
    })

    if (!response.ok) {
        const error = await response.text()
        throw new Error(`Batch embeddings error: ${error}`)
    }

    const result: ModalEmbeddingResult = await response.json()

    if (result.error) {
        throw new Error(result.error)
    }

    return result.embeddings || []
}

/**
 * Check if GCP Cloud Run services are available
 */
export async function checkBackendHealth(): Promise<{
    docling: boolean
    embeddings: boolean
}> {
    const results = {
        docling: false,  // text-extraction
        embeddings: false
    }

    try {
        const doclingResponse = await fetch(`${TEXT_EXTRACTION_URL}/health`, {
            method: 'GET',
            signal: AbortSignal.timeout(5000)
        })
        results.docling = doclingResponse.ok
    } catch {
        results.docling = false
    }

    // Check embeddings service health
    try {
        const embeddingsResponse = await fetch(`${EMBEDDINGS_URL}/health`, {
            method: 'GET',
            signal: AbortSignal.timeout(5000)
        })
        results.embeddings = embeddingsResponse.ok
    } catch {
        results.embeddings = false
    }

    return results
}
