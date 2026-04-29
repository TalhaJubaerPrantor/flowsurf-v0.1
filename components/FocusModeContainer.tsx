/**
 * FocusModeContainer - Manages Focus Mode UI states and transitions
 * 
 * Handles:
 * - Full-screen focus view
 * - Half-screen split view
 * - Transitions and animations
 * - DIM overlay for non-focused nodes
 * - ESC and breadcrumb navigation
 */

'use client'

import React, { useEffect, useCallback } from 'react'
import { Node, Edge, useReactFlow, useNodes, useEdges } from 'reactflow'
import FocusModeHeader from './FocusModeHeader'
import SplitViewWithNodeCards from './SplitViewWithNodeCards'
import { useAdvancedFocusModeStore } from '@/lib/stores/advanced-focus-mode-store'
import { SmartResponsiveNodeRenderer } from './SmartResponsiveNodeRenderer'
import {
  ChatNode,
  DefaultNode,
  InputNode,
  OutputNode,
  FileNode,
  ScreenshotNode,
  PromptNode,
  NoteNode,
} from './CustomNodes'

interface FocusModeContainerProps {
  nodes: Node[]
  edges: Edge[]
  children: React.ReactNode // The canvas component
  onChange?: (nodes: Node[]) => void
}

// Responsive Node Wrapper - renders actual node components with responsive scaling
const _ResponsiveNodeWrapper: React.FC<{ node: Node; isFullscreen?: boolean }> = ({ node, isFullscreen = false }) => {
  const nodeProps = {
    id: node.id,
    type: node.type || 'default',
    data: node.data,
    selected: true, // Set to true so input fields are interactive in focus mode
    isConnectable: false, // Disable handles in focus mode
    zIndex: 10,
    xPos: 0,
    yPos: 0,
    dragHandle: undefined,
    dragging: false,
    targetPosition: undefined,
    sourcePosition: undefined,
  }

  const renderNodeComponent = () => {
    switch (node.type) {
      case 'chat':
        return <ChatNode {...nodeProps} />
      case 'input':
        return <InputNode {...nodeProps} />
      case 'output':
        return <OutputNode {...nodeProps} />
      case 'file':
        return <FileNode {...nodeProps} />
      case 'screenshot':
        return <ScreenshotNode {...nodeProps} />
      case 'prompt':
        return <PromptNode {...nodeProps} />
      case 'note':
        return <NoteNode {...nodeProps} />
      default:
        return <DefaultNode {...nodeProps} />
    }
  }

  if (isFullscreen) {
    // Fullscreen mode - make all nodes same size to fill display
    return (
      <div className="w-full h-full flex items-center justify-center p-4 md:p-8">
        <div
          className="transform transition-transform duration-300 ease-in-out"
          style={{
            transform: 'scale(1)',
            transformOrigin: 'center',
            maxWidth: '100%',
            maxHeight: '100%',
          } as React.CSSProperties}
        >
          <div className="min-w-[min(600px,80vw)] max-w-[min(800px,90vw)]">
            {renderNodeComponent()}
          </div>
        </div>
      </div>
    )
  }

  // Split view mode - maintain original size with responsive container
  return (
    <div className="w-full h-full flex items-center justify-center p-4">
      <div
        className="transform transition-transform duration-300 ease-in-out"
        style={{
          transform: 'scale(0.85)',
          transformOrigin: 'center',
          maxWidth: '100%',
          maxHeight: '100%',
        }}
      >
        {renderNodeComponent()}
      </div>
    </div>
  )
}

export const FocusModeContainer: React.FC<FocusModeContainerProps> = ({
  nodes,
  edges,
  children,
  onChange,
}) => {
  const {
    currentMode,
    focusedNodeId,
    halfScreenSide,
    exitFocus,
    goBack,
    canGoBack,
    replaceFocusedNode,
  } = useAdvancedFocusModeStore()

  const { setNodes, setEdges: _setEdges } = useReactFlow()

  // Use useNodes and useEdges hooks to get live data from the React Flow store
  // This ensures the focus UI always reflects real-time canvas state (deletes, adds)
  const storeNodes = useNodes()
  const storeEdges = useEdges()

  // Use store data when available, otherwise fall back to props passed in
  const currentNodes = storeNodes.length > 0 ? storeNodes : nodes
  const currentEdges = storeEdges.length > 0 ? storeEdges : edges

  const isInFocusMode =
    currentMode === 'focus_full' || currentMode === 'focus_half'

  // Find focused node - MUST be at top level before conditionals (used in fullscreen mode)
  const focusedNode = React.useMemo(() =>
    currentNodes.find((n) => n.id === focusedNodeId),
    [currentNodes, focusedNodeId]
  )

  // Create a simple hash of node data for key (avoids JSON.stringify circular ref issues)
  const getNodeDataHash = React.useCallback((node: Node | null | undefined) => {
    if (!node) return 'null'
    const data = node.data as any
    return `${node.id}-${data.messages?.length || 0}-${data.fileContent?.length || 0}-${data.content?.length || 0}`
  }, [])

  // Track previous focus mode state to detect exit transition
  const prevIsInFocusMode = React.useRef(isInFocusMode)

  // Keep a ref to storeNodes to avoid having it in the dependency array
  const storeNodesRef = React.useRef(storeNodes)
  storeNodesRef.current = storeNodes

  // Sync state back to parent ONLY when exiting focus mode
  useEffect(() => {
    // If we were in focus mode and now we are not (exit transition)
    if (prevIsInFocusMode.current && !isInFocusMode && onChange && storeNodesRef.current.length > 0) {
      console.log('🔄 [FocusModeContainer] Exiting focus mode, syncing nodes to parent')
      onChange(storeNodesRef.current)
    }

    // Update ref for next render
    prevIsInFocusMode.current = isInFocusMode
  }, [isInFocusMode, onChange]) // Removed storeNodes from dependencies to prevent infinite loop

  // Handle node actions in fullscreen mode - MUST be at top level before any conditionals
  const handleNodeAction = useCallback((action: 'delete' | 'duplicate' | 'bookmark', nodeId: string) => {
    switch (action) {
      case 'delete':
        setNodes((currentNodes) => currentNodes.filter((n) => n.id !== nodeId))
        // Delay exit to ensure the React Flow store update is applied before
        // the focus mode exits. Exiting immediately can cause the parent
        // to sync stale nodes back into the canvas, restoring the deleted node.
        if (nodeId === focusedNodeId) {
          setTimeout(() => exitFocus(), 0)
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('node-deleted', { detail: { nodeId } }))
          window.dispatchEvent(new CustomEvent('force-save-canvas'))
        }
        break
      case 'duplicate':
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
          setNodes((currentNodes) => [...currentNodes, duplicatedNode])
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('node-duplicated', { detail: { nodeId, newNodeId } }))
            window.dispatchEvent(new CustomEvent('force-save-canvas'))
          }
        }
        break
      case 'bookmark':
        const nodeToBookmark = nodes.find((n) => n.id === nodeId)
        if (nodeToBookmark) {
          import('@/lib/stores/bookmark-store').then(({ useBookmarkStore }) => {
            const bookmarkStore = useBookmarkStore.getState()
            const data = nodeToBookmark.data as any
            const canvasId = data?.canvasId
            if (typeof canvasId !== 'string' || !canvasId) return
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
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('node-bookmarked', { detail: { nodeId } }))
          }
        }
        break
    }
  }, [nodes, focusedNodeId, exitFocus, setNodes])

  // Comprehensive logging
  useEffect(() => {
    console.log('🎯 [FocusModeContainer] State changed:', {
      currentMode,
      focusedNodeId,
      halfScreenSide,
      isInFocusMode,
      timestamp: new Date().toLocaleTimeString(),
    })
  }, [currentMode, focusedNodeId, halfScreenSide, isInFocusMode])

  // Handle ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isInFocusMode) {
        e.preventDefault()
        // If we're in fullscreen, pressing Escape should go straight back
        // to normal mode instead of navigating back to split mode.
        if (currentMode === 'focus_full') {
          exitFocus()
          return
        }

        if (canGoBack()) {
          goBack()
        } else {
          exitFocus()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isInFocusMode, canGoBack, goBack, exitFocus, currentMode])

  return (
    <div className="relative w-full h-full">
      {/* Main Canvas (Children) - Hidden when in focus mode but kept mounted for state sync */}
      <div
        className="w-full h-full"
        style={{
          visibility: isInFocusMode ? 'hidden' : 'visible',
          position: isInFocusMode ? 'absolute' : 'relative',
          zIndex: 0
        }}
      >
        {children}
      </div>

      {/* Full-screen focus mode overlay */}
      {isInFocusMode && currentMode === 'focus_full' && focusedNodeId && (
        <div className="absolute inset-0 z-50 bg-white dark:bg-gray-800">
          <div className="relative w-full h-full overflow-hidden flex flex-col">
            {/* Focus Mode Header */}
            <FocusModeHeader onExit={exitFocus} />

            {/* Focused Node Container - fullscreen with SmartResponsiveNodeRenderer */}
            <div className="flex-1 overflow-hidden">
              {focusedNode ? (
                <SmartResponsiveNodeRenderer
                  key={getNodeDataHash(focusedNode)}
                  node={focusedNode}
                  mode="fullscreen"
                  className="w-full h-full"
                  onNodeAction={handleNodeAction}
                />
              ) : (
                <div className="h-full flex items-center justify-center">
                  <p className="text-gray-500 dark:text-gray-400">No node selected</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Half-screen split mode overlay */}
      {isInFocusMode && currentMode === 'focus_half' && focusedNodeId && (
        <div className="absolute inset-0 z-50 bg-white dark:bg-gray-800">
          <div className="relative w-full h-full overflow-hidden">
            <SplitViewWithNodeCards
              nodes={currentNodes}
              edges={currentEdges}
              focusedNodeId={focusedNodeId}
              onNodeSelect={(nodeId) => {
                // Update focused node in store
                replaceFocusedNode(nodeId, 'left')
              }}
              onExit={exitFocus}
            />
          </div>
        </div>
      )}
    </div>
  )
}

export default FocusModeContainer
