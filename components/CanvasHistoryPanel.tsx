'use client'

import { useEffect, useMemo } from 'react'
import { useCanvasWorkspaceStore } from '@/lib/stores/canvas-workspace-store'

interface CanvasHistoryPanelProps {
  canvasId: string
}

function formatTimestamp(timestamp: string) {
  const date = new Date(timestamp)
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

function eventSummary(eventType: string, data: Record<string, unknown>) {
  switch (eventType) {
    case 'node_added':
      return `Node added${data.label ? `: ${data.label}` : ''}`
    case 'node_deleted':
      return `Node deleted${data.nodeId ? `: ${data.nodeId}` : ''}`
    case 'node_moved':
      return `Node moved${data.nodeId ? `: ${data.nodeId}` : ''}`
    case 'edge_added':
      return `Connection created`
    case 'edge_deleted':
      return `Connection removed`
    case 'title_changed':
      return `Title updated${data.title ? ` → ${data.title}` : ''}`
    default:
      return eventType.replace(/_/g, ' ')
  }
}

export default function CanvasHistoryPanel({ canvasId }: CanvasHistoryPanelProps) {
  const history = useCanvasWorkspaceStore((state) => state.history)
  const setHistory = useCanvasWorkspaceStore((state) => state.setHistory)
  const isHistoryLoading = useCanvasWorkspaceStore((state) => state.isHistoryLoading)
  const setHistoryLoading = useCanvasWorkspaceStore((state) => state.setHistoryLoading)

  useEffect(() => {
    let cancelled = false

    const loadHistory = async () => {
      setHistoryLoading(true)
      try {
        const response = await fetch(`/api/canvas-events/${canvasId}`)
        if (!response.ok) {
          throw new Error(await response.text())
        }
        const data = await response.json()
        if (!cancelled && Array.isArray(data.events)) {
          setHistory(data.events)
        }
      } catch (error) {
        console.error('Failed to load canvas history:', error)
      } finally {
        if (!cancelled) {
          setHistoryLoading(false)
        }
      }
    }

    loadHistory()

    return () => {
      cancelled = true
    }
  }, [canvasId, setHistory, setHistoryLoading])

  const groupedHistory = useMemo(() => history, [history])

  const handleRefresh = async () => {
    setHistoryLoading(true)
    try {
      const response = await fetch(`/api/canvas-events/${canvasId}`)
      if (!response.ok) {
        throw new Error(await response.text())
      }
      const data = await response.json()
      if (Array.isArray(data.events)) {
        setHistory(data.events)
      }
    } catch (error) {
      console.error('Failed to refresh canvas history:', error)
    } finally {
      setHistoryLoading(false)
    }
  }

  const handleJumpToNode = (nodeId?: unknown) => {
    if (typeof nodeId !== 'string') return
    const instance = window.reactFlowInstance
    if (!instance) return

    const node = instance.getNode(nodeId)
    if (!node) return

    const position = node.position
    const x = position.x + (node.width ? node.width / 2 : 0)
    const y = position.y + (node.height ? node.height / 2 : 0)

    instance.setCenter(x, y, { zoom: 1.1, duration: 500 })
    instance.setNodes((nodes) =>
      nodes.map((n) => ({
        ...n,
        selected: n.id === nodeId,
      }))
    )
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">History</h2>
          <p className="text-xs text-gray-500">Recent changes in this canvas</p>
        </div>
        <button
          onClick={handleRefresh}
          className="text-xs text-gray-500 hover:text-gray-800"
        >
          Refresh
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {isHistoryLoading ? (
          <div className="p-4 text-sm text-gray-500">Loading history...</div>
        ) : groupedHistory.length === 0 ? (
          <div className="p-4 text-sm text-gray-500">
            No history available yet. Start editing the canvas to see updates.
          </div>
        ) : (
          <ul className="divide-y divide-gray-200">
            {groupedHistory.map((event) => {
              const data = (event.event_data || {}) as Record<string, unknown>
              const nodeId = (data.nodeId ?? data.sourceNodeId ?? data.targetNodeId) as
                | string
                | undefined

              return (
                <li key={event.id} className="p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-gray-900 font-medium">
                      {eventSummary(event.event_type, data)}
                    </div>
                    <div className="text-xs text-gray-400 whitespace-nowrap">
                      {formatTimestamp(event.created_at)}
                    </div>
                  </div>
                  <div className="mt-2 text-xs text-gray-500 break-words">
                    {Object.keys(data).length === 0
                      ? 'No additional details'
                      : JSON.stringify(data)}
                  </div>
                  {nodeId && (
                    <button
                      onClick={() => handleJumpToNode(nodeId)}
                      className="mt-2 text-xs text-purple-600 hover:text-purple-800"
                    >
                      Jump to node
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
