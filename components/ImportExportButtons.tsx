'use client'

import { nanoid } from 'nanoid'

import { useState, useRef } from 'react'
import { Download, Upload, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useReactFlow } from 'reactflow'
import { exportCanvasToZip } from '@/lib/utils/zip-export'
import { importCanvasFromZip } from '@/lib/utils/zip-import'
import { useToast } from '@/components/ui/use-toast'

interface ImportExportButtonsProps {
    canvasId: string
    userId: string
    canvasTitle: string
    onImportComplete?: () => void
}

export function ImportExportButtons({
    canvasId,
    userId,
    canvasTitle,
    onImportComplete
}: ImportExportButtonsProps) {
    const reactFlowInstance = useReactFlow()
    const { toast } = useToast()
    const [isExporting, setIsExporting] = useState(false)
    const [isImporting, setIsImporting] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)

    const handleExport = async () => {
        setIsExporting(true)
        try {
            await exportCanvasToZip(reactFlowInstance, canvasId, canvasTitle)
            toast({
                title: "Export Successful",
                description: "Your canvas has been exported as a ZIP file.",
            })
        } catch (error) {
            console.error('Export failed:', error)
            toast({
                title: "Export Failed",
                description: "There was an error exporting your canvas.",
                variant: "destructive"
            })
        } finally {
            setIsExporting(false)
        }
    }

    const handleImportClick = () => {
        fileInputRef.current?.click()
    }

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        if (!file) return

        setIsImporting(true)
        try {
            const result = await importCanvasFromZip(file, userId, canvasId)

            if (result.success && result.canvasData) {
                const isPartialImport = result.canvasData.metadata?.canvasId === 'imported-nodes'

                if (isPartialImport) {
                    // For partial imports (single nodes), regenerate IDs to allow duplication
                    // and prevent conflicts. Since it's a node list, we assume no edges or 
                    // we'd need to remap edges too (but zip-import returns empty edges for arrays)
                    const newNodes = result.canvasData.nodes.map(node => ({
                        ...node,
                        id: nanoid(),
                        position: {
                            // Offset slightly to make it visible if pasting on top of original
                            x: node.position.x + 20,
                            y: node.position.y + 20
                        },
                        selected: true // Select new nodes for easy manipulation
                    }))

                    reactFlowInstance.setNodes((nds) => [
                        ...nds.map(n => ({ ...n, selected: false })), // Deselect existing
                        ...newNodes
                    ])
                } else {
                    // For full canvas imports, we merge/append.
                    // We keep original IDs to preserve edges.
                    // If IDs conflict, we update the existing node (or could skip).
                    // Here we simply append/merge.
                    reactFlowInstance.setNodes((nds) => {
                        const existingIds = new Set(nds.map(n => n.id))
                        const nodesToAdd = result.canvasData!.nodes.filter(n => !existingIds.has(n.id))
                        const nodesToUpdate = result.canvasData!.nodes.filter(n => existingIds.has(n.id))

                        // If we want to update existing nodes with imported data:
                        const updatedNodes = nds.map(n => {
                            const update = nodesToUpdate.find(u => u.id === n.id)
                            return update ? update : n
                        })

                        return [...updatedNodes, ...nodesToAdd]
                    })

                    // Merge edges
                    if (result.canvasData.edges && result.canvasData.edges.length > 0) {
                        reactFlowInstance.setEdges((eds) => {
                            const existingIds = new Set(eds.map(e => e.id))
                            const edgesToAdd = result.canvasData!.edges.filter(e => !existingIds.has(e.id))
                            return [...eds, ...edgesToAdd]
                        })
                    }
                }

                // Restore viewport only if it's a full replace? 
                // Or maybe just focus on the new nodes?
                // For now, let's NOT reset viewport on append, as it might be disorienting.
                if (!isPartialImport && result.canvasData.viewport) {
                    // Optional: Ask user or only do it if canvas was empty?
                    // Let's skip viewport reset for "Import" action to keep context.
                }

                toast({
                    title: "Import Successful",
                    description: isPartialImport
                        ? `Imported ${result.canvasData.nodes.length} node(s).`
                        : "Canvas merged successfully.",
                })

                if (onImportComplete) {
                    onImportComplete()
                }
            } else {
                throw new Error(result.error || 'Import failed')
            }
        } catch (error) {
            console.error('Import failed:', error)
            toast({
                title: "Import Failed",
                description: error instanceof Error ? error.message : "Failed to import canvas.",
                variant: "destructive"
            })
        } finally {
            setIsImporting(false)
            // Reset input
            if (fileInputRef.current) {
                fileInputRef.current.value = ''
            }
        }
    }

    return (
        <div className="flex items-center gap-2">
            <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".zip,.json"
                className="hidden"
            />

            <Button
                variant="ghost"
                size="sm"
                onClick={handleImportClick}
                disabled={isImporting || isExporting}
                className="h-8 px-2 text-muted-foreground hover:text-foreground"
                title="Import Canvas"
            >
                {isImporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                    <Download className="h-4 w-4" />
                )}
            </Button>

            <Button
                variant="ghost"
                size="sm"
                onClick={handleExport}
                disabled={isExporting || isImporting}
                className="h-8 px-2 text-muted-foreground hover:text-foreground"
                title="Export Canvas"
            >
                {isExporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                    <Upload className="h-4 w-4" />
                )}
            </Button>
        </div>
    )
}
