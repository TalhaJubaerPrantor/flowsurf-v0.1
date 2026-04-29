/**
 * SplitViewWithNodeCards - Split canvas view with node cards selector
 * 
 * Shows focused node on left half (50%), and selected node on right half (50%)
 * Connection status and swap button in the center/header
 */

'use client'

import React, { useState, useCallback, useEffect } from 'react'
import { Node, Edge, useReactFlow } from 'reactflow'
import {
  X,
  ArrowRightLeft,
  Link2,
} from 'lucide-react'
import { NodeCardSelector } from './NodeCardSelector'
import { SmartResponsiveNodeRenderer } from './SmartResponsiveNodeRenderer'
import FocusModeHeader from './FocusModeHeader'

interface SplitViewWithNodeCardsProps {
  nodes: Node[]
  edges: Edge[]
  focusedNodeId: string
  onNodeSelect: (nodeId: string) => void
  onExit: () => void
}

// Smart Responsive Node Wrapper - uses content-aware resizing
const SmartResponsiveNodeWrapper: React.FC<{
  node: Node
  onNodeClose?: (nodeId: string) => void
  nodes: Node[]
}> = ({ node, onNodeClose, nodes }) => {
  const { setNodes } = useReactFlow()

  // Handle node actions from the node controls
  const handleNodeAction = useCallback((action: 'delete' | 'duplicate' | 'bookmark', nodeId: string) => {
    console.log('🎯 [SplitView] Node action:', action, nodeId)

    switch (action) {
      case 'delete':
        // Remove the node from the flow
        setNodes((currentNodes) => currentNodes.filter((n) => n.id !== nodeId))

        // Call the parent close handler after the node removal has been applied.
        // Schedule on next tick to avoid race conditions where the parent exits
        // before the store update reflects in consumers.
        if (onNodeClose) {
          setTimeout(() => onNodeClose!(nodeId), 0)
        }

        // Dispatch events to notify other components
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('node-deleted', {
            detail: { nodeId }
          }))
          window.dispatchEvent(new CustomEvent('force-save-canvas'))
        }
        break

      case 'duplicate':
        // Find the node to duplicate
        const nodeToDuplicate = nodes.find((n) => n.id === nodeId)
        if (nodeToDuplicate) {
          const newNodeId = `${Date.now()}-duplicate`
          const duplicatedNode = {
            ...nodeToDuplicate,
            id: newNodeId,
            position: {
              x: nodeToDuplicate.position?.x ? nodeToDuplicate.position.x + 50 : 100,
              y: nodeToDuplicate.position?.y ? nodeToDuplicate.position.y + 50 : 100,
            },
            data: {
              ...nodeToDuplicate.data,
              label: `${nodeToDuplicate.data?.label || 'Node'} (Copy)`,
            },
          }

          // Add the duplicated node
          setNodes((currentNodes) => [...currentNodes, duplicatedNode])

          // Dispatch events
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('node-duplicated', {
              detail: { nodeId, newNodeId }
            }))
            window.dispatchEvent(new CustomEvent('force-save-canvas'))
          }
        }
        break

      case 'bookmark':
        // Find the node to bookmark
        const nodeToBookmark = nodes.find((n) => n.id === nodeId)
        if (nodeToBookmark) {
          // Use the bookmark store directly
          import('@/lib/stores/bookmark-store').then(({ useBookmarkStore }) => {
            const bookmarkStore = useBookmarkStore.getState()
            const data = nodeToBookmark.data as any

            const canvasId = data?.canvasId
            if (typeof canvasId !== 'string' || !canvasId) {
              console.warn('Cannot bookmark node: missing canvas ID')
              return
            }

            const nodeLabel = typeof data?.label === 'string' && data.label.trim().length > 0
              ? data.label.trim()
              : nodeToBookmark.type || 'Node'

            const title = `${nodeToBookmark.type?.charAt(0).toUpperCase() || 'Node'}${nodeToBookmark.type?.slice(1) || ''}: ${nodeLabel}`

            bookmarkStore.addBookmark({
              id: `bookmark-${Date.now()}`,
              canvas_id: canvasId,
              node_id: nodeId,
              node_type: nodeToBookmark.type || 'default',
              title,
              content: nodeLabel,
              metadata: data,
              created_at: new Date().toISOString(),
            } as any)
          })

          // Dispatch events
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('node-bookmarked', {
              detail: { nodeId }
            }))
          }
        }
        break
    }
  }, [setNodes, onNodeClose, nodes])

  return (
    <div className="w-full h-full">
      <SmartResponsiveNodeRenderer
        node={node}
        mode="split-screen"
        className="w-full h-full"
        onNodeAction={handleNodeAction}
        onClose={() => onNodeClose?.(node.id)}
      />
    </div>
  )
}

export const SplitViewWithNodeCards: React.FC<
  SplitViewWithNodeCardsProps
> = ({
  nodes,
  edges,
  focusedNodeId,
  onNodeSelect,
  onExit,
}) => {
    const [selectedCardId, setSelectedCardId] = useState<string | null>(null)
    const [splitPosition, setSplitPosition] = useState(50) // Default 50% split
    const { setEdges } = useReactFlow()

    // Find nodes from nodes array (updated by React Flow) - recalculates when nodes change
    const focusedNode = React.useMemo(() =>
      nodes.find((n) => n.id === focusedNodeId),
      [nodes, focusedNodeId]
    )

    // If user presses Escape and there is no focused node, exit split view.
    // This handles the case where the split overlay has no active node and
    // the user expects Escape to close the split mode immediately.
    useEffect(() => {
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (!focusedNode) {
            e.preventDefault()
            onExit()
          }
        }
      }

      window.addEventListener('keydown', handleEsc)
      return () => window.removeEventListener('keydown', handleEsc)
    }, [focusedNode, onExit])
    // Right panel shows selected card (independent from left)
    const selectedNode = React.useMemo(() =>
      selectedCardId ? nodes.find((n) => n.id === selectedCardId) : null,
      [nodes, selectedCardId]
    )

    // Create a simple hash of node data for key (avoids JSON.stringify circular ref issues)
    const getNodeDataHash = React.useCallback((node: Node | null | undefined) => {
      if (!node) return 'null'
      const data = node.data as any
      return `${node.id}-${data.messages?.length || 0}-${data.fileContent?.length || 0}-${data.content?.length || 0}`
    }, [])

    // Handle when a node in the left panel is closed/deleted
    const handleLeftNodeClose = useCallback((nodeId: string) => {
      console.log('📋 [SplitView] Left panel node closed:', nodeId)

      // Compute remaining nodes after deletion
      const remainingNodes = nodes.filter((n) => n.id !== nodeId)

      // If there is a node on the right (selectedCardId), move it to the left
      if (selectedCardId) {
        console.log('🔄 [SplitView] Shifting right node to left:', selectedCardId)
        onNodeSelect(selectedCardId) // Set right node as focused (left)
        setSelectedCardId(null) // Clear right side
        return
      }

      // If no remaining nodes at all, exit split view
      if (remainingNodes.length === 0) {
        console.log('🚪 [SplitView] Deleted last node - exiting split view')
        // Defer exit to ensure any pending node deletions complete
        setTimeout(() => onExit(), 0)
        return
      }

      // Otherwise, choose another remaining node to focus on the left
      // (pick the first remaining node)
      console.log('🔎 [SplitView] Selecting another node to the left:', remainingNodes[0].id)
      onNodeSelect(remainingNodes[0].id)
    }, [selectedCardId, onNodeSelect, onExit, nodes])

    // Handle when a node in the right panel is closed/deleted
    const handleRightNodeClose = useCallback((nodeId: string) => {
      console.log('📋 [SplitView] Right panel node closed:', nodeId)
      // If the closed node was the selected one, deselect it
      if (nodeId === selectedCardId) {
        setSelectedCardId(null)
      }
    }, [selectedCardId])

    // Get connection status
    const getConnectionStatus = (fromNodeId: string, toNodeId: string) => {
      return edges.some(
        (e) =>
          (e.source === fromNodeId && e.target === toNodeId) ||
          (e.source === toNodeId && e.target === fromNodeId)
      )
    }

    // Handle clicking a node card - shows it on the right half
    const handleSelectCard = useCallback((nodeId: string) => {
      setSelectedCardId(nodeId) // Show this node on the right half
    }, [])

    // Handle swapping nodes between left and right sides
    const handleSwapNodes = useCallback((nodeId: string) => {
      // Swap the left and right node IDs
      setSelectedCardId(focusedNodeId) // Move current focused node to right
      // Update focused node via callback
      onNodeSelect(nodeId) // Move selected node to left
    }, [focusedNodeId, onNodeSelect])

    // Handle creating a new node - use same structure as CanvasEditor addNode
    const handleCreateNode = useCallback((type: string) => {
      // Map semantic types to React Flow node types (same as CanvasEditor)
      const nodeTypeMap: Record<string, string> = {
        file: 'file',
        chat: 'chat',
        prompt: 'prompt',
        screenshot: 'screenshot',
        note: 'note',
        input: 'input',
        output: 'output',
      }
      const nodeType = nodeTypeMap[type] || 'default'

      // Node labels based on type (same as CanvasEditor)
      const nodeLabels: Record<string, string> = {
        chat: 'Chat Node',
        prompt: 'Prompt Node',
        file: 'File Node',
        note: 'Note Node',
        screenshot: 'Screenshot Node',
        input: 'Input Node',
        output: 'Output Node',
        default: 'New Node',
      }

      const label = nodeLabels[type] || 'New Node'
      const newNodeId = `${Date.now()}`

      // Create node with proper structure (same as CanvasEditor addNode)
      const newNode: Node = {
        id: newNodeId,
        type: nodeType,
        data: {
          label,
          nodeType: type, // Store the semantic node type
          content: '',
          // Initialize messages array for chat nodes
          ...(type === 'chat' && { messages: [] }),
        },
        position: {
          x: Math.random() * 400 + 100,
          y: Math.random() * 300 + 100,
        },
        connectable: true,
      }

      console.log('🆕 [SplitView] Creating new node:', newNode)

      // Add node to canvas via event - WITH FORCE SAVE
      window.dispatchEvent(new CustomEvent('createNode', {
        detail: {
          node: newNode,
          forceSave: true
        }
      }))

      // Immediately select the new node for the split view
      setSelectedCardId(newNodeId)
    }, [])

    // Handle toggling connection between two nodes
    const handleToggleConnection = useCallback((fromNodeId: string, toNodeId: string) => {
      console.log('🔗 [SplitView] Toggling connection:', { fromNodeId, toNodeId })

      // Find if connection exists
      const existingEdgeIndex = edges.findIndex(
        (e) =>
          (e.source === fromNodeId && e.target === toNodeId) ||
          (e.source === toNodeId && e.target === fromNodeId)
      )

      let newEdges
      if (existingEdgeIndex > -1) {
        // Remove connection
        newEdges = edges.filter((_, i) => i !== existingEdgeIndex)
        console.log('🔗 [SplitView] Removing connection')
      } else {
        // Add connection with basic edge structure
        const newEdge = {
          id: `edge-${fromNodeId}-${toNodeId}-${Date.now()}`,
          source: fromNodeId,
          target: toNodeId,
        }
        newEdges = [...edges, newEdge]
        console.log('🔗 [SplitView] Adding connection:', newEdge)
      }

      // Update edges
      setEdges(newEdges)

      // Dispatch custom event to notify the canvas about edge changes
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('reactflow-edge-change', {
          detail: { edges: newEdges }
        }))

        // Also dispatch a specific event for manual edge updates
        window.dispatchEvent(new CustomEvent('manual-edge-update', {
          detail: { fromNodeId, toNodeId, edges: newEdges }
        }))
      }

      // Force a save trigger by dispatching another event that CanvasEditor listens for
      setTimeout(() => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('force-save-canvas'))
        }
      }, 100)
    }, [edges, setEdges])

    return (
      <div className="absolute inset-0 flex flex-col bg-white dark:bg-gray-800">
        {/* Focus Mode Header */}
        <FocusModeHeader onExit={onExit} />

        {/* Split View Content */}
        <div className="flex-1 flex overflow-hidden">
          {/* ========== LEFT HALF: Original Focused Node ========== */}
          <div
            className="h-full overflow-auto bg-white dark:bg-gray-800 flex flex-col relative"
            style={{ width: `${splitPosition}%` }}
          >
            {/* Node Content */}
            <div className="flex-1 overflow-auto">
              {focusedNode ? (
                <SmartResponsiveNodeWrapper
                  key={`left-${getNodeDataHash(focusedNode)}`}
                  node={focusedNode}
                  onNodeClose={handleLeftNodeClose}
                  nodes={nodes}
                />
              ) : (
                <div className="h-full flex items-center justify-center">
                  <p className="text-gray-500 dark:text-gray-400">No node selected</p>
                </div>
              )}
            </div>
          </div>

          {/* ========== RIGHT HALF: Node Cards Selector or Selected Node ========== */}
          {selectedNode ? (
            // Show selected node content on right
            <div
              className="h-full overflow-auto bg-white dark:bg-gray-800 flex flex-col relative"
              style={{ width: `${100 - splitPosition}%` }}
            >
              {/* Node Content */}
              <div className="flex-1 overflow-auto">
                {selectedNode ? (
                  <SmartResponsiveNodeWrapper
                    key={`right-${getNodeDataHash(selectedNode)}`}
                    node={selectedNode}
                    onNodeClose={handleRightNodeClose}
                    nodes={nodes}
                  />
                ) : (
                  <div className="h-full flex items-center justify-center">
                    <p className="text-gray-500 dark:text-gray-400">No node selected</p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            // Show node selector
            <div
              className="h-full"
              style={{ width: `${100 - splitPosition}%` }}
            >
              <NodeCardSelector
                nodes={nodes}
                edges={edges}
                focusedNodeId={focusedNodeId}
                selectedNodeId={selectedCardId}
                onSelectNode={handleSelectCard}
                onCreateNode={handleCreateNode}
              />
            </div>
          )}

          {/* ========== CENTER: Resizable Divider with Connection Button ========== */}
          <div
            className="absolute top-0 bottom-0 w-1 bg-gray-200 dark:bg-gray-700 hover:bg-blue-300 dark:hover:bg-blue-600 transition-colors cursor-col-resize z-[2000]"
            style={{ left: `${splitPosition}%` }}
            onMouseDown={(e) => {
              e.preventDefault()
              const startX = e.clientX
              const containerWidth = e.currentTarget.parentElement?.offsetWidth || window.innerWidth
              const startPercentage = splitPosition

              const handleMouseMove = (e: MouseEvent) => {
                const deltaX = e.clientX - startX
                const deltaPercentage = (deltaX / containerWidth) * 100
                const newPercentage = Math.max(20, Math.min(80, startPercentage + deltaPercentage))
                setSplitPosition(newPercentage)
              }

              const handleMouseUp = () => {
                document.removeEventListener('mousemove', handleMouseMove)
                document.removeEventListener('mouseup', handleMouseUp)
              }

              document.addEventListener('mousemove', handleMouseMove)
              document.addEventListener('mouseup', handleMouseUp)
            }}
          >
            {/* Slider Handle */}
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-8 h-12 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg shadow-lg opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center">
              <div className="flex flex-col gap-1">
                <div className="w-1 h-1 bg-gray-400 rounded-full"></div>
                <div className="w-1 h-1 bg-gray-400 rounded-full"></div>
                <div className="w-1 h-1 bg-gray-400 rounded-full"></div>
              </div>
            </div>

            {/* Connect Button and Swap Button (when both nodes are present) */}
            {selectedCardId && selectedNode && (
              <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-10">
                <div className="flex flex-col items-center gap-3">
                  {/* Swap Button - above connect button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      handleSwapNodes(selectedCardId)
                    }}
                    className="p-3 rounded-full bg-blue-500 hover:bg-blue-600 text-white shadow-lg transition-all"
                    title="Swap left and right nodes"
                  >
                    <ArrowRightLeft className="w-5 h-5" />
                  </button>

                  {/* Connect Button - below swap button */}
                  {(() => {
                    const isConnected = getConnectionStatus(focusedNodeId, selectedCardId)
                    return (
                      <>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            handleToggleConnection(focusedNodeId, selectedCardId)
                          }}
                          className={`p-3 rounded-full shadow-lg transition-all group ${isConnected
                            ? 'bg-green-500 hover:bg-red-500 text-white'
                            : 'bg-gray-400 hover:bg-gray-500 dark:bg-gray-600 dark:hover:bg-gray-500 text-white'
                            }`}
                          title={isConnected ? 'Connected - Click to disconnect' : 'Not connected - Click to connect'}
                        >
                          {isConnected ? (
                            <>
                              <Link2 className="w-5 h-5 group-hover:hidden" />
                              <X className="w-5 h-5 hidden group-hover:block" />
                            </>
                          ) : (
                            <Link2 className="w-5 h-5" />
                          )}
                        </button>
                      </>
                    )
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

export default SplitViewWithNodeCards
