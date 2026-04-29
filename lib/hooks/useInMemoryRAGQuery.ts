/**
 * Hook for detecting connected PDFs with in-memory RAG ready
 * and querying them directly from the client
 * 
 * This enables "instant chat" when PDFs are in `ready_local` status
 * without waiting for server-side processing to complete.
 * 
 * @module useInMemoryRAGQuery
 */

import { useCallback, useMemo } from 'react'
import { useNodes, useEdges } from 'reactflow'
import { getInMemoryRAG, type RAGResponse, type ChatMessage } from '@/lib/services/in-memory-rag'

interface ConnectedPDFInfo {
    nodeId: string
    fileName: string
    status: 'ready_local' | 'ready_full' | 'processing' | 'not_ready'
    chunkCount: number
    canUseInMemoryRAG: boolean
}

interface UseInMemoryRAGQueryOptions {
    chatNodeId: string
}

interface UseInMemoryRAGQueryReturn {
    /** List of connected PDF nodes with their status */
    connectedPDFs: ConnectedPDFInfo[]
    /** Whether any connected PDF can use in-memory RAG */
    hasInMemoryRAG: boolean
    /** Query all connected PDFs with in-memory RAG */
    queryInMemory: (query: string, history?: ChatMessage[]) => Promise<RAGResponse | null>
    /** Get status message for UI */
    statusLabel: string
}

/**
 * Hook for detecting and querying connected PDFs with in-memory RAG
 * 
 * @example
 * ```tsx
 * const { hasInMemoryRAG, queryInMemory } = useInMemoryRAGQuery({ chatNodeId: nodeId })
 * 
 * // In message handler:
 * if (hasInMemoryRAG) {
 *   const response = await queryInMemory(userMessage)
 *   // Use response instead of calling server API
 * }
 * ```
 */
export function useInMemoryRAGQuery(options: UseInMemoryRAGQueryOptions): UseInMemoryRAGQueryReturn {
    const { chatNodeId } = options
    const nodes = useNodes()
    const edges = useEdges()

    // Find all nodes connected TO this chat node (source → chatNode)
    const connectedNodeIds = useMemo(() => {
        const ids = new Set<string>()

        for (const edge of edges) {
            // Edges where this chat node is the target (receiving context)
            if (edge.target === chatNodeId && edge.source !== chatNodeId) {
                ids.add(edge.source)
            }
            // Edges where this chat node is the source (bidirectional context)
            if (edge.source === chatNodeId && edge.target !== chatNodeId) {
                ids.add(edge.target)
            }
        }

        return Array.from(ids)
    }, [chatNodeId, edges])

    // Get connected PDF nodes with their status
    const connectedPDFs = useMemo((): ConnectedPDFInfo[] => {
        const inMemoryRAG = getInMemoryRAG()

        return connectedNodeIds
            .map(nodeId => {
                const node = nodes.find(n => n.id === nodeId)
                if (!node) return null

                const nodeData = node.data as Record<string, unknown>
                const fileType = nodeData.fileType as string | undefined
                const fileName = nodeData.fileName as string | undefined
                const processingStatus = nodeData.processingStatus as string | undefined
                const clientChunksReady = nodeData.clientChunksReady as boolean | undefined
                const clientChunkCount = nodeData.clientChunkCount as number | undefined

                // Check if this is a PDF
                const isPDF =
                    fileType === 'application/pdf' ||
                    (fileName && fileName.toLowerCase().endsWith('.pdf'))

                if (!isPDF) return null

                // Check in-memory RAG status
                const ragStatus = inMemoryRAG.getStatus(nodeId)
                const canUseInMemoryRAG = ragStatus === 'ready' || clientChunksReady === true

                // Determine overall status
                let status: ConnectedPDFInfo['status'] = 'not_ready'
                if (processingStatus === 'completed' || processingStatus === 'ready_full') {
                    status = 'ready_full'
                } else if (processingStatus === 'ready_local' || canUseInMemoryRAG) {
                    status = 'ready_local'
                } else if (processingStatus === 'processing' || processingStatus === 'extracting' || processingStatus === 'chunking' || processingStatus === 'indexing_local') {
                    status = 'processing'
                }

                return {
                    nodeId,
                    fileName: fileName || 'Unknown PDF',
                    status,
                    chunkCount: clientChunkCount || 0,
                    canUseInMemoryRAG
                }
            })
            .filter((info): info is ConnectedPDFInfo => info !== null)
    }, [connectedNodeIds, nodes])

    // Check if any PDF can use in-memory RAG
    const hasInMemoryRAG = useMemo(() => {
        return connectedPDFs.some(pdf => pdf.canUseInMemoryRAG)
    }, [connectedPDFs])

    // Query in-memory RAG for all connected PDFs
    const queryInMemory = useCallback(async (
        query: string,
        history: ChatMessage[] = []
    ): Promise<RAGResponse | null> => {
        const inMemoryRAG = getInMemoryRAG()

        // Find first PDF that can use in-memory RAG
        const readyPDF = connectedPDFs.find(pdf => pdf.canUseInMemoryRAG)
        if (!readyPDF) {
            console.log('⚠️ No PDFs ready for in-memory RAG')
            return null
        }

        try {
            console.log(`🚀 Querying in-memory RAG for ${readyPDF.fileName}`)
            const response = await inMemoryRAG.query(readyPDF.nodeId, query, history)
            return response
        } catch (error) {
            console.error('❌ In-memory RAG query failed:', error)
            return null
        }
    }, [connectedPDFs])

    // Status label for UI
    const statusLabel = useMemo(() => {
        if (connectedPDFs.length === 0) {
            return 'No PDFs connected'
        }

        const readyLocal = connectedPDFs.filter(p => p.status === 'ready_local').length
        const readyFull = connectedPDFs.filter(p => p.status === 'ready_full').length
        const processing = connectedPDFs.filter(p => p.status === 'processing').length

        if (readyFull > 0) {
            return `✅ ${readyFull} PDF${readyFull > 1 ? 's' : ''} fully indexed`
        }
        if (readyLocal > 0) {
            return `💨 Fast Mode: ${readyLocal} PDF${readyLocal > 1 ? 's' : ''} ready`
        }
        if (processing > 0) {
            return `⏳ Processing ${processing} PDF${processing > 1 ? 's' : ''}...`
        }

        return 'PDFs not ready'
    }, [connectedPDFs])

    return {
        connectedPDFs,
        hasInMemoryRAG,
        queryInMemory,
        statusLabel
    }
}
