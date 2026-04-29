/**
 * Canvas Import Utility
 * 
 * Handles importing canvas state from JSON format
 */

import type { ReactFlowInstance } from 'reactflow'
import type { 
  CanvasExport, 
  ImportOptions,
  ValidationResult 
} from '@/lib/types/canvas-sharing'
import { validateCanvasExport } from './canvas-export'
import { nanoid } from 'nanoid'

/**
 * Import canvas from JSON data
 */
export async function importCanvas(
  reactFlowInstance: ReactFlowInstance,
  canvasData: CanvasExport,
  options: ImportOptions = {}
): Promise<{ success: boolean; errors?: string[] }> {
  const {
    preserveIds = false,
    centerViewport = true,
    clearExisting = false,
    mergeMode = 'replace',
  } = options

  // Validate the canvas data
  const validation = validateCanvasExport(canvasData)
  if (!validation.valid) {
    return {
      success: false,
      errors: validation.errors,
    }
  }

  try {
    // Clear existing canvas if requested
    if (clearExisting || mergeMode === 'replace') {
      reactFlowInstance.setNodes([])
      reactFlowInstance.setEdges([])
    }

    // Process nodes
    const importedNodes = canvasData.nodes.map(node => {
      const processedNode = { ...node }

      // Generate new IDs if not preserving
      if (!preserveIds) {
        const newId = `${node.type || 'node'}-${nanoid(10)}`
        processedNode.id = newId

        // Update data references
        if (processedNode.data) {
          processedNode.data = {
            ...processedNode.data,
            id: newId,
          }
        }
      }

      return processedNode
    })

    const nodeIdMap = new Map<string, string>()
    if (!preserveIds) {
      canvasData.nodes.forEach((originalNode, index) => {
        nodeIdMap.set(originalNode.id, importedNodes[index].id)
      })
    }

    // Process edges
    const importedEdges = canvasData.edges.map(edge => {
      const processedEdge = { ...edge }

      // Generate new IDs if not preserving
      if (!preserveIds) {
        processedEdge.id = `edge-${nanoid(10)}`

        // If node IDs were changed, we need to update edge references
        // Update source and target
        const newSource = nodeIdMap.get(edge.source)
        const newTarget = nodeIdMap.get(edge.target)

        if (newSource) processedEdge.source = newSource
        if (newTarget) processedEdge.target = newTarget
      }

      return processedEdge
    })

    // Apply nodes and edges based on merge mode
    if (mergeMode === 'append') {
      const existingNodes = reactFlowInstance.getNodes()
      const existingEdges = reactFlowInstance.getEdges()
      
      reactFlowInstance.setNodes([...existingNodes, ...importedNodes])
      reactFlowInstance.setEdges([...existingEdges, ...importedEdges])
    } else {
      reactFlowInstance.setNodes(importedNodes)
      reactFlowInstance.setEdges(importedEdges)
    }

    // Restore viewport if requested
    if (centerViewport && canvasData.viewport) {
      // Center on the imported nodes instead of using saved viewport
      setTimeout(() => {
        reactFlowInstance.fitView({ padding: 0.2, duration: 300 })
      }, 100)
    } else if (canvasData.viewport) {
      reactFlowInstance.setViewport(canvasData.viewport)
    }

    console.log('✅ Canvas imported:', {
      nodes: importedNodes.length,
      edges: importedEdges.length,
      preservedIds: preserveIds,
    })

    return { success: true }
  } catch (error) {
    console.error('❌ Canvas import failed:', error)
    return {
      success: false,
      errors: [error instanceof Error ? error.message : 'Unknown error'],
    }
  }
}

/**
 * Import canvas from JSON file
 */
export async function importCanvasFromFile(
  file: File,
  reactFlowInstance: ReactFlowInstance,
  options: ImportOptions = {}
): Promise<{ success: boolean; errors?: string[] }> {
  try {
    // Read file content
    const fileContent = await file.text()
    
    // Parse JSON
    let canvasData: CanvasExport
    try {
      canvasData = JSON.parse(fileContent)
    } catch {
      return {
        success: false,
        errors: ['Invalid JSON file format'],
      }
    }

    // Import the canvas
    return await importCanvas(reactFlowInstance, canvasData, options)
  } catch (error) {
    console.error('❌ File import failed:', error)
    return {
      success: false,
      errors: [error instanceof Error ? error.message : 'Failed to read file'],
    }
  }
}

/**
 * Read and parse canvas file without importing
 * Useful for preview before import
 */
export async function parseCanvasFile(
  file: File
): Promise<{ data?: CanvasExport; validation: ValidationResult }> {
  try {
    const fileContent = await file.text()
    const canvasData = JSON.parse(fileContent)
    const validation = validateCanvasExport(canvasData)

    return {
      data: validation.valid ? canvasData : undefined,
      validation,
    }
  } catch (error) {
    return {
      validation: {
        valid: false,
        errors: ['Failed to parse file: ' + (error instanceof Error ? error.message : 'Unknown error')],
      },
    }
  }
}

/**
 * Migrate older canvas versions to current format
 * Add migration logic here as schema evolves
 */
export function migrateCanvasData(canvasData: unknown): CanvasExport {
  // For now, just return as-is
  // In future, add version-specific migrations
  
  // Example:
  // if (canvasData.metadata.version === '0.9.0') {
  //   // Apply migrations from 0.9.0 to 1.0.0
  // }

  return canvasData as CanvasExport
}
