/**
 * Context Aggregator - Collects and merges context from connected nodes
 * 
 * This utility extracts relevant content from nodes connected to a target node,
 * enabling context-aware AI operations across the canvas.
 */

import { Node, Edge } from 'reactflow'
import { 
  rankContexts, 
  selectTopContexts, 
  detectCircularDependency,
  getContextSummaryWithPriority,
  MAX_CONTEXT_LENGTH,
  ContextScore
} from './context-priority'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

interface CanvasNodeData {
  label?: string
  messages?: ChatMessage[]
  processedContent?: string
  content?: string
  fileName?: string
  fileType?: string
  fileContent?: string
  fileUrl?: string
  fileSize?: number
  noteContent?: unknown
  notePlainText?: string
  noteHighlights?: unknown
  noteDimensions?: { width?: number; height?: number }
  text?: string
  prompt?: string
  response?: string
  mode?: string
  timestamp?: number
  processingStatus?: string
  pdfSelection?: {
    text: string
    page: number
    section?: string
  }
  [key: string]: unknown
}

type FlowNode = Node<CanvasNodeData>
type FlowEdge = Edge<Record<string, unknown>>

/**
 * Represents context extracted from a single node
 */
export interface NodeContext {
  nodeId: string
  nodeType: string
  content: string
  metadata?: Record<string, unknown>
  timestamp?: number
}

/**
 * Node context with priority score
 */
export type RankedNodeContext = NodeContext & { score: ContextScore }

/**
 * Aggregates context from all nodes connected to a target node
 * Now with priority ranking and intelligent selection
 * 
 * @param nodes - All nodes in the canvas
 * @param edges - All edges (connections) in the canvas
 * @param targetNodeId - The node that needs context
 * @param maxLength - Maximum context length (default: 10000 chars)
 * @returns Array of prioritized contexts from connected nodes with scores
 */
export function aggregateContext(
  nodes: FlowNode[],
  edges: FlowEdge[],
  targetNodeId: string,
  maxLength: number = MAX_CONTEXT_LENGTH
): RankedNodeContext[] {
  console.log('🔍 Aggregating context for node:', targetNodeId)
  
  // Check for circular dependencies
  if (detectCircularDependency(targetNodeId, edges)) {
    console.warn('⚠️ Circular dependency detected, limiting context depth')
  }
  
  // Find all edges that connect TO the target node
  const incomingEdges = edges.filter(edge => edge.target === targetNodeId)
  const connectedNodeIds = incomingEdges.map(edge => edge.source)
  
  console.log('📥 Found', connectedNodeIds.length, 'connected nodes:', connectedNodeIds)
  
  const contexts: NodeContext[] = []

  connectedNodeIds.forEach(nodeId => {
    const node = nodes.find(n => n.id === nodeId)
    if (!node) {
      console.warn('⚠️ Node not found:', nodeId)
      return
    }

    console.log('📦 Processing node:', node.id, 'type:', node.type)

    const nodeData = (node.data || {}) as CanvasNodeData
    let content = ''
    
    switch (node.type) {
      case 'chat':
        content = extractChatContext(nodeData)
        break
      case 'file':
        content = extractFileContext(nodeData)
        break
      case 'prompt':
        content = extractPromptContext(nodeData)
        break
      case 'upload':
        content = extractUploadContext(nodeData)
        break
      case 'screenshot':
        content = extractScreenshotContext(nodeData)
        break
      case 'note':
      case 'notes':
        content = extractNotesContext(nodeData)
        break
      case 'text':
        content = extractTextContext(nodeData)
        break
      default:
        console.warn('⚠️ Unknown node type:', node.type)
        content = extractGenericContext(nodeData)
    }

    if (content) {
      contexts.push({
        nodeId: node.id,
        nodeType: node.type || 'unknown',
        content,
        metadata: nodeData,
        timestamp: typeof nodeData.timestamp === 'number' ? nodeData.timestamp : Date.now()
      })
      console.log('✅ Extracted', content.length, 'characters from', node.type, 'node')
    } else {
      console.log('⚠️ No content extracted from', node.type, 'node')
    }
  })

  console.log('📊 Total contexts collected:', contexts.length)
  
  // Rank contexts by priority
  const rankedContexts = rankContexts(contexts, targetNodeId, nodes, edges)
  console.log('🏆 Contexts ranked by priority')
  
  rankedContexts.forEach((ctx, idx) => {
    console.log(`  ${idx + 1}. ${ctx.nodeType} (score: ${Math.round(ctx.score.score * 100)}%)`)
  })
  
  // Select top contexts within budget
  const selectedContexts = selectTopContexts(rankedContexts, maxLength)
  console.log('✂️ Selected', selectedContexts.length, 'contexts within', maxLength, 'char budget')
  
  const summary = getContextSummaryWithPriority(rankedContexts)
  console.log('📝 Context summary:', summary)
  
  return selectedContexts
}

/**
 * Extract context from a chat node
 * Formats conversation history for context
 */
function extractChatContext(data: CanvasNodeData): string {
  const messages = Array.isArray(data.messages) ? data.messages : []
  
  if (messages.length === 0) {
    return ''
  }

  return messages
    .map((message) => `${message.role === 'user' ? 'User' : 'Assistant'}: ${message.content}`)
    .join('\n\n')
}

/**
 * Extract context from a file node
 * Returns file content or processed document text
 * Prioritizes PDF selection if available
 */
function extractFileContext(data: CanvasNodeData): string {
  // PRIORITY 1: PDF text selection (most relevant for chat context)
  if (data.pdfSelection && typeof data.pdfSelection === 'object') {
    const selection = data.pdfSelection as { text: string; page: number; section?: string }
    if (selection.text && selection.text.trim().length > 0) {
      let context = selection.text
      // Add page/section reference if available
      if (selection.section) {
        context = `[Page ${selection.page}, Section ${selection.section}]\n\n${context}`
      } else {
        context = `[Page ${selection.page}]\n\n${context}`
      }
      return context
    }
  }
  
  // Check for processed content (from RAG pipeline)
  if (typeof data.processedContent === 'string') {
    return data.processedContent
  }
  
  // Check for raw content
  if (typeof data.content === 'string') {
    return data.content
  }
  
  // Fallback to file name and metadata
  if (typeof data.fileName === 'string') {
    return `File: ${data.fileName}\nType: ${data.fileType || 'unknown'}`
  }
  
  return ''
}

/**
 * Extract context from a prompt node
 * Returns the AI response from previous execution
 */
function extractPromptContext(data: CanvasNodeData): string {
  if (typeof data.response === 'string') {
    const mode = typeof data.mode === 'string' ? data.mode : 'general'
    return `[Previous ${mode} response]\n${data.response}`
  }
  
  if (typeof data.prompt === 'string') {
    return `[Previous prompt]\n${data.prompt}`
  }
  
  return ''
}

/**
 * Extract context from an upload node
 * Returns uploaded file content
 */
function extractUploadContext(data: CanvasNodeData): string {
  // Check for file content
  if (typeof data.fileContent === 'string') {
    return data.fileContent
  }
  
  // Check for file info
  if (typeof data.fileName === 'string') {
    return `Uploaded file: ${data.fileName}\nSize: ${data.fileSize || 'unknown'}`
  }
  
  return ''
}

/**
 * Extract context from a notes node
 * Returns note content
 */
function extractNotesContext(data: CanvasNodeData): string {
  const { plainText, highlights } = normalizeNoteContext(data)

  const sections: string[] = []

  if (plainText) {
    sections.push(plainText)
  }

  if (highlights.length > 0) {
    const distinctHighlights = Array.from(new Set(highlights))
    const highlightPreview = distinctHighlights
      .slice(0, 10)
      .map((highlight) => `- ${highlight}`)
      .join('\n')

    sections.push(`Highlighted snippets:\n${highlightPreview}`)
  }

  if (sections.length > 0) {
    return sections.join('\n\n')
  }

  return ''
}

/**
 * Extract context from a text node
 * Returns the text content
 */
function extractTextContext(data: CanvasNodeData): string {
  if (typeof data.text === 'string' && data.text.trim()) {
    return data.text.trim()
  }
  
  return ''
}

/**
 * Extract context from a screenshot node
 * Returns vision-extracted text and metadata if available
 */
function extractScreenshotContext(data: CanvasNodeData): string {
  // Check for GPT Vision extracted text first (richer context)
  if (typeof data.visionText === 'string' && data.visionText.trim()) {
    return `[Screenshot - Vision Analysis]\n${data.visionText.trim()}`
  }
  
  // Fallback to OCR text (backward compatibility)
  if (typeof data.ocrText === 'string' && data.ocrText.trim()) {
    return `[Screenshot OCR Text]\n${data.ocrText.trim()}`
  }
  
  // Check for vision metadata description
  const visionMeta = data.visionMetadata as { description?: string; topics?: string[]; imageType?: string } | undefined
  if (visionMeta?.description) {
    const parts = [`[Screenshot: ${visionMeta.imageType || 'image'}]`]
    parts.push(visionMeta.description)
    if (visionMeta.topics?.length) {
      parts.push(`Topics: ${visionMeta.topics.join(', ')}`)
    }
    return parts.join('\n')
  }
  
  // Fallback to file info
  const fileName = data.fileName || data.label || 'Screenshot'
  const info = [`Screenshot: ${fileName}`]
  
  if (data.fileType) info.push(`Type: ${data.fileType}`)
  if (data.width && data.height) info.push(`Size: ${data.width}x${data.height}`)
  
  return info.join('\n')
}

function normalizeNoteContext(data: CanvasNodeData): { plainText: string; highlights: string[] } {
  let plainText = ''

  if (typeof data.notePlainText === 'string') {
    plainText = data.notePlainText.trim()
  }

  if (!plainText) {
    const rawContent = data.noteContent
    if (Array.isArray(rawContent)) {
      plainText = slateDescendantsToPlainText(rawContent)
    } else if (typeof rawContent === 'string') {
      // Check if it's HTML (Jodit format)
      if (rawContent.includes('<') && (rawContent.includes('<p>') || rawContent.includes('<div>'))) {
        plainText = htmlToPlainText(rawContent)
      } else {
        // Try parsing as JSON (legacy Slate format)
        const maybeSlateValue = tryParseJson(rawContent)
        if (Array.isArray(maybeSlateValue)) {
          plainText = slateDescendantsToPlainText(maybeSlateValue)
        } else if (rawContent.trim().length > 0) {
          plainText = rawContent.trim()
        }
      }
    }
  }

  if (!plainText) {
    if (typeof data.content === 'string') {
      plainText = data.content.trim()
    } else if (typeof data.text === 'string') {
      plainText = data.text.trim()
    }
  }

  const highlights = Array.isArray(data.noteHighlights)
    ? (data.noteHighlights as unknown[])
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((value) => value.length > 0)
    : []

  return {
    plainText,
    highlights,
  }
}

function tryParseJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

// Convert note content to plain text (supports both HTML and legacy Slate format)
function slateDescendantsToPlainText(value: any[]): string {
  try {
    // Check if it's HTML string (new Jodit format)
    if (value.length === 1 && typeof value[0] === 'string') {
      return htmlToPlainText(value[0]);
    }
    
    // Legacy Slate format - extract text from Slate nodes
    const texts: string[] = [];
    for (const node of value) {
      if (node && typeof node === 'object') {
        if ('text' in node && typeof node.text === 'string') {
          texts.push(node.text);
        } else if ('children' in node && Array.isArray(node.children)) {
          const childText = slateDescendantsToPlainText(node.children);
          if (childText) texts.push(childText);
        }
      }
    }
    return texts
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } catch {
    return ''
  }
}

// Extract plain text from HTML
function htmlToPlainText(html: string): string {
  if (typeof html !== 'string') return '';
  
  // Remove HTML tags and decode entities
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extract context from unknown node types
 * Attempts generic extraction
 */
function extractGenericContext(data: CanvasNodeData): string {
  // Try common content fields
  const contentFields = ['content', 'text', 'data', 'output', 'result', 'value']
  
  for (const field of contentFields) {
    const value = data[field]
    if (typeof value === 'string') {
      return value
    }
  }
  
  // Fallback: stringify all data
  try {
    return JSON.stringify(data, null, 2)
  } catch {
    return ''
  }
}

/**
 * Format contexts into a single prompt-ready string
 * 
 * @param contexts - Array of node contexts
 * @param maxLength - Maximum total length (for token limit)
 * @returns Formatted context string
 */
export function formatContextsForPrompt(
  contexts: NodeContext[],
  maxLength: number = 10000
): string {
  if (contexts.length === 0) {
    return ''
  }

  let formatted = '=== Context from Connected Nodes ===\n\n'
  let currentLength = formatted.length

  for (const ctx of contexts) {
    const section = `--- ${ctx.nodeType.toUpperCase()} NODE (${ctx.nodeId}) ---\n${ctx.content}\n\n`
    
    if (currentLength + section.length > maxLength) {
      // Truncate if exceeds max length
      const remainingSpace = maxLength - currentLength - 100 // Leave buffer
      if (remainingSpace > 0) {
        formatted += section.substring(0, remainingSpace) + '\n... [truncated]\n\n'
      }
      break
    }
    
    formatted += section
    currentLength += section.length
  }

  formatted += '=== End of Context ===\n\n'
  return formatted
}

/**
 * Get context summary for UI display
 * 
 * @param contexts - Array of node contexts
 * @returns Human-readable summary
 */
export function getContextSummary(contexts: NodeContext[]): string {
  if (contexts.length === 0) {
    return 'No connected context'
  }

  const typeCounts: Record<string, number> = {}
  contexts.forEach(ctx => {
    typeCounts[ctx.nodeType] = (typeCounts[ctx.nodeType] || 0) + 1
  })

  const summary = Object.entries(typeCounts)
    .map(([type, count]) => `${count} ${type}`)
    .join(', ')

  return `Connected to: ${summary}`
}
