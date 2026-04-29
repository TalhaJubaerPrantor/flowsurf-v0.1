/**
 * Smart Responsive Node Renderer - Makes nodes fill available space perfectly
 *
 * Purpose:
 * - Import existing node components without recreating them
 * - Make nodes responsive to fill 100% of available space
 * - Fullscreen: Node takes entire viewport
 * - Split-screen: Node takes 50% viewport (half screen)
 * - No empty spaces, proper content adaptation
 */

'use client'

import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useReactFlow } from 'reactflow'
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
import type { Node } from 'reactflow'

interface SmartResponsiveNodeRendererProps {
    node: Node
    mode: 'fullscreen' | 'split-screen'
    onClose?: () => void
    className?: string
    onNodeAction?: (action: 'delete' | 'duplicate' | 'bookmark', nodeId: string) => void
}

export const SmartResponsiveNodeRenderer: React.FC<SmartResponsiveNodeRendererProps> = ({
    node,
    mode,
    onClose,
    className = '',
    onNodeAction,
}) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })
    const [, forceUpdate] = useState({})

    // Get React Flow helpers at component level so hooks are called at top-level
    const { setNodes, getNode } = useReactFlow()

    // Create node action handlers for both fullscreen and split mode
    const createNodeActionHandlers = useCallback(() => {
        // Provide delete/duplicate/bookmark handlers to node components.
        // If a parent provides `onNodeAction`, prefer that. Otherwise perform
        // direct mutations against the React Flow store so overlays without
        // parent handlers still remove nodes.

        const deleteHandler = () => {
            if (onNodeAction) {
                onNodeAction('delete', node.id)
            } else {
                console.log('🚪 [SmartResponsive] No onNodeAction: deleting node directly:', node.id)
                setNodes((nds) => nds.filter((n) => n.id !== node.id))
                // Dispatch a custom event for other listeners
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('node-deleted', { detail: { nodeId: node.id } }))
                    window.dispatchEvent(new CustomEvent('force-save-canvas'))
                }
            }

            // Close the overlay/panel after deleting the node
            onClose?.()
        }

        const duplicateHandler = () => {
            if (onNodeAction) {
                onNodeAction('duplicate', node.id)
            } else {
                // Basic duplication fallback: clone minimal node data
                const existing = getNode(node.id)
                if (!existing) return
                const duplicated = {
                    ...existing,
                    id: `${Date.now()}-dup`,
                    position: {
                        x: (existing.position?.x ?? 0) + 40,
                        y: (existing.position?.y ?? 0) + 40,
                    },
                    selected: true,
                }
                setNodes((nds) => [...nds, duplicated])
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('node-duplicated', { detail: { nodeId: node.id, newNodeId: duplicated.id } }))
                    window.dispatchEvent(new CustomEvent('force-save-canvas'))
                }
            }
        }

        const bookmarkHandler = () => {
            if (onNodeAction) {
                onNodeAction('bookmark', node.id)
            } else {
                // No-op bookmark fallback — close overlay
                onClose?.()
            }
        }

        return {
            deleteNode: deleteHandler,
            duplicateNode: duplicateHandler,
            bookmarkNode: bookmarkHandler,
            isDeleting: false,
            isDuplicating: false,
            isBookmarking: false,
            isCloseMode: false,
        }
    }, [onNodeAction, node.id, mode, onClose, setNodes, getNode])

    // Track container size for debugging
    useEffect(() => {
        const updateSize = () => {
            if (containerRef.current) {
                const { clientWidth, clientHeight } = containerRef.current
                const headerHeight = mode === 'split-screen' ? 0 : 48 // No header in split-screen
                const padding = mode === 'split-screen' ? 16 : 32 // More padding in split-screen (8px * 2 sides)
                const availableHeight = clientHeight - headerHeight
                const availableWidth = clientWidth - padding

                // Add some debug logging in development
                if (process.env.NODE_ENV === 'development') {
                    console.log(`📐 [SmartResponsive] Container size update:`, {
                        mode,
                        clientWidth,
                        clientHeight,
                        availableWidth,
                        availableHeight,
                    })
                }

                setContainerSize({
                    width: availableWidth,
                    height: availableHeight
                })
            }
        }

        updateSize()

        const resizeObserver = new ResizeObserver(updateSize)
        if (containerRef.current) {
            resizeObserver.observe(containerRef.current)
        }

        return () => resizeObserver.disconnect()
    }, [mode])

    // Force re-render when node data changes (for chat messages, file uploads, etc.)
    useEffect(() => {
        forceUpdate({})
    }, [node.data])

    // Create node props that override fixed dimensions with responsive behavior
    const nodeActionHandlers = createNodeActionHandlers()
    const nodeProps = {
        id: node.id,
        type: node.type || 'default',
        data: {
            ...node.data,
            // Override dimensions to make nodes fill container
            _responsiveMode: mode,
            _containerWidth: containerSize.width,
            _containerHeight: containerSize.height,
            // Ensure hover actions are enabled in split mode
            _enableHoverActions: true,
            // Provide action handlers for split mode
            ...nodeActionHandlers,
        },
        selected: true,
        isConnectable: false,
        zIndex: 10,
        xPos: 0,
        yPos: 0,
        dragHandle: undefined,
        dragging: false,
        targetPosition: undefined,
        sourcePosition: undefined,
    }

    // Render the actual node component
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


    return (
        <div
            ref={containerRef}
            className={`relative bg-white dark:bg-gray-800 ${className}`}
            style={{
                width: '100%',
                height: '100%',
                overflow: 'hidden',
            }}
        >


            {/* Content Area - fills entire space */}
            <div
                className="absolute inset-0"
                style={{
                    top: '0', // Always start from top - no headers
                    bottom: 0,
                    left: 0,
                    right: 0,
                }}
            >
                <div
                    className="w-full h-full"
                    style={{
                        padding: mode === 'split-screen' ? '4px' : '16px', // Minimal padding in split-screen
                        overflow: 'hidden',
                    }}
                >
                    {/* Node wrapper - centers node in available space */}
                    <div
                        className="relative flex items-center justify-center"
                        style={{
                            width: '100%',
                            height: '100%',
                        }}
                    >
                        {renderNodeComponent()}
                    </div>
                </div>
            </div>

        </div>
    )
}

/**
 * Fullscreen overlay using smart renderer
 */
interface SmartFullscreenNodeOverlayProps {
    node: Node
    onClose: () => void
}

export const SmartFullscreenNodeOverlay: React.FC<SmartFullscreenNodeOverlayProps> = ({
    node,
    onClose,
}) => {
    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose()
            }
        }

        window.addEventListener('keydown', handleEsc)
        return () => window.removeEventListener('keydown', handleEsc)
    }, [onClose])

    if (typeof window === 'undefined') return null

    return createPortal(
        <div className="fixed inset-0 z-[9999] bg-white dark:bg-gray-800">
            <SmartResponsiveNodeRenderer
                node={node}
                mode="fullscreen"
                onClose={onClose}
                className="w-screen h-screen"
            />
        </div>,
        document.body
    )
}

/**
 * Split-screen panel using smart renderer
 */
interface SmartSplitScreenNodePanelProps {
    node: Node
    position: 'left' | 'right'
    onClose?: () => void
}

export const SmartSplitScreenNodePanel: React.FC<SmartSplitScreenNodePanelProps> = ({
    node,
    position,
    onClose,
}) => {
    const positionStyles = position === 'left'
        ? 'left-0'
        : 'right-0'

    return (
        <div
            className={`
        fixed top-0 bottom-0 z-[9998] bg-white dark:bg-gray-800 w-1/2
        ${positionStyles}
      `}
        >
            <SmartResponsiveNodeRenderer
                node={node}
                mode="split-screen"
                onClose={onClose}
                className="w-full h-full"
            />
        </div>
    )
}

// Import createPortal
import { createPortal } from 'react-dom'

export default SmartResponsiveNodeRenderer