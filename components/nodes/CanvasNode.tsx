'use client'

import { memo, useEffect, useState, useRef } from 'react'
import { Handle, Position, NodeProps, useReactFlow, NodeResizer } from 'reactflow'
import { ScrollText, Loader2, Database, Bookmark, BookmarkCheck, Trash2 } from 'lucide-react'
import { getCanvasContext } from '@/lib/actions/canvas-context'
import { useNodeActions } from '@/lib/hooks/useNodeActions'
import { useBookmarkStore } from '@/lib/stores/bookmark-store'
import { useMemo } from 'react'
import Link from 'next/link'

export const CanvasNode = memo(({ id, data, isConnectable, selected }: NodeProps) => {
    const { setNodes } = useReactFlow()
    const [loading, setLoading] = useState(!data.contextContent)
    const [isHovered, setIsHovered] = useState(false)
    const [currentWidth, setCurrentWidth] = useState((data.style?.width as number) || 280)
    const nodeContainerRef = useRef<HTMLDivElement>(null)

    const {
        deleteNode,
        bookmarkNode,
        isBookmarking,
        isDeleting,
    } = useNodeActions({ nodeId: id })
    
    const bookmarks = useBookmarkStore((state) => state.bookmarks)
    const isBookmarked = useMemo(() => {
        return bookmarks.some((bookmark) => bookmark.node_id === id)
    }, [bookmarks, id])

    // Sync width when data changes externally
    useEffect(() => {
        if (data.style?.width) {
            setCurrentWidth(data.style.width as number)
        }
    }, [data.style?.width])

    useEffect(() => {
        // If we already have content and it's not stale (optional check), skip
        if (data.contextContent && !data._forceRefresh) return

        const fetchContext = async () => {
            const targetCanvasId = data.canvasLink
            if (!targetCanvasId) return

            setLoading(true)
            try {
                const result = await getCanvasContext(targetCanvasId)

                setNodes(nodes => nodes.map(node => {
                    if (node.id === id) {
                        return {
                            ...node,
                            data: {
                                ...node.data,
                                contextContent: result.content,
                                nodeCount: result.nodeCount,
                                canvasTitle: result.title,
                                _forceRefresh: false
                            }
                        }
                    }
                    return node
                }))
            } catch (error) {
                console.error('Failed to fetch canvas context:', error)
            } finally {
                setLoading(false)
            }
        }

        fetchContext()
    }, [data.canvasId, data.canvasLink, data._forceRefresh, id, setNodes, data.contextContent])

    const nodeTitle = data.canvasTitle || data.label || 'Loading...'
    const nodeWidth = currentWidth

    return (
        <div className="relative">
            <NodeResizer
                isVisible={true}
                minWidth={280}
                minHeight={220}
                color="#D1D5DB"
                handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
                lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
                onResize={(_, params) => {
                    const { width, height } = params;
                    // Update local styles immediately for smoothness
                    if (nodeContainerRef.current) {
                        nodeContainerRef.current.style.width = `${width}px`;
                        nodeContainerRef.current.style.height = `${height}px`;
                    }
                    // Update header width during resize
                    setCurrentWidth(width);
                }}
                onResizeEnd={(_, params) => {
                    const { width, height } = params;
                    setCurrentWidth(width);
                    setNodes((nodes) =>
                        nodes.map((node) =>
                            node.id === id
                                ? {
                                      ...node,
                                      style: {
                                          ...node.style,
                                          width,
                                          height,
                                      },
                                      data: {
                                          ...node.data,
                                          focusDimensions: { width, height },
                                      },
                                  }
                                : node
                        )
                    );
                }}
            />
            
            {/* Resize Handle Indicator - Always visible */}
            <div 
                className="absolute bottom-0 right-0 p-1 cursor-se-resize z-[200] text-gray-400 dark:text-gray-500 pointer-events-none"
                style={{ transform: 'translate(2px, 2px)' }}
            >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                    <path d="M11 5L5 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                    <path d="M11 9L9 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
            </div>

            {/* Top Header Bar - Outside Node */}
            <div
                className={`drag-handle bg-transparent border-transparent ${data._responsiveMode ? 'rounded-none' : 'rounded-t-xl'} px-3 py-2.5 flex items-center justify-between gap-2 z-[250] cursor-grab active:cursor-grabbing`}
                style={{
                    width: `${nodeWidth}px`,
                    marginBottom: '-1px', // Connect visually with the node below
                }}
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
            >
                {/* Title */}
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    {/* 3x3 Dot Grid Icon */}
                    <svg className="w-4 h-4 text-gray-400 dark:text-gray-500 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
                      <circle cx="3" cy="3" r="1.5" />
                      <circle cx="8" cy="3" r="1.5" />
                      <circle cx="13" cy="3" r="1.5" />
                      <circle cx="3" cy="8" r="1.5" />
                      <circle cx="8" cy="8" r="1.5" />
                      <circle cx="13" cy="8" r="1.5" />
                      <circle cx="3" cy="13" r="1.5" />
                      <circle cx="8" cy="13" r="1.5" />
                      <circle cx="13" cy="13" r="1.5" />
                    </svg>
                    <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate">
                        {nodeTitle.toUpperCase()}
                    </span>
                </div>

                {/* Buttons Container - Only Bookmark and Delete for imported canvas nodes - Visible only on hover */}
                <div className={`flex items-center gap-2 flex-shrink-0 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
                    {/* Bookmark Button */}
                    <button
                        onClick={(e) => {
                            e.stopPropagation()
                            bookmarkNode()
                        }}
                        disabled={isBookmarking}
                        className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                        title="Bookmark node"
                        aria-label="Bookmark node"
                    >
                        {isBookmarking ? (
                            <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
                        ) : isBookmarked ? (
                            <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={2} fill="currentColor" />
                        ) : (
                            <Bookmark className="w-3.5 h-3.5" strokeWidth={2} />
                        )}
                    </button>

                    {/* Delete Button */}
                    <button
                        onClick={(e) => {
                            e.stopPropagation()
                            deleteNode()
                        }}
                        disabled={isDeleting}
                        className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                        title="Delete node"
                        aria-label="Delete node"
                    >
                        {isDeleting ? (
                            <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
                        ) : (
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
                        )}
                    </button>
                </div>
            </div>

            <div
                ref={nodeContainerRef}
                className={`
                    group relative bg-white dark:bg-gray-800 
                    rounded-xl shadow-lg 
                    border-2 
                    transition-all duration-200 
                    hover:shadow-xl 
                    flex flex-col 
                    min-w-[280px]
                    ${selected && !data._responsiveMode
                        ? 'border-blue-500 shadow-2xl cursor-default'
                        : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 cursor-default'
                    }
                `}
                style={{
                    width: '100%',
                    height: '100%'
                }}
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
            >
            <div className="nodrag nopan p-4 pt-2 flex-1 flex flex-col h-full overflow-hidden">
                <div className="flex items-center gap-3 mb-3 flex-shrink-0">
                    <div className="p-2 bg-blue-50 dark:bg-blue-900/20 rounded-lg flex-shrink-0">
                        <Database className="h-5 w-5 text-blue-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                            {nodeTitle}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                            Canvas Import
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900/50 p-2 rounded-md flex-shrink-0 mb-3">
                    {loading ? (
                        <>
                            <Loader2 className="h-3 w-3 animate-spin flex-shrink-0" />
                            <span>Syncing content...</span>
                        </>
                    ) : (
                        <>
                            <ScrollText className="h-3 w-3 flex-shrink-0" />
                            <span>{data.nodeCount || 0} nodes included</span>
                        </>
                    )}
                </div>

                <Link href={`/canvas/${data.canvasLink}`}
                    className="mt-auto w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors flex-shrink-0"
                >
                    Open Canvas
                </Link>
            </div>

            {/* Left side handles */}
            <Handle
                type="target"
                position={Position.Left}
                id="target-left"
                isConnectable={isConnectable}
                className={`w-3 h-3 bg-blue-500 border-2 border-white dark:border-gray-800 ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
                style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
            />
            <Handle
                type="source"
                position={Position.Left}
                id="source-left"
                isConnectable={isConnectable}
                className={`w-3 h-3 bg-blue-500 border-2 border-white dark:border-gray-800 ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
                style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
            />

            {/* Right side handles */}
            <Handle
                type="source"
                position={Position.Right}
                id="source-right"
                isConnectable={isConnectable}
                className={`w-3 h-3 bg-blue-500 border-2 border-white dark:border-gray-800 ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
                style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
            />
            <Handle
                type="target"
                position={Position.Right}
                id="target-right"
                isConnectable={isConnectable}
                className={`w-3 h-3 bg-blue-500 border-2 border-white dark:border-gray-800 ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
                style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
            />

            {/* Top side handles */}
            <Handle
                type="source"
                position={Position.Top}
                id="source-top"
                isConnectable={isConnectable}
                className={`w-3 h-3 bg-blue-500 border-2 border-white dark:border-gray-800 ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
                style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
            />
            <Handle
                type="target"
                position={Position.Top}
                id="target-top"
                isConnectable={isConnectable}
                className={`w-3 h-3 bg-blue-500 border-2 border-white dark:border-gray-800 ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
                style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
            />

            {/* Bottom side handles */}
            <Handle
                type="source"
                position={Position.Bottom}
                id="source-bottom"
                isConnectable={isConnectable}
                className={`w-3 h-3 bg-blue-500 border-2 border-white dark:border-gray-800 ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
                style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
            />
            <Handle
                type="target"
                position={Position.Bottom}
                id="target-bottom"
                isConnectable={isConnectable}
                className={`w-3 h-3 bg-blue-500 border-2 border-white dark:border-gray-800 ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
                style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
            />
            </div>
        </div>
    )
})

CanvasNode.displayName = 'CanvasNode'
