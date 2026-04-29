/**
 * Individual Canvas Editor Page
 * 
 * Key Responsibilities:
 * - Displays a specific canvas in React Flow editor
 * - Handles canvas loading, editing, and saving
 * - Provides navigation back to canvas dashboard
 * - Manages canvas state and auto-save functionality
 * 
 * Dependencies: CanvasEditor component, canvas actions
 * Used by: Canvas dashboard when user clicks on a canvas
 */

'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import CanvasEditor from '@/components/CanvasEditor'
import CanvasSidebar, { SIDEBAR_WIDTH_COLLAPSED } from '@/components/CanvasSidebar'
import { getCanvas, updateCanvas } from '@/lib/actions/canvas'
import { signOut } from '@/lib/actions/auth'
import { useCanvasWorkspaceStore } from '@/lib/stores/canvas-workspace-store'
import { useFlowsStore } from '@/lib/stores/flows-store'
import { useAdvancedFocusModeStore } from '@/lib/stores/advanced-focus-mode-store'
import type { Canvas } from '@/lib/types/database'
import FlowsSidebarContent from '@/components/FlowsSidebarContent'
import LoadingScreen from '@/components/LoadingScreen'

export default function CanvasEditPage() {
  const router = useRouter()
  const params = useParams()
  const canvasId = params.id as string
  const resetWorkspace = useCanvasWorkspaceStore((state) => state.reset)
  const upsertFlow = useFlowsStore((state) => state.upsertFlow)
  const flows = useFlowsStore((state) => state.flows)
  const currentMode = useAdvancedFocusModeStore((state) => state.currentMode)
  
  // Check if in focus mode
  const isInFocusMode = currentMode === 'focus_full' || currentMode === 'focus_half'

  const [canvas, setCanvas] = useState<Canvas | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)

  // Force sidebar closed when in focus mode
  useEffect(() => {
    if (isInFocusMode) {
      setIsSidebarCollapsed(true)
    }
  }, [isInFocusMode])

  useEffect(() => {
    resetWorkspace()
    return () => {
      resetWorkspace()
    }
  }, [resetWorkspace])

  // Sync canvas title from store (when updated via sidebar)
  useEffect(() => {
    if (!canvas || !flows.length) return

    const currentFlow = flows.find(f => f.id === canvasId)
    if (currentFlow && currentFlow.title !== canvas.title) {
      setCanvas(prev => prev ? { ...prev, title: currentFlow.title } : null)
    }
  }, [flows, canvasId, canvas?.title])

  // Load canvas data on mount
  useEffect(() => {
    const loadCanvas = async () => {
      try {
        setIsLoading(true)
        const canvasData = await getCanvas(canvasId)
        setCanvas(canvasData)
      } catch (err) {
        console.error('Failed to load canvas:', err)
        setError('Failed to load canvas')
      } finally {
        setIsLoading(false)
      }
    }

    if (canvasId) {
      loadCanvas()
    }
  }, [canvasId])

  // Handle canvas save
  const handleSave = async (content: string, title?: string) => {
    if (!canvas) return

    try {
      const updatedTitle = title || canvas.title
      await updateCanvas(canvasId, updatedTitle, content)

      // Update local canvas state with new title
      if (title && title !== canvas.title) {
        setCanvas({ ...canvas, title })
      }
      // Always update local canvas state to trigger prop change
      // This ensures the CanvasEditor receives the new title via props
      setCanvas(prev => prev ? {
        ...prev,
        title: updatedTitle,
        content: JSON.parse(content)
      } : null)

      // Update FlowsStore to sync sidebar and other components
      upsertFlow({
        id: canvasId,
        title: updatedTitle,
        created_at: canvas.created_at,
        updated_at: new Date().toISOString(),
      })

      console.log('Canvas saved successfully')
    } catch (err) {
      console.error('Failed to save canvas:', err)
      throw err
    }
  }

  // Handle close editor
  const handleClose = () => {
    router.push('/')
  }

  const handleSignOut = async () => {
    try {
      await signOut()
    } catch (err) {
      console.error('Error signing out:', err)
    }
  }

  // Always use collapsed width for offset to prevent layout jump on hover (overlay behavior)
  const contentOffset = SIDEBAR_WIDTH_COLLAPSED + 16

  // Loading state
  if (isLoading) {
    return <LoadingScreen message="Loading canvas..." />
  }

  // Error state
  if (error || !canvas) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="text-center">
          <div className="text-red-600 dark:text-red-400 mb-4">
            <svg className="w-12 h-12 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.5 0L4.268 19.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-2">Canvas Not Found</h2>
          <p className="text-gray-600 dark:text-gray-400 mb-4">{error || 'The canvas you are looking for does not exist.'}</p>
          <button
            onClick={() => router.push('/')}
            className="px-4 py-2 bg-blue-600 dark:bg-blue-700 text-white rounded-md hover:bg-blue-700 dark:hover:bg-blue-600 transition-colors"
          >
            Back to Canvas Dashboard
          </button>
        </div>
      </div>
    )
  }

  // Canvas editor
  return (
    <div
      className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-[padding-left] duration-300 ease-out"
    // style={{ paddingLeft: contentOffset }}
    >
      <CanvasSidebar
        active="canvases"
        onSignOut={handleSignOut}
        collapsed={isSidebarCollapsed}
        onCollapseChange={setIsSidebarCollapsed}
        hideHamburger={isInFocusMode}
        currentCanvasId={canvasId}
      >
        {({ collapsed }) => <FlowsSidebarContent currentCanvasId={canvasId} collapsed={collapsed} />}
      </CanvasSidebar>
      <div className="h-screen overflow-hidden bg-gray-50 dark:bg-gray-900 transition-[margin-left] duration-300 ease-out">
        <CanvasEditor
          canvasId={canvasId}
          userId={canvas.user_id}
          canvasTitle={canvas.title}
          initialContent={canvas.content ? JSON.stringify(canvas.content) : undefined}
          onSave={handleSave}
          sidebarOffset={contentOffset}
          sidebarCollapsed={isSidebarCollapsed}
          onClose={handleClose}
        />
      </div>
    </div >
  )
}
