'use client'

import React, { useState } from 'react'
import { ChevronDown, ChevronUp, FileText, MessageSquare, Upload, StickyNote, Zap, Info } from 'lucide-react'
import type { RankedNodeContext } from '@/lib/utils/context-aggregator'

interface ContextPreviewProps {
  contexts: RankedNodeContext[]
  totalLength: number
  maxLength?: number
  onToggleContext?: (nodeId: string, enabled: boolean) => void
  enabledContexts?: Set<string>
  isLoading?: boolean
  summary?: string
}

const getNodeIcon = (nodeType: string) => {
  switch (nodeType) {
    case 'file':
      return <FileText className="w-4 h-4" />
    case 'chat':
      return <MessageSquare className="w-4 h-4" />
    case 'upload':
      return <Upload className="w-4 h-4" />
    case 'note':
    case 'notes':
      return <StickyNote className="w-4 h-4" />
    case 'prompt':
      return <Zap className="w-4 h-4" />
    default:
      return <Info className="w-4 h-4" />
  }
}

const getNodeTypeColor = (nodeType: string) => {
  switch (nodeType) {
    case 'file':
      return 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30'
    case 'chat':
      return 'text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/30'
    case 'upload':
      return 'text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/30'
    case 'note':
    case 'notes':
      return 'text-yellow-600 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/30'
    case 'prompt':
      return 'text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/30'
    default:
      return 'text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-700/50'
  }
}

const formatBytes = (chars: number): string => {
  if (chars < 1000) return `${chars} chars`
  return `${(chars / 1000).toFixed(1)}k chars`
}

const getUsageColor = (percentage: number): string => {
  if (percentage < 50) return 'bg-green-500'
  if (percentage < 80) return 'bg-yellow-500'
  return 'bg-red-500'
}

export default function ContextPreview({
  contexts,
  totalLength,
  maxLength = 10000,
  onToggleContext,
  enabledContexts,
  isLoading = false,
  summary
}: ContextPreviewProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set())

  const usagePercentage = (totalLength / maxLength) * 100
  const enabledCount = enabledContexts 
    ? contexts.filter(ctx => enabledContexts.has(ctx.nodeId)).length 
    : contexts.length

  const toggleNodeExpand = (nodeId: string) => {
    const newExpanded = new Set(expandedNodes)
    if (newExpanded.has(nodeId)) {
      newExpanded.delete(nodeId)
    } else {
      newExpanded.add(nodeId)
    }
    setExpandedNodes(newExpanded)
  }

  if (contexts.length === 0) {
    return (
      <div className="text-sm text-gray-500 dark:text-gray-400 italic py-2">
        No connected contexts found. Connect nodes to use their content.
      </div>
    )
  }

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 shadow-sm">
      {/* Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between p-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-sm font-medium text-gray-700 dark:text-gray-300">
            <Info className="w-4 h-4" />
            <span>Context Preview</span>
          </div>
          <span className="text-xs text-gray-500 dark:text-gray-400">
            ({enabledCount} {enabledCount === 1 ? 'source' : 'sources'})
          </span>
          {isLoading && (
            <span className="text-xs text-blue-500 dark:text-blue-400 animate-pulse">Updating...</span>
          )}
        </div>
        {isExpanded ? (
          <ChevronUp className="w-4 h-4 text-gray-400 dark:text-gray-500" />
        ) : (
          <ChevronDown className="w-4 h-4 text-gray-400 dark:text-gray-500" />
        )}
      </button>

      {/* Summary and Token Usage Bar */}
      <div className="px-3 pb-2">
        {summary && (
          <div className="text-xs text-gray-600 dark:text-gray-300 mb-2 p-2 bg-blue-50 dark:bg-blue-900/30 rounded border border-blue-200 dark:border-blue-800">
            {summary}
          </div>
        )}
        <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300 mb-1">
          <span>Token Budget</span>
          <span className={usagePercentage > 80 ? 'text-red-600 dark:text-red-400 font-medium' : ''}>
            {formatBytes(totalLength)} / {formatBytes(maxLength)}
          </span>
        </div>
        <div className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
          <div
            className={`h-full ${getUsageColor(usagePercentage)} transition-all duration-300`}
            style={{ width: `${Math.min(usagePercentage, 100)}%` }}
          />
        </div>
      </div>

      {/* Expanded Context List */}
      {isExpanded && (
        <div className="border-t border-gray-200 dark:border-gray-700">
          <div className="p-3 space-y-2 max-h-96 overflow-y-auto">
            {contexts.map((context) => {
              const isEnabled = !enabledContexts || enabledContexts.has(context.nodeId)
              const isNodeExpanded = expandedNodes.has(context.nodeId)
              const score = context.score.score
              const contentPreview = context.content.slice(0, 150) + (context.content.length > 150 ? '...' : '')

              return (
                <div
                  key={context.nodeId}
                  className={`border rounded-lg p-3 transition-all ${
                    isEnabled 
                      ? 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700/50' 
                      : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 opacity-60'
                  }`}
                >
                  {/* Context Header */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 flex-1">
                      <div className={`p-1.5 rounded ${getNodeTypeColor(context.nodeType)}`}>
                        {getNodeIcon(context.nodeType)}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-700 dark:text-gray-300 capitalize">
                            {context.nodeType}
                          </span>
                          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                            Priority: {Math.round(score * 100)}%
                          </span>
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          {formatBytes(context.content.length)}
                        </div>
                      </div>
                    </div>

                    {/* Toggle Switch */}
                    {onToggleContext && (
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isEnabled}
                          onChange={(e) => onToggleContext(context.nodeId, e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-gray-200 dark:bg-gray-600 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 dark:peer-focus:ring-blue-600 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 dark:after:border-gray-500 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600 dark:peer-checked:bg-blue-500"></div>
                      </label>
                    )}
                  </div>

                  {/* Priority Breakdown */}
                  {isNodeExpanded && (
                    <div className="mb-2 text-xs text-gray-600 dark:text-gray-300 space-y-1 bg-gray-50 dark:bg-gray-800/50 p-2 rounded">
                      <div className="font-medium text-gray-700 dark:text-gray-200 mb-1">Priority Breakdown:</div>
                      <div className="flex justify-between">
                        <span>Type Priority:</span>
                        <span className="font-medium">{Math.round(context.score.breakdown.typePriority * 100)}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Recency:</span>
                        <span className="font-medium">{Math.round(context.score.breakdown.recency * 100)}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Distance:</span>
                        <span className="font-medium">{Math.round(context.score.breakdown.distance * 100)}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Content Quality:</span>
                        <span className="font-medium">{Math.round(context.score.breakdown.contentQuality * 100)}%</span>
                      </div>
                    </div>
                  )}

                  {/* Content Preview */}
                  <div className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                    <div className={`${isNodeExpanded ? '' : 'line-clamp-2'}`}>
                      {isNodeExpanded ? context.content : contentPreview}
                    </div>
                    {context.content.length > 150 && (
                      <button
                        onClick={() => toggleNodeExpand(context.nodeId)}
                        className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium mt-1 inline-flex items-center gap-1"
                      >
                        {isNodeExpanded ? (
                          <>
                            <ChevronUp className="w-3 h-3" />
                            Show less
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3 h-3" />
                            Show more
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Footer Summary */}
          <div className="border-t border-gray-200 dark:border-gray-700 p-3 bg-gray-50 dark:bg-gray-800/50">
            <div className="text-xs text-gray-600 dark:text-gray-300">
              {usagePercentage > 100 && (
                <div className="text-red-600 dark:text-red-400 font-medium mb-1">
                  ⚠️ Context exceeds budget - lower priority items will be truncated
                </div>
              )}
              {usagePercentage > 80 && usagePercentage <= 100 && (
                <div className="text-yellow-600 dark:text-yellow-400 font-medium mb-1">
                  ⚡ Approaching token limit - consider disabling some contexts
                </div>
              )}
              <div className="flex items-center justify-between">
                <span>
                  {enabledCount} {enabledCount === 1 ? 'source' : 'sources'} selected
                </span>
                <span className="font-medium">
                  {Math.round(usagePercentage)}% of budget used
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
