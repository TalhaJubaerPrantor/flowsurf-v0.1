/**
 * Canvas Export Utility
 * 
 * Handles exporting canvas state to JSON format for sharing and templates
 */

import type { ReactFlowInstance } from 'reactflow'
import type { 
  CanvasExport, 
  CanvasMetadata, 
  ExportOptions,
  ValidationResult 
} from '@/lib/types/canvas-sharing'
import { CANVAS_EXPORT_VERSION } from '@/lib/types/canvas-sharing'

/**
 * Export entire canvas to JSON
 */
export async function exportCanvas(
  reactFlowInstance: ReactFlowInstance,
  canvasId: string,
  options: ExportOptions = {}
): Promise<CanvasExport> {
  const {
    includeFileContent = true,
    includeResponses = true,
  } = options

  const nodes = reactFlowInstance.getNodes()
  const edges = reactFlowInstance.getEdges()
  const viewport = reactFlowInstance.getViewport()

  // Process nodes based on options
  const processedNodes = nodes.map(node => {
    const nodeCopy = { ...node }

    // Optionally strip file content to reduce size
    if (!includeFileContent && (node.type === 'file' || node.type === 'upload')) {
      nodeCopy.data = {
        ...nodeCopy.data,
        processedContent: undefined,
        fileContent: undefined,
        pdfPages: undefined,
      }
    }

    // Optionally strip prompt responses
    if (!includeResponses && node.type === 'prompt') {
      nodeCopy.data = {
        ...nodeCopy.data,
        response: undefined,
      }
    }

    return nodeCopy
  })

  const metadata: CanvasMetadata = {
    version: CANVAS_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    canvasId,
    canvasName: `Canvas ${canvasId}`,
    description: 'Exported canvas',
  }

  const canvasExport: CanvasExport = {
    metadata,
    nodes: processedNodes,
    edges,
    viewport,
  }

  return canvasExport
}

/**
 * Download canvas as JSON file
 */
export function downloadCanvasAsJSON(
  canvasExport: CanvasExport,
  fileName?: string
): void {
  const defaultFileName = `canvas-${canvasExport.metadata.canvasId}-${Date.now()}.flowsurf.json`
  const finalFileName = fileName || defaultFileName

  const json = JSON.stringify(canvasExport, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  link.download = finalFileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)

  console.log('✅ Canvas exported:', finalFileName)
}

/**
 * Validate canvas export format
 */
export function validateCanvasExport(data: unknown): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (typeof data !== 'object' || data === null) {
    errors.push('Invalid export format')
    return {
      valid: false,
      errors,
    }
  }

  const canvasData = data as Record<string, unknown>

  // Check required top-level fields
  if (!('metadata' in canvasData) || typeof canvasData.metadata !== 'object' || canvasData.metadata === null) {
    errors.push('Missing metadata field')
  } else {
    const metadata = canvasData.metadata as Record<string, unknown>
    if (!metadata.version) errors.push('Missing metadata.version')
    if (!metadata.exportedAt) errors.push('Missing metadata.exportedAt')
    if (!metadata.canvasId) errors.push('Missing metadata.canvasId')
  }

  if (!('nodes' in canvasData)) {
    errors.push('Missing nodes field')
  } else if (!Array.isArray(canvasData.nodes)) {
    errors.push('Nodes field must be an array')
  }

  if (!('edges' in canvasData)) {
    errors.push('Missing edges field')
  } else if (!Array.isArray(canvasData.edges)) {
    errors.push('Edges field must be an array')
  }

  if (!('viewport' in canvasData) || typeof canvasData.viewport !== 'object' || canvasData.viewport === null) {
    errors.push('Missing viewport field')
  } else {
    const viewport = canvasData.viewport as Record<string, unknown>
    if (typeof viewport.x !== 'number') errors.push('Invalid viewport.x')
    if (typeof viewport.y !== 'number') errors.push('Invalid viewport.y')
    if (typeof viewport.zoom !== 'number') errors.push('Invalid viewport.zoom')
  }

  // Validate node structure
  if (Array.isArray(canvasData.nodes)) {
    canvasData.nodes.forEach((node, index) => {
      if (typeof node !== 'object' || node === null) {
        errors.push(`Node at index ${index} is invalid`)
        return
      }
      const nodeRecord = node as Record<string, unknown>
      if (!nodeRecord.id) errors.push(`Node at index ${index} missing id`)
      if (!nodeRecord.type) warnings.push(`Node ${nodeRecord.id || index} missing type`)
      if (!nodeRecord.position) errors.push(`Node ${nodeRecord.id || index} missing position`)
      if (!nodeRecord.data) warnings.push(`Node ${nodeRecord.id || index} missing data`)
    })
  }

  // Validate edge structure
  if (Array.isArray(canvasData.edges)) {
    canvasData.edges.forEach((edge, index) => {
      if (typeof edge !== 'object' || edge === null) {
        errors.push(`Edge at index ${index} is invalid`)
        return
      }
      const edgeRecord = edge as Record<string, unknown>
      if (!edgeRecord.id) errors.push(`Edge at index ${index} missing id`)
      if (!edgeRecord.source) errors.push(`Edge ${edgeRecord.id || index} missing source`)
      if (!edgeRecord.target) errors.push(`Edge ${edgeRecord.id || index} missing target`)
    })
  }

  // Version compatibility check
  const metadata = (canvasData.metadata || {}) as Record<string, unknown>
  if (metadata.version !== CANVAS_EXPORT_VERSION) {
    warnings.push(
      `Canvas version ${metadata.version as string | number} differs from current version ${CANVAS_EXPORT_VERSION}. Migration may be needed.`
    )
  }

  return {
    valid: errors.length === 0,
    errors: errors.length > 0 ? errors : undefined,
    warnings: warnings.length > 0 ? warnings : undefined,
  }
}

/**
 * Calculate export size in bytes
 */
export function getExportSize(canvasExport: CanvasExport): number {
  const json = JSON.stringify(canvasExport)
  return new Blob([json]).size
}

/**
 * Format file size for display
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Get export summary statistics
 */
export function getExportSummary(canvasExport: CanvasExport) {
  const nodeTypes: Record<string, number> = {}
  
  canvasExport.nodes.forEach(node => {
    const type = node.type || 'unknown'
    nodeTypes[type] = (nodeTypes[type] || 0) + 1
  })

  return {
    totalNodes: canvasExport.nodes.length,
    totalEdges: canvasExport.edges.length,
    nodeTypes,
    version: canvasExport.metadata.version,
    exportedAt: canvasExport.metadata.exportedAt,
    size: getExportSize(canvasExport),
  }
}
