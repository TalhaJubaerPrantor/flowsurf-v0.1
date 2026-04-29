'use client'

import { useEffect, useMemo, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Search, Bookmark, ChevronDown, MoreVertical, FileText, MessageSquare, Pencil, Trash2, Workflow } from 'lucide-react'
import { useFlowsStore } from '@/lib/stores/flows-store'
import { useCanvasWorkspaceStore } from '@/lib/stores/canvas-workspace-store'
import { Spinner } from '@/components/Spinner'
import type { Node } from 'reactflow'

interface FlowsSidebarContentProps {
  currentCanvasId: string
  collapsed?: boolean
}

interface FlowWithNodes {
  id: string
  title: string
  nodes: Array<{ type: string; label?: string; fileName?: string; data?: any }>
}

export default function FlowsSidebarContent({ currentCanvasId, collapsed = false }: FlowsSidebarContentProps) {
  const router = useRouter()
  const flows = useFlowsStore((state) => state.flows)
  const setFlows = useFlowsStore((state) => state.setFlows)
  const setSelectedFlow = useFlowsStore((state) => state.setSelectedFlow)
  const upsertFlow = useFlowsStore((state) => state.upsertFlow)
  const removeFlow = useFlowsStore((state) => state.removeFlow)
  const isLoading = useFlowsStore((state) => state.isLoading)
  const setLoading = useFlowsStore((state) => state.setLoading)
  const setError = useFlowsStore((state) => state.setError)
  const requestLibraryModal = useCanvasWorkspaceStore((state) => state.requestLibraryModal)
  const [flowsWithNodes, setFlowsWithNodes] = useState<FlowWithNodes[]>([])
  const [showSearch, setShowSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [expandedFlows, setExpandedFlows] = useState<Set<string>>(new Set())
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let isMounted = true

    const loadFlows = async () => {
      setLoading(true)
      try {
        const response = await fetch('/api/flows')
        if (!response.ok) {
          throw new Error(await response.text())
        }
        const data = await response.json()
        if (isMounted && Array.isArray(data.flows)) {
          setError(null)
          setFlows(data.flows)
          
          // Load nodes for each flow (do this asynchronously after setting flows)
          const loadNodesForFlows = async () => {
            const flowsWithNodesData = await Promise.all(
              data.flows.map(async (flow: any) => {
                try {
                  const canvasResponse = await fetch(`/api/flows/${flow.id}`)
                  if (!canvasResponse.ok) return { id: flow.id, title: flow.title, nodes: [] }
                  const canvasData = await canvasResponse.json()
                  const content = canvasData?.flow?.content
                  if (content) {
                    const parsed = typeof content === 'string' ? JSON.parse(content) : content
                    const nodes = parsed.nodes || []
                    // Get first 3-4 nodes as examples
                    const exampleNodes = nodes.slice(0, 4).map((node: Node) => ({
                      type: node.type || 'default',
                      label: (node.data as any)?.label,
                      fileName: (node.data as any)?.fileName,
                      data: node.data,
                    }))
                    return { id: flow.id, title: flow.title, nodes: exampleNodes }
                  }
                  return { id: flow.id, title: flow.title, nodes: [] }
                } catch (error) {
                  console.error(`Error loading nodes for flow ${flow.id}:`, error)
                  return { id: flow.id, title: flow.title, nodes: [] }
                }
              })
            )
            if (isMounted) {
              setFlowsWithNodes(flowsWithNodesData)
            }
          }
          void loadNodesForFlows()
        }
      } catch (error) {
        console.error('Failed to load flows:', error)
        if (isMounted) {
          setError('Failed to load flows')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    void loadFlows()

    return () => {
      isMounted = false
    }
  }, [setFlows, setLoading, setError])

  useEffect(() => {
    setSelectedFlow(currentCanvasId)
  }, [currentCanvasId, setSelectedFlow])

  useEffect(() => {
    if (!currentCanvasId) return
    if (flows.some((flow) => flow.id === currentCanvasId)) {
      return
    }

    let cancelled = false
    const fetchCurrent = async () => {
      try {
        const response = await fetch(`/api/flows/${currentCanvasId}`)
        if (!response.ok) {
          return
        }
        const data = await response.json()
        if (!cancelled && data?.flow) {
          upsertFlow(data.flow)
        }
      } catch (error) {
        console.error('Failed to fetch current flow:', error)
      }
    }

    void fetchCurrent()
    return () => {
      cancelled = true
    }
  }, [currentCanvasId, flows, upsertFlow])

  const handleNavigate = (flowId: string) => {
    if (flowId === currentCanvasId) {
      return
    }
    setSelectedFlow(flowId)
    router.push(`/canvas/${flowId}`)
  }

  const handleCreateFlow = async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Untitled Flow' }),
      })
      if (!response.ok) {
        throw new Error(await response.text())
      }
      const data = await response.json()
      if (data?.flow) {
        setError(null)
        upsertFlow(data.flow)
        setSelectedFlow(data.flow.id)
        router.push(`/canvas/${data.flow.id}`)
      }
    } catch (error) {
      console.error('Failed to create flow:', error)
      setError('Failed to create flow')
    } finally {
      setLoading(false)
    }
  }

  const getNodeIcon = (nodeType: string, data?: any) => {
    if (nodeType === 'file' || nodeType === 'upload') {
      const fileName = data?.fileName || data?.label || ''
      if (fileName.toLowerCase().endsWith('.pdf')) {
        return <FileText className="w-4 h-4 text-red-500" />
      }
      return <FileText className="w-4 h-4 text-gray-600" />
    }
    if (nodeType === 'chat') {
      return <MessageSquare className="w-4 h-4 text-blue-500" />
    }
    return <FileText className="w-4 h-4 text-gray-600" />
  }

  const getNodeLabel = (node: { type: string; label?: string; fileName?: string; data?: any }) => {
    if (node.fileName) return node.fileName
    if (node.label) return node.label
    if (node.type === 'chat') return 'information chat'
    return node.type
  }

  const sortedFlows = useMemo(() => {
    let filtered = flowsWithNodes
    
    // Filter by search query if it exists
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter(flow => 
        flow.title.toLowerCase().includes(query)
      )
    }
    
    return filtered.sort((a, b) => {
      const flowA = flows.find(f => f.id === a.id)
      const flowB = flows.find(f => f.id === b.id)
      const aDate = flowA?.updated_at ? new Date(flowA.updated_at).getTime() : 0
      const bDate = flowB?.updated_at ? new Date(flowB.updated_at).getTime() : 0
      return bDate - aDate
    })
  }, [flowsWithNodes, flows, searchQuery])
  
  // Handle search input visibility with 10-second timeout of inactivity
  useEffect(() => {
    if (!showSearch) return
    
    // Clear any existing timeout
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current)
    }
    
    // Set timeout to hide search after 10 seconds of inactivity
    searchTimeoutRef.current = setTimeout(() => {
      setShowSearch(false)
      setSearchQuery('')
    }, 10000)
    
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current)
      }
    }
  }, [showSearch, searchQuery])
  
  const handleSearchClick = () => {
    setShowSearch(true)
    setSearchQuery('')
  }
  
  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value)
    // Reset timeout on input change - each keystroke resets the 10-second timer
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current)
    }
    searchTimeoutRef.current = setTimeout(() => {
      setShowSearch(false)
      setSearchQuery('')
    }, 10000)
  }

  // Handle click outside to close menu
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Element)) {
        setOpenMenuId(null)
      }
    }

    if (openMenuId) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => {
        document.removeEventListener('mousedown', handleClickOutside)
      }
    }
  }, [openMenuId])

  const handleMenuClick = (e: React.MouseEvent, flowId: string) => {
    e.stopPropagation()
    setOpenMenuId(openMenuId === flowId ? null : flowId)
  }

  const handleRename = async (flowId: string, currentTitle: string) => {
    // Close menu first
    setOpenMenuId(null)
    // Use setTimeout to ensure menu closes and click events are processed before setting rename mode
    setTimeout(() => {
      setRenamingId(flowId)
      setRenameValue(currentTitle)
    }, 100)
  }

  const handleRenameSubmit = async (flowId: string) => {
    const trimmed = renameValue.trim()
    if (!trimmed || trimmed === flows.find(f => f.id === flowId)?.title) {
      setRenamingId(null)
      setRenameValue('')
      return
    }

    try {
      const response = await fetch(`/api/flows/${flowId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rename', title: trimmed }),
      })
      if (!response.ok) {
        throw new Error(await response.text())
      }
      const data = await response.json()
      if (data?.flow) {
        setError(null)
        upsertFlow(data.flow)
        // Update flowsWithNodes
        setFlowsWithNodes(prev => 
          prev.map(flow => flow.id === flowId ? { ...flow, title: trimmed } : flow)
        )
      }
      setRenamingId(null)
      setRenameValue('')
    } catch (error) {
      console.error('Failed to rename flow:', error)
      setError('Failed to rename flow')
      setRenamingId(null)
      setRenameValue('')
    }
  }

  const handleRenameCancel = () => {
    setRenamingId(null)
    setRenameValue('')
  }

  const toggleFlowExpansion = (flowId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setExpandedFlows(prev => {
      const newSet = new Set(prev)
      if (newSet.has(flowId)) {
        newSet.delete(flowId)
      } else {
        newSet.add(flowId)
      }
      return newSet
    })
  }

  const handleDelete = async (flowId: string) => {
    setOpenMenuId(null)
    if (!confirm('Are you sure you want to delete this flow?')) {
      return
    }

    try {
      const response = await fetch(`/api/flows/${flowId}`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        throw new Error(await response.text())
      }
      removeFlow(flowId)
      // Remove from flowsWithNodes
      setFlowsWithNodes(prev => prev.filter(flow => flow.id !== flowId))
      
      // If deleted flow was current, navigate to another flow or create new one
      if (flowId === currentCanvasId) {
        const remaining = flows.filter(f => f.id !== flowId)
        if (remaining.length > 0) {
          router.push(`/canvas/${remaining[0].id}`)
        } else {
          await handleCreateFlow()
        }
      }
    } catch (error) {
      console.error('Failed to delete flow:', error)
      setError('Failed to delete flow')
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* New Flow Button */}
      <button
        onClick={handleCreateFlow}
        disabled={isLoading}
        className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 px-2 py-1.5 text-blue-600 dark:text-blue-400 text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed mb-4"
      >
        {isLoading ? (
          <>
            <Spinner size={14} />
            <span className="text-xs">Creating...</span>
          </>
        ) : (
          <>
            <Plus className="w-3.5 h-3.5" />
            <span>New Flow</span>
          </>
        )}
      </button>

      {/* Navigation Items */}
      <div className="flex flex-col gap-1 mb-4">
        <div className="relative h-10 overflow-hidden">
          <input
            type="text"
            value={searchQuery}
            onChange={handleSearchChange}
            placeholder="Search flows..."
            autoFocus={showSearch}
            className={`absolute inset-0 w-[calc(100%-0.5rem)] px-3 py-2 text-sm text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:border-gray-400 dark:focus:border-gray-500 transition-all duration-300 ease-in-out ${
              showSearch
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 -translate-y-full pointer-events-none'
            }`}
          />
          <button 
            onClick={handleSearchClick}
            className={`absolute inset-0 flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all duration-300 ease-in-out ${
              showSearch
                ? 'opacity-0 translate-y-full pointer-events-none'
                : 'opacity-100 translate-y-0'
            }`}
          >
            <Search className="w-4 h-4" />
            Search
          </button>
        </div>
        <button 
          onClick={() => requestLibraryModal(currentCanvasId)}
          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
        >
          <Bookmark className="w-4 h-4" />
          Bookmarks
        </button>
      </div>

      {/* Recents Section */}
      <div className="flex-1 overflow-y-auto">
        <h3 className="px-3 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
          Recents
        </h3>
        <div className="space-y-2">
          {isLoading && flowsWithNodes.length === 0 ? (
            <div className="px-3 py-4 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              <Spinner size={16} />
              Loading flows...
            </div>
          ) : sortedFlows.length === 0 ? (
            <div className="px-3 py-4 text-sm text-gray-500 dark:text-gray-400">
              No flows yet. Create a flow to get started.
            </div>
          ) : (
            sortedFlows.map((flowWithNodes) => {
              const isSelected = flowWithNodes.id === currentCanvasId
              const isExpanded = expandedFlows.has(flowWithNodes.id)
              const hasNodes = flowWithNodes.nodes && flowWithNodes.nodes.length > 0

              return (
                <div
                  key={flowWithNodes.id}
                  data-flow-id={flowWithNodes.id}
                  onClick={(e) => {
                    // Don't navigate if clicking on menu, dropdown, or if renaming
                    const target = e.target as HTMLElement
                    if (
                      target.closest('[role="menu"]') ||
                      target.closest('button[title="More options"]') ||
                      target.closest('button[title*="Collapse"], button[title*="Expand"]') ||
                      openMenuId === flowWithNodes.id ||
                      renamingId === flowWithNodes.id
                    ) {
                      return
                    }
                    handleNavigate(flowWithNodes.id)
                  }}
                  className={`px-3 py-2 rounded-lg cursor-pointer transition-colors flow-item ${
                    isSelected
                      ? 'bg-gray-100 dark:bg-gray-800'
                      : 'hover:bg-gray-50 dark:hover:bg-gray-900/50'
                  }`}
                >
                  <div className={`flex justify-between gap-2 transition-all duration-300 ${
                    isExpanded ? 'items-start' : 'items-center'
                  }`}>
                    <div className={`flex gap-2 flex-1 min-w-0 transition-all duration-300 ${
                      isExpanded ? 'items-start' : 'items-center'
                    }`}>
                      {/* Flow Icon */}
                      <div className={`flex-shrink-0 transition-all duration-300 ${
                        isExpanded ? 'mt-0.5' : 'mt-0'
                      }`}>
                        <Workflow className="w-4 h-4 text-gray-600 dark:text-gray-400" />
                      </div>

                      <div className="flex-1 min-w-0">
                        {renamingId === flowWithNodes.id ? (
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={(e) => {
                              // Don't submit if clicking within the same flow item
                              const relatedTarget = e.relatedTarget as HTMLElement | null
                              if (relatedTarget && relatedTarget.closest(`[data-flow-id="${flowWithNodes.id}"]`)) {
                                return
                              }
                              handleRenameSubmit(flowWithNodes.id)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                handleRenameSubmit(flowWithNodes.id)
                              } else if (e.key === 'Escape') {
                                e.preventDefault()
                                handleRenameCancel()
                              }
                              e.stopPropagation()
                            }}
                            onFocus={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            autoFocus
                            className="w-full px-1 py-0.5 text-sm font-medium bg-white dark:bg-gray-800 border border-blue-500 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        ) : (
                          <div className={`text-sm font-medium truncate ${
                            isSelected
                              ? 'text-gray-900 dark:text-gray-100'
                              : 'text-gray-700 dark:text-gray-300'
                          }`}>
                            {flowWithNodes.title}
                          </div>
                        )}
                        
                        {/* Node Examples */}
                        {hasNodes && (
                          <div
                            className="grid transition-all duration-300 ease-in-out overflow-hidden"
                            style={{
                              gridTemplateRows: isExpanded ? '1fr' : '0fr',
                              marginTop: isExpanded ? '0.75rem' : '0',
                            }}
                          >
                            <div className="min-h-0">
                              <div className="flex flex-col gap-3">
                                {flowWithNodes.nodes.slice(0, 3).map((node, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400"
                                    style={{
                                      opacity: isExpanded ? 1 : 0,
                                      transition: `opacity 300ms ease-in-out ${idx * 50}ms`,
                                    }}
                                  >
                                    {getNodeIcon(node.type, node.data)}
                                    <span className="truncate">{getNodeLabel(node)}</span>
                                  </div>
                                ))}
                                {flowWithNodes.nodes.length > 3 && (
                                  <div
                                    className="text-xs text-gray-400 dark:text-gray-500"
                                    style={{
                                      opacity: isExpanded ? 1 : 0,
                                      transition: `opacity 300ms ease-in-out ${flowWithNodes.nodes.length * 50}ms`,
                                    }}
                                  >
                                    +{flowWithNodes.nodes.length - 3} more
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Dropdown chevron */}
                    {hasNodes && (
                      <button
                        onClick={(e) => toggleFlowExpansion(flowWithNodes.id, e)}
                        className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors flex-shrink-0"
                        title={isExpanded ? 'Collapse nodes' : 'Expand nodes'}
                      >
                        <ChevronDown
                          className={`w-4 h-4 text-gray-400 dark:text-gray-500 transition-transform duration-300 ease-in-out ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    )}

                    {/* 3-dot menu */}
                    <div className="relative flex-shrink-0" ref={menuRef}>
                      <button
                        onClick={(e) => handleMenuClick(e, flowWithNodes.id)}
                        onMouseDown={(e) => e.stopPropagation()}
                        className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
                        title="More options"
                      >
                        {collapsed ? (
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 16 16"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                            className="text-gray-400 dark:text-gray-500"
                          >
                            <rect x="2" y="2" width="4" height="12" rx="0.5" fill="currentColor" />
                            <rect x="7" y="2" width="7" height="12" rx="0.5" fill="currentColor" />
                          </svg>
                        ) : (
                          <MoreVertical className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                        )}
                      </button>
                      
                      {openMenuId === flowWithNodes.id && (
                        <div 
                          className="absolute right-0 top-8 z-50 w-32 rounded-md shadow-lg bg-white dark:bg-gray-800 ring-1 ring-black ring-opacity-5 focus:outline-none"
                          onClick={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                        >
                          <div className="py-1" role="menu">
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                e.preventDefault()
                                handleRename(flowWithNodes.id, flowWithNodes.title)
                              }}
                              onMouseDown={(e) => {
                                e.stopPropagation()
                                e.preventDefault()
                              }}
                              className="flex items-center gap-2 w-full px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                              role="menuitem"
                            >
                              <Pencil className="w-4 h-4" />
                              Rename
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                e.preventDefault()
                                handleDelete(flowWithNodes.id)
                              }}
                              onMouseDown={(e) => {
                                e.stopPropagation()
                                e.preventDefault()
                              }}
                              className="flex items-center gap-2 w-full px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                              role="menuitem"
                            >
                              <Trash2 className="w-4 h-4" />
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
