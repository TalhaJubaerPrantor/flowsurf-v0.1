/**
 * NodeCardSelector - Card-based node selection interface
 * 
 * Displays nodes as cards similar to component selection UI
 * Includes create new node options and connection management
 */

'use client'

import React, { useState, useMemo } from 'react'
import { Node, Edge } from 'reactflow'
import {
  Search,
  Plus,
  MessageSquare,
  FileText,
  File,
} from 'lucide-react'

interface NodeCardSelectorProps {
  nodes: Node[]
  edges: Edge[]
  focusedNodeId: string
  selectedNodeId: string | null
  onSelectNode: (nodeId: string) => void
  onCreateNode: (type: string) => void
}

export const NodeCardSelector: React.FC<NodeCardSelectorProps> = ({
  nodes,
  edges,
  focusedNodeId,
  selectedNodeId,
  onSelectNode,
  onCreateNode,
}) => {
  const [searchQuery, setSearchQuery] = useState('')

  // Filter nodes (exclude focused node)
  const otherNodes = useMemo(
    () =>
      nodes
        .filter((n) => n.id !== focusedNodeId)
        .filter((n) =>
          (n.data?.label || n.id)
            .toLowerCase()
            .includes(searchQuery.toLowerCase())
        ),
    [nodes, focusedNodeId, searchQuery]
  )

  // Get connection status between two nodes
  const getConnectionStatus = (fromNodeId: string, toNodeId: string) => {
    const hasConnection = edges.some(
      (e) =>
        (e.source === fromNodeId && e.target === toNodeId) ||
        (e.source === toNodeId && e.target === fromNodeId)
    )
    return hasConnection
  }

  const nodeTypeConfig: Record<string, { icon: any; label: string; color: string; bgColor: string }> = {
    chat: {
      icon: MessageSquare,
      label: 'Chat',
      color: 'bg-blue-100 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300',
      bgColor: 'bg-blue-50 dark:bg-blue-900/10',
    },
    note: {
      icon: FileText,
      label: 'Note',
      color: 'bg-yellow-100 dark:bg-yellow-900/30 border-yellow-300 dark:border-yellow-700 text-yellow-700 dark:text-yellow-300',
      bgColor: 'bg-yellow-50 dark:bg-yellow-900/10',
    },
    file: {
      icon: FileText,
      label: 'File',
      color: 'bg-purple-100 dark:bg-purple-900/30 border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-300',
      bgColor: 'bg-purple-50 dark:bg-purple-900/10',
    },
  }

  const createOptions = [
    { type: 'chat', icon: MessageSquare, label: 'Chat' },
    { type: 'note', icon: FileText, label: 'Note' },
    { type: 'file', icon: File, label: 'File' },
  ]

  return (
    <div className="h-full overflow-hidden bg-gray-50 dark:bg-gray-900 flex flex-col">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-4 py-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1">
          Select Component to Split
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Choose an existing component or create a new one
        </p>
      </div>

      {/* Content - Unified View */}
      <div className="flex-1 overflow-auto">
        {/* Create New Component Section */}
        <div className="px-4 pt-4 pb-2 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
            <Plus className="w-4 h-4" />
            Create New Component
          </h3>
          <div className="grid grid-cols-3 gap-4">
            {createOptions.map(({ type, icon: Icon, label }) => (
              <button
                key={type}
                onClick={() => onCreateNode(type)}
                className={`py-4 px-3 rounded-lg font-medium text-white transition-all hover:shadow-lg text-center text-sm transform hover:scale-105 ${
                  type === 'chat' ? 'bg-blue-600 hover:bg-blue-700 dark:bg-blue-700 dark:hover:bg-blue-600' :
                  type === 'note' ? 'bg-yellow-500 hover:bg-yellow-600 dark:bg-yellow-600 dark:hover:bg-yellow-500' :
                  'bg-purple-600 hover:bg-purple-700 dark:bg-purple-700 dark:hover:bg-purple-600'
                }`}
                title={`Create a new ${label} component`}
              >
                <Icon className="w-6 h-6 mx-auto mb-2" />
                <div className="text-sm font-medium">{label}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Existing Components Section */}
        <div className="p-4">
          <div className="mb-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                📋 Existing Components ({otherNodes.length})
              </h3>
            </div>

            {/* Search Bar */}
            {otherNodes.length > 0 && (
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search nodes..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 text-sm"
                />
              </div>
            )}
          </div>

          {/* Node Cards Grid */}
          <div className="space-y-2">
            {otherNodes.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-gray-500 dark:text-gray-400 text-sm">
                  {searchQuery ? 'No components found' : 'No other components in canvas'}
                </p>
              </div>
            ) : (
              otherNodes.map((node) => {
                const isConnected = getConnectionStatus(focusedNodeId, node.id)
                const isSelected = selectedNodeId === node.id
                const typeConfig = nodeTypeConfig[node.type as string] || nodeTypeConfig['chat']
                const Icon = typeConfig.icon

                return (
                  <div
                    key={node.id}
                    onClick={() => onSelectNode(node.id)}
                    className={`p-3 rounded-lg border-2 cursor-pointer transition-all ${
                      isSelected
                        ? 'border-cyan-500 ring-2 ring-cyan-300 dark:ring-cyan-600 bg-white dark:bg-gray-750'
                        : `border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 ${typeConfig.bgColor}`
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-start gap-2 mb-2">
                      <div className={`p-2 rounded-lg ${typeConfig.color}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-semibold text-gray-900 dark:text-gray-100 text-sm truncate">
                          {node.data?.label || `Component ${node.id}`}
                        </h4>
                        <p className="text-xs text-gray-600 dark:text-gray-400">
                          {typeConfig.label}
                        </p>
                      </div>
                    </div>

                    {/* Connection Status Badge */}
                    <div className="mb-2">
                      {isConnected ? (
                        <div className="inline-flex items-center gap-1 px-2 py-1 bg-green-100 dark:bg-green-900/30 rounded text-xs font-medium text-green-700 dark:text-green-300">
                          <div className="w-2 h-2 bg-green-600 dark:bg-green-400 rounded-full"></div>
                          Connected
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1 px-2 py-1 bg-gray-200 dark:bg-gray-700 rounded text-xs font-medium text-gray-700 dark:text-gray-300">
                          <div className="w-2 h-2 bg-gray-500 dark:bg-gray-400 rounded-full"></div>
                          Not Connected
                        </div>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default NodeCardSelector
