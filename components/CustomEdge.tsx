/**
 * CustomEdge - Custom edge component with delete button on hover
 * 
 * Features:
 * - Displays a delete icon when hovering over an edge
 * - Allows users to delete edges by clicking the icon
 * - Uses React Flow's edge components as base
 */

'use client'

import { useCallback, useState } from 'react'
import {
  getSmoothStepPath,
  EdgeProps,
  useReactFlow,
  EdgeLabelRenderer,
} from 'reactflow'

export function CustomEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  selected,
}: EdgeProps) {
  const { setEdges } = useReactFlow()
  const [isHovered, setIsHovered] = useState(false)

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  })

  const onEdgeDelete = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    setEdges((edges) => edges.filter((edge) => edge.id !== id))
    
    // Trigger save and record event
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('flowsurf:request-save'))
      window.dispatchEvent(new CustomEvent('reactflow-edge-change'))
    }
  }, [id, setEdges])

  return (
    <>
      <g 
        className="react-flow__edge-group"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Invisible wider path for easier hover detection */}
        <path
          d={edgePath}
          fill="none"
          strokeOpacity={0}
          strokeWidth={30}
          className="react-flow__edge-interaction"
          style={{ cursor: 'pointer' }}
        />
        
        {/* Visible edge path */}
        <path
          id={id}
          style={{
            ...style,
            strokeWidth: isHovered ? 4 : (style?.strokeWidth || 3),
          }}
          className="react-flow__edge-path"
          d={edgePath}
          markerEnd={markerEnd}
        />
      </g>
      
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
          }}
          className="nodrag nopan edge-delete-button-wrapper"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          <button
            className={`edge-delete-button transition-all duration-200 bg-red-500 hover:bg-red-600 hover:scale-110 text-white rounded-full w-7 h-7 flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-800 ${
              selected || isHovered ? 'opacity-100' : 'opacity-0'
            }`}
            onClick={onEdgeDelete}
            title="Delete edge"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  )
}

export default CustomEdge

