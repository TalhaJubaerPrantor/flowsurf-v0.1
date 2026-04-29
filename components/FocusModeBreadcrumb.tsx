/**
 * FocusModeBreadcrumb - Navigation breadcrumb for Focus Mode
 * 
 * Displays the current focus path and allows:
 * - Breadcrumb navigation
 * - Quick exit button
 * - Mode indicator (full/half)
 * - History navigation
 */

'use client'

import React from 'react'
import { Node } from 'reactflow'
import {
  ChevronLeft,
  X,
  Maximize2,
  Columns,
  Home,
} from 'lucide-react'
import { useAdvancedFocusModeStore } from '@/lib/stores/advanced-focus-mode-store'

interface FocusModeBreadcrumbProps {
  nodes: Node[]
  onExit: () => void
  onGoBack?: () => void
}

export const FocusModeBreadcrumb: React.FC<FocusModeBreadcrumbProps> = ({
  nodes,
  onExit,
  onGoBack,
}) => {
  const { currentMode, focusedNodeId, halfScreenSide, canGoBack } =
    useAdvancedFocusModeStore()

  const focusedNode = nodes.find((n) => n.id === focusedNodeId)
  const nodeLabel = focusedNode?.data?.label || focusedNodeId || 'Node'

  const isFocusFullscreen = currentMode === 'focus_full'
  const isFocusHalf = currentMode === 'focus_half'

  return (
    <div className="absolute top-0 left-0 right-0 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 p-4 flex items-center justify-between z-50 backdrop-blur-sm bg-white/90 dark:bg-gray-800/90">
      {/* Left: Back and breadcrumb */}
      <div className="flex items-center gap-3">
        {/* Back Button */}
        {canGoBack() && (
          <button
            onClick={onGoBack}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
            title="Go back"
          >
            <ChevronLeft className="w-5 h-5 text-gray-600 dark:text-gray-400" />
          </button>
        )}

        {/* Home Button */}
        <button
          onClick={onExit}
          className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          title="Return to canvas"
        >
          <Home className="w-5 h-5 text-gray-600 dark:text-gray-400" />
        </button>

        {/* Breadcrumb Path */}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-gray-500 dark:text-gray-400">Canvas</span>
          <span className="text-gray-300 dark:text-gray-600">/</span>

          {/* Mode Indicator */}
          {isFocusFullscreen && (
            <>
              <Maximize2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="font-medium text-gray-900 dark:text-gray-100">
                {nodeLabel}
              </span>
            </>
          )}

          {isFocusHalf && (
            <>
              <Columns className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span className="font-medium text-gray-900 dark:text-gray-100">
                {nodeLabel}
              </span>
              <span className="text-gray-400 dark:text-gray-500">
                ({halfScreenSide})
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right: Mode info and exit button */}
      <div className="flex items-center gap-3">
        {/* Mode Badge */}
        {isFocusFullscreen && (
          <div className="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-full text-xs font-medium flex items-center gap-1">
            <Maximize2 className="w-3 h-3" />
            Full Focus
          </div>
        )}

        {isFocusHalf && (
          <div className="px-3 py-1 bg-cyan-100 dark:bg-cyan-900/30 text-cyan-700 dark:text-cyan-300 rounded-full text-xs font-medium flex items-center gap-1">
            <Columns className="w-3 h-3" />
            Split View
          </div>
        )}

        {/* Exit Button */}
        <button
          onClick={onExit}
          className="p-2 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg transition-colors text-gray-600 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400"
          title="Exit focus mode (ESC)"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Keyboard hint */}
      <div className="absolute bottom-1 left-1/2 transform -translate-x-1/2 text-xs text-gray-400 dark:text-gray-500">
        Press ESC to exit • Use sidebar to manage nodes
      </div>
    </div>
  )
}

export default FocusModeBreadcrumb
