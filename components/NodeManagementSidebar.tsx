/**
 * NodeManagementSidebar - Right-hand sidebar for node configuration
 * 
 * Key Responsibilities:
 * - Display all nodes in the canvas
 * - Provide quick actions: select, focus, delete, type change
 * - Show incoming/outgoing connections
 * - Create new nodes button
 * - Node search and filtering
 * 
 * Architecture:
 * - Canvas is for layout & connections only
 * - Sidebar handles all node management actions
 * - Separates concerns: visual from configuration
 */

'use client'

import React, { useMemo, useState } from 'react'
import { Node, Edge } from 'reactflow'
import {
  Plus,
  Trash2,
  Link2,
  Link2Off,
  Search,
  ChevronDown,
  Focus,
} from 'lucide-react'
import { useAdvancedFocusModeStore } from '@/lib/stores/advanced-focus-mode-store'

interface NodeManagementSidebarProps {
  nodes: Node[]
  edges: Edge[]
  onCreateNode: (type: string) => void
  onDeleteNode: (nodeId: string) => void
  onSelectNode: (nodeId: string) => void
  onChangeNodeType?: (nodeId: string, newType: string) => void
  selectedNodeId?: string | null
}

const NODE_TYPES = [
  { id: 'chat', label: 'Chat', color: 'bg-blue-500', icon: '💬' },
  { id: 'file', label: 'File', color: 'bg-purple-500', icon: '📄' },
  { id: 'note', label: 'Note', color: 'bg-yellow-500', icon: '📝' },
  { id: 'prompt', label: 'Prompt', color: 'bg-green-500', icon: '✨' },
  { id: 'web', label: 'Web', color: 'bg-red-500', icon: '🌐' },
  { id: 'page', label: 'Page', color: 'bg-indigo-500', icon: '📄' },
]

export const NodeManagementSidebar: React.FC<NodeManagementSidebarProps> = ({
  nodes,
  edges,
  onCreateNode,
  onDeleteNode,
  onSelectNode,
  onChangeNodeType,
  selectedNodeId,
}) => {
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedNode, setExpandedNode] = useState<string | null>(null)
  const [showCreateMenu, setShowCreateMenu] = useState(false)
  const { focusedNodeId, currentMode: _currentMode, enterFocusFull, enterFocusHalf } =
    useAdvancedFocusModeStore()

  // Filter nodes based on search
  const filteredNodes = useMemo(() => {
    return nodes.filter((node) =>
      (node.data?.label || node.id)
        .toLowerCase()
        .includes(searchQuery.toLowerCase())
    )
  }, [nodes, searchQuery])

  // Get connections for a node
  const getNodeConnections = (nodeId: string) => {
    const incoming = edges.filter((e) => e.target === nodeId)
    const outgoing = edges.filter((e) => e.source === nodeId)
    return { incoming, outgoing }
  }

  // Handle node focus - full screen
  const handleFocusNode = (nodeId: string) => {
    const canvasState = {
      zoom: 1,
      panX: 0,
      panY: 0,
    }
    enterFocusFull(nodeId, canvasState)
  }

  // Handle node focus - half screen
  const handleFocusNodeHalf = (nodeId: string) => {
    const canvasState = {
      zoom: 1,
      panX: 0,
      panY: 0,
    }
    enterFocusHalf(nodeId, 'left', canvasState)
  }

  return (
    <aside className="fixed right-0 top-0 h-screen w-80 bg-white dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700 overflow-y-auto z-40 flex flex-col">
      {/* Header */}
      <div className="sticky top-0 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Nodes
          </h2>
          <span className="bg-purple-600 text-white px-2 py-1 rounded text-xs font-medium">
            {nodes.length}
          </span>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search nodes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-3 py-2 border border-gray-200 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 transition-colors"
          />
        </div>

        {/* Create Node Button */}
        <div className="relative">
          <button
            onClick={() => setShowCreateMenu(!showCreateMenu)}
            className="w-full flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-lg font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Node
          </button>

          {/* Create Menu Dropdown */}
          {showCreateMenu && (
            <div className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg shadow-lg overflow-hidden z-50">
              {NODE_TYPES.map((type) => (
                <button
                  key={type.id}
                  onClick={() => {
                    onCreateNode(type.id)
                    setShowCreateMenu(false)
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors flex items-center gap-2 text-gray-900 dark:text-gray-100"
                >
                  <span className="text-lg">{type.icon}</span>
                  {type.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Nodes List */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
        {filteredNodes.length === 0 ? (
          <div className="text-center py-8 text-gray-500 dark:text-gray-400">
            <p className="text-sm">
              {searchQuery ? 'No nodes found' : 'No nodes yet'}
            </p>
          </div>
        ) : (
          filteredNodes.map((node) => {
            const { incoming, outgoing } = getNodeConnections(node.id)
            const isSelected = selectedNodeId === node.id
            const isFocused = focusedNodeId === node.id
            const nodeType = NODE_TYPES.find((t) => t.id === node.type)

            return (
              <div
                key={node.id}
                className={`rounded-lg border-2 transition-all ${isSelected
                    ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20'
                    : isFocused
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                      : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/50'
                  }`}
              >
                {/* Node Header */}
                <button
                  onClick={() => {
                    onSelectNode(node.id)
                    setExpandedNode(
                      expandedNode === node.id ? null : node.id
                    )
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-gray-100 dark:hover:bg-gray-600/50 rounded-t-md transition-colors"
                >
                  <div className="flex items-center gap-2 flex-1">
                    {nodeType && (
                      <span
                        className={`${nodeType.color} text-white w-6 h-6 rounded flex items-center justify-center text-xs font-bold`}
                      >
                        {nodeType.icon}
                      </span>
                    )}
                    <div className="text-left">
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                        {node.data?.label || `Node ${node.id}`}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {nodeType?.label || node.type}
                      </p>
                    </div>
                  </div>

                  <ChevronDown
                    className={`w-4 h-4 text-gray-400 transition-transform ${expandedNode === node.id ? 'rotate-180' : ''
                      }`}
                  />
                </button>

                {/* Node Details (Expandable) */}
                {expandedNode === node.id && (
                  <div className="border-t border-gray-200 dark:border-gray-600 px-3 py-2 space-y-3 bg-gray-50 dark:bg-gray-700/30 rounded-b-md">
                    {/* Connections Info */}
                    {(incoming.length > 0 || outgoing.length > 0) && (
                      <div className="text-xs space-y-1">
                        <p className="font-medium text-gray-600 dark:text-gray-300">
                          Connections
                        </p>
                        {outgoing.length > 0 && (
                          <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                            <Link2 className="w-3 h-3" />
                            <span>
                              {outgoing.length} outgoing
                            </span>
                          </div>
                        )}
                        {incoming.length > 0 && (
                          <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                            <Link2Off className="w-3 h-3" />
                            <span>
                              {incoming.length} incoming
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="space-y-2 pt-2">
                      {/* Focus Buttons */}
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleFocusNode(node.id)}
                          className="flex-1 px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs rounded flex items-center justify-center gap-1 transition-colors"
                          title="Full-screen focus"
                        >
                          <Focus className="w-3 h-3" />
                          Full
                        </button>
                        <button
                          onClick={() => handleFocusNodeHalf(node.id)}
                          className="flex-1 px-2 py-1 bg-cyan-600 hover:bg-cyan-700 text-white text-xs rounded flex items-center justify-center gap-1 transition-colors"
                          title="Half-screen split"
                        >
                          <div className="w-3 h-3 border-l border-white"></div>
                          Half
                        </button>
                      </div>

                      {/* Type Selector */}
                      {onChangeNodeType && (
                        <select
                          value={node.type || 'chat'}
                          onChange={(e) =>
                            onChangeNodeType(node.id, e.target.value)
                          }
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-gray-600 border border-gray-300 dark:border-gray-500 rounded text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-purple-500"
                        >
                          {NODE_TYPES.map((type) => (
                            <option key={type.id} value={type.id}>
                              {type.label}
                            </option>
                          ))}
                        </select>
                      )}

                      {/* Delete Button */}
                      <button
                        onClick={() => onDeleteNode(node.id)}
                        className="w-full px-2 py-1 bg-red-600 hover:bg-red-700 text-white text-xs rounded flex items-center justify-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Footer Info */}
      <div className="border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/50 p-3 text-xs text-gray-500 dark:text-gray-400">
        <p>
          📌 <strong>Double-click</strong> a node to focus
        </p>
        <p>
          💡 <strong>Right-click</strong> for quick actions
        </p>
        <p>
          ⌘K <strong>ESC</strong> to exit focus mode
        </p>
      </div>
    </aside>
  )
}

export default NodeManagementSidebar
