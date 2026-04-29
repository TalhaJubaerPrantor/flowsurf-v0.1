/**
 * NodeHeaderWithFocusIcons - Header component for nodes with inline focus controls
 * 
 * Displays node header with two focus mode icons:
 * 1. Split View Icon - Node takes 50% canvas, others visible as cards
 * 2. Full Focus Icon - Node takes entire viewport
 */

'use client'

import React from 'react'
import { Maximize2, Columns } from 'lucide-react'
import { useAdvancedFocusModeStore } from '@/lib/stores/advanced-focus-mode-store'
import { focusModeDebug } from '@/lib/debug/focus-mode-debug'

interface NodeHeaderWithFocusIconsProps {
  nodeId: string
  nodeLabel: string
  nodeType?: string
  color?: string
  onFocusFull?: () => void
  onFocusSplit?: () => void
  isDraggable?: boolean
}

export const NodeHeaderWithFocusIcons: React.FC<NodeHeaderWithFocusIconsProps> = ({
  nodeId,
  nodeType = 'default',
  color = 'bg-gray-500',
  onFocusFull,
  onFocusSplit,
  isDraggable = true,
}) => {
  const { enterFocusFull, enterFocusHalf } = useAdvancedFocusModeStore()

  const handleFullFocus = (e: React.MouseEvent) => {
    e.stopPropagation()
    console.log('🔵 [NodeHeader] Full Focus Clicked for node:', nodeId)
    focusModeDebug.logButtonClick('full', nodeId)
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    console.log('🔵 [NodeHeader] Calling enterFocusFull with:', { nodeId, canvasState })
    onFocusFull?.()
    enterFocusFull(nodeId, canvasState)
    console.log('🔵 [NodeHeader] enterFocusFull completed')
  }

  const handleSplitFocus = (e: React.MouseEvent) => {
    e.stopPropagation()
    console.log('🟠 [NodeHeader] Split Focus Clicked for node:', nodeId)
    focusModeDebug.logButtonClick('split', nodeId)
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    console.log('🟠 [NodeHeader] Calling enterFocusHalf with:', { nodeId, side: 'left', canvasState })
    onFocusSplit?.()
    enterFocusHalf(nodeId, 'left', canvasState)
    console.log('🟠 [NodeHeader] enterFocusHalf completed')
  }

  return (
    <div
      className={`${color} text-white px-3 py-2 rounded-t-lg flex items-center justify-between border border-transparent bg-gradient-to-r from-gray-700/40 to-gray-700/30`}
      style={{ cursor: isDraggable ? 'grab' : 'default' }}
    >
      {/* Left: Label - Only show type, not node label */}
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <span className="text-xs font-semibold opacity-90 uppercase tracking-wider">
          {nodeType}
        </span>
      </div>

      {/* Right: Focus Icons - Always visible, not on hover */}
      <div className="flex items-center gap-1 ml-2 opacity-100 transition-opacity">
        {/* Split View Icon */}
        <button
          onClick={handleSplitFocus}
          className="p-1.5 hover:bg-white/20 rounded transition-colors"
          title="Split view - Node takes 50% canvas"
          aria-label="Split view focus"
        >
          <Columns className="w-4 h-4" />
        </button>

        {/* Full Focus Icon */}
        <button
          onClick={handleFullFocus}
          className="p-1.5 hover:bg-white/20 rounded transition-colors"
          title="Full focus - Node takes entire viewport"
          aria-label="Full screen focus"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}

export default NodeHeaderWithFocusIcons
