'use client'

import React, { useCallback, useMemo, useState, useEffect } from 'react'
import Link from 'next/link'
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  Panel,
  Node,
  Edge,
  NodeTypes,
  useReactFlow,
} from 'reactflow'
import 'reactflow/dist/style.css'
import { Lock, Eye, Copy as CopyIcon, Loader2 } from 'lucide-react'
import type { CanvasExport } from '@/lib/types/canvas-sharing'
import { ChatNode, FileNode, PromptNode, InputNode, DefaultNode, OutputNode, NoteNode, ScreenshotNode } from './CustomNodes'
import { cloneSharedCanvas } from '@/lib/actions/canvas-sharing'
import { useRouter } from 'next/navigation'

interface SharedCanvasViewerProps {
  canvasData: CanvasExport
  permissions: 'view' | 'clone'
  sharedBy?: string
  shareToken: string
}

// Inner component that has access to ReactFlow context
function CanvasFlow({
  canvasData,
  sharedBy
}: {
  canvasData: CanvasExport
  sharedBy?: string
}) {
  const { fitView } = useReactFlow()

  // Fit view after nodes are loaded
  useEffect(() => {
    // Small delay to ensure nodes are rendered
    const timer = setTimeout(() => {
      fitView({ padding: 0.2, duration: 800 })
    }, 100)

    return () => clearTimeout(timer)
  }, [fitView])

  return (
    <>
      <Background />
      <Controls showInteractive={false}>
        {/* Custom image upload control - disabled in shared view */}
        <button
          className="react-flow__controls-button"
          title="Image upload (disabled in shared view)"
          disabled={true}
          style={{ opacity: 0.5, cursor: 'not-allowed' }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        </button>
      </Controls>
      <MiniMap
        nodeColor={(node) => {
          if (node.type === 'chatNode') return '#3b82f6'
          if (node.type === 'fileNode') return '#8b5cf6'
          if (node.type === 'promptNode') return '#10b981'
          return '#6b7280'
        }}
      />

      {/* Metadata Panel */}
      <Panel position="bottom-right" className="bg-white/90 backdrop-blur-sm rounded-lg shadow-lg p-3 m-4 text-xs text-gray-600">
        <div className="space-y-1">
          <div>Exported: {new Date(canvasData.metadata.exportedAt).toLocaleDateString()}</div>
          {sharedBy && <div>Shared by: {sharedBy}</div>}
        </div>
      </Panel>
    </>
  )
}

export default function SharedCanvasViewer({
  canvasData,
  permissions,
  sharedBy,
  shareToken
}: SharedCanvasViewerProps) {
  const [isCloning, setIsCloning] = useState(false)
  const [cloneError, setCloneError] = useState<string | null>(null)
  const router = useRouter()

  // Parse nodes and edges from canvas data
  const nodes: Node[] = useMemo(() => {
    return canvasData.nodes.map(node => ({
      ...node,
      draggable: false, // Read-only
      selectable: permissions === 'clone',
      connectable: false,
    }))
  }, [canvasData.nodes, permissions])

  const edges: Edge[] = useMemo(() => {
    return canvasData.edges.map(edge => ({
      ...edge,
      selectable: false,
      deletable: false,
    }))
  }, [canvasData.edges])

  // Define node types
  const nodeTypes: NodeTypes = useMemo(() => ({
    input: InputNode,
    default: DefaultNode,
    output: OutputNode,
    chat: ChatNode,
    file: FileNode,
    prompt: PromptNode,
    note: NoteNode,
    screenshot: ScreenshotNode,
  }), [])

  // Handle clone to workspace
  const handleCloneToWorkspace = useCallback(async () => {
    try {
      setIsCloning(true)
      setCloneError(null)

      console.log('🔄 Cloning canvas to workspace...')

      // Call server action to clone the canvas
      const result = await cloneSharedCanvas(canvasData, shareToken)

      if (result.success && result.canvasId) {
        console.log(`✅ Canvas cloned successfully: ${result.canvasId}`)

        // Redirect to the new canvas
        router.push(`/canvas/${result.canvasId}`)
      } else {
        setCloneError(result.error || 'Failed to clone canvas')
        setIsCloning(false)
      }
    } catch (error) {
      console.error('Failed to clone canvas:', error)
      setCloneError(error instanceof Error ? error.message : 'Unknown error')
      setIsCloning(false)
    }
  }, [canvasData, shareToken, router])


  return (
    <div className="h-screen w-screen flex flex-col">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-600 to-purple-600 text-white px-6 py-4 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
            {permissions === 'view' ? (
              <Eye className="w-5 h-5" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-bold">
              {canvasData.metadata.canvasName || 'Shared Canvas'}
            </h1>
            <p className="text-sm text-white/80">
              {permissions === 'view' ? 'View Only' : 'Can Clone'} •
              {canvasData.nodes.length} nodes •
              {canvasData.edges.length} connections
            </p>
            <p className="text-xs text-white/70 mt-1">
              {permissions === 'view'
                ? 'You can view and navigate this canvas but cannot make changes.'
                : 'You can view this canvas and clone it to your workspace.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {permissions === 'clone' && (
            <button
              key={isCloning ? 'cloning' : 'clone'}
              onClick={handleCloneToWorkspace}
              disabled={isCloning}
              className="px-4 py-2 bg-white text-blue-600 rounded-lg hover:bg-blue-50 transition-colors flex items-center gap-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isCloning ? (
                <React.Fragment>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Cloning...
                </React.Fragment>
              ) : (
                <React.Fragment>
                  <CopyIcon className="w-4 h-4" />
                  Clone to Workspace
                </React.Fragment>
              )}
            </button>
          )}
          <Link
            href="/"
            className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors text-sm font-medium"
          >
            Go to FlowSurf
          </Link>
        </div>
      </div>

      {/* Canvas Description (if available) */}
      {canvasData.metadata.description && (
        <div className="bg-blue-50 border-b border-blue-100 px-6 py-3">
          <p className="text-sm text-blue-900">
            {canvasData.metadata.description}
          </p>
        </div>
      )}

      {/* Clone Error Message */}
      {cloneError && (
        <div className="bg-red-50 border-b border-red-200 px-6 py-3">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-sm text-red-900 font-medium">
              Failed to clone canvas: {cloneError}
            </p>
            <button
              onClick={() => setCloneError(null)}
              className="ml-auto text-red-600 hover:text-red-800"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* React Flow Canvas */}
      <div className="flex-1 bg-gray-50">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          defaultViewport={canvasData.viewport}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={permissions === 'clone'}
          zoomOnDoubleClick={false}
          panOnDrag={true}
          panOnScroll={true}
          zoomOnScroll={true}
          preventScrolling={true}
          minZoom={0.1}
          maxZoom={2}
        >
          <CanvasFlow
            canvasData={canvasData}
            sharedBy={sharedBy}
          />
        </ReactFlow>
      </div>
    </div>
  )
}
