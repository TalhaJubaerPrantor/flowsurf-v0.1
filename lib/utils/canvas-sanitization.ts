/**
 * Canvas Data Sanitization Utilities
 * 
 * Removes sensitive information from canvas exports before sharing:
 * - User IDs and personal identifiers
 * - API keys, tokens, and credentials
 * - Email addresses and PII
 * - File content and system paths
 * - Private metadata
 */

import type { CanvasExport } from '@/lib/types/canvas-sharing'
import type { Node } from 'reactflow'

/**
 * Sanitize text content by redacting emails and potential PII
 */
function sanitizeText(text: string | undefined): string | undefined {
    if (!text) return text

    // Remove email addresses
    let sanitized = text.replace(/[\w.-]+@[\w.-]+\.\w+/g, '[email-redacted]')

    // Remove potential API keys (long alphanumeric strings)
    sanitized = sanitized.replace(/\b[A-Za-z0-9]{32,}\b/g, '[key-redacted]')

    // Remove URLs with query parameters (may contain tokens)
    sanitized = sanitized.replace(/(https?:\/\/[^\s]+\?[^\s]+)/g, '[url-redacted]')

    return sanitized
}

/**
 * Sanitize node data to remove sensitive information
 */
function sanitizeNodeData(data: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
    if (!data || typeof data !== 'object') return data

    const sanitized = { ...data }

    // Remove user identifiers
    delete sanitized.userId
    delete sanitized.canvasId
    delete sanitized.user_id
    delete sanitized.canvas_id

    // Remove credentials and keys
    delete sanitized.apiKey
    delete sanitized.api_key
    delete sanitized.accessToken
    delete sanitized.access_token
    delete sanitized.token
    delete sanitized.password
    delete sanitized.secret
    delete sanitized.credentials

    // Remove file content/data
    delete sanitized.fileContent
    delete sanitized.fileData
    delete sanitized.file_content
    delete sanitized.file_data
    delete sanitized.base64

    // Remove system paths
    delete sanitized.filePath
    delete sanitized.file_path
    delete sanitized.localPath
    delete sanitized.local_path

    // Sanitize text fields
    if (sanitized.label) {
        sanitized.label = sanitizeText(sanitized.label as string)
    }
    if (sanitized.content) {
        sanitized.content = sanitizeText(sanitized.content as string)
    }
    if (sanitized.description) {
        sanitized.description = sanitizeText(sanitized.description as string)
    }
    if (sanitized.text) {
        sanitized.text = sanitizeText(sanitized.text as string)
    }

    // Handle nested objects (e.g., for chat nodes with messages)
    if (sanitized.messages && Array.isArray(sanitized.messages)) {
        sanitized.messages = sanitized.messages.map((msg: Record<string, unknown>) => ({
            ...msg,
            content: sanitizeText(msg.content as string),
            // Remove user info from messages
            userId: undefined,
            user_id: undefined,
        }))
    }

    // Handle prompt node configurations
    if (sanitized.config && typeof sanitized.config === 'object') {
        const sanitizedConfig = { ...(sanitized.config as Record<string, unknown>) }
        delete sanitizedConfig.apiKey
        delete sanitizedConfig.api_key
        delete sanitizedConfig.token
        sanitized.config = sanitizedConfig
    }

    return sanitized
}

/**
 * Sanitize a single node
 */
function sanitizeNode(node: Node): Node {
    return {
        ...node,
        data: sanitizeNodeData(node.data),
    }
}

/**
 * Sanitize canvas metadata
 */
function sanitizeMetadata(metadata: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
    if (!metadata || typeof metadata !== 'object') return metadata

    const sanitized = { ...metadata }

    // Remove user identifiers
    delete sanitized.userId
    delete sanitized.user_id
    delete sanitized.originalCanvasId
    delete sanitized.original_canvas_id
    delete sanitized.createdBy
    delete sanitized.created_by

    // Keep only safe public metadata
    const allowedFields = [
        'canvasName',
        'canvas_name',
        'tags',
        'exportedAt',
        'exported_at',
        'version',
        'nodeCount',
        'node_count',
        'edgeCount',
        'edge_count',
    ]

    // Filter to only allowed fields
    const filtered: Record<string, unknown> = {}
    allowedFields.forEach(field => {
        if (sanitized[field] !== undefined) {
            filtered[field] = sanitized[field]
        }
    })

    // Sanitize tags (ensure no sensitive info in tags)
    if (filtered.tags && Array.isArray(filtered.tags)) {
        filtered.tags = filtered.tags.map((tag: unknown) => sanitizeText(tag as string))
    }

    return filtered
}

/**
 * Main function: Sanitize complete canvas export
 * 
 * Removes all sensitive information before sharing or storing
 */
export function sanitizeCanvasData(canvasData: CanvasExport): CanvasExport {
    const sanitized: CanvasExport = {
        ...canvasData,
        // Sanitize all nodes
        nodes: canvasData.nodes.map(sanitizeNode),
        // Edges are safe (just IDs and positions)
        edges: canvasData.edges.map(edge => ({
            ...edge,
            // Just to be safe, remove any data fields
            data: undefined,
        })),
        // Sanitize metadata
        metadata: sanitizeMetadata(canvasData.metadata as unknown as Record<string, unknown>) as any,
        // Keep viewport (safe)
        viewport: canvasData.viewport,
    }

    return sanitized
}

/**
 * Validate that canvas data doesn't contain obvious sensitive patterns
 * Useful for testing and debugging
 */
export function validateSanitization(canvasData: CanvasExport): {
    safe: boolean
    warnings: string[]
} {
    const warnings: string[] = []
    const dataStr = JSON.stringify(canvasData)

    // Check for email addresses
    const emailPattern = /[\w.-]+@[\w.-]+\.\w+/g
    const emails = dataStr.match(emailPattern)
    if (emails && emails.length > 0) {
        warnings.push(`Found ${emails.length} email address(es)`)
    }

    // Check for potential API keys (32+ char alphanumeric)
    const keyPattern = /\b[A-Za-z0-9]{32,}\b/g
    const keys = dataStr.match(keyPattern)
    if (keys && keys.length > 0) {
        warnings.push(`Found ${keys.length} potential API key(s)`)
    }

    // Check for user IDs
    if (dataStr.includes('userId') || dataStr.includes('user_id')) {
        warnings.push('Found user ID references')
    }

    // Check for canvas IDs
    if (dataStr.includes('canvasId') || dataStr.includes('canvas_id')) {
        warnings.push('Found canvas ID references')
    }

    // Check for common credential fields
    const credentialFields = ['apiKey', 'api_key', 'token', 'password', 'secret']
    credentialFields.forEach(field => {
        if (dataStr.includes(field)) {
            warnings.push(`Found credential field: ${field}`)
        }
    })

    return {
        safe: warnings.length === 0,
        warnings,
    }
}

/**
 * Log sanitization results for audit
 */
export function logSanitization(
    originalData: CanvasExport,
    sanitizedData: CanvasExport
): void {
    const validation = validateSanitization(sanitizedData)

    if (!validation.safe) {
        console.warn('⚠️ Canvas sanitization warnings:', validation.warnings)
    } else {
        console.log('✅ Canvas data sanitized successfully')
    }

    // Log size differences
    const originalSize = JSON.stringify(originalData).length
    const sanitizedSize = JSON.stringify(sanitizedData).length
    const reduction = ((originalSize - sanitizedSize) / originalSize * 100).toFixed(1)

    console.log(`📊 Sanitization reduced data by ${reduction}% (${originalSize} → ${sanitizedSize} bytes)`)
}
