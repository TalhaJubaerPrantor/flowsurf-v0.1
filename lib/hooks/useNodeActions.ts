import { useCallback, useTransition, useState } from 'react'
import { nanoid } from 'nanoid'
import { useReactFlow, type Node } from 'reactflow'
import { createBookmark } from '@/lib/actions/bookmarks'
import { useBookmarkStore } from '@/lib/stores/bookmark-store'
import { buildNodeSnapshot } from '@/lib/types/bookmarks'

type UseNodeActionsOptions = {
  nodeId: string
}

const dispatchCanvasMutationEvent = (detail: Record<string, unknown>) => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent('canvas:nodes-mutated', {
      detail,
    })
  )
}

const sanitiseNodeDataForDuplicate = (data: Record<string, unknown>) => {
  const clone = { ...data }
  delete clone.bookmarkId
  delete clone._isImported
  delete clone._sourceCanvasId
  delete clone._sourceCanvasTitle
  return clone
}

const buildDuplicateNode = (node: Node): Node => {
  const {
    type,
    position,
    positionAbsolute,
    width,
    height,
    data,
    dragHandle,
    draggable,
    connectable,
    selectable,
    style,
    extent,
    parentNode,
    hidden,
    zIndex,
  } = node

  const offset = 40
  const serialisedData =
    data && typeof data === 'object'
      ? sanitiseNodeDataForDuplicate(
          JSON.parse(JSON.stringify(data)) as Record<string, unknown>
        )
      : {}

  return {
    id: nanoid(),
    type,
    data: serialisedData,
    position: {
      x: (position?.x ?? 0) + offset,
      y: (position?.y ?? 0) + offset,
    },
    positionAbsolute: positionAbsolute
      ? {
          x: (positionAbsolute.x ?? 0) + offset,
          y: (positionAbsolute.y ?? 0) + offset,
        }
      : undefined,
    width,
    height,
    dragHandle,
    draggable,
    connectable,
    selectable,
    style,
    extent,
    parentNode,
    hidden,
    zIndex,
    selected: true,
  }
}

export const useNodeActions = ({ nodeId }: UseNodeActionsOptions) => {
  const { getNode, setNodes } = useReactFlow()
  const [isDuplicating, setIsDuplicating] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isBookmarking, startBookmarkTransition] = useTransition()
  const addBookmark = useBookmarkStore((state) => state.addBookmark)
  const setSidebarOpen = useBookmarkStore((state) => state.setSidebarOpen)

  const duplicateNode = useCallback(() => {
    const node = getNode(nodeId)
    if (!node) {
      console.warn('[useNodeActions] Cannot duplicate missing node', { nodeId })
      return
    }

    setIsDuplicating(true)
    try {
      const duplicated = buildDuplicateNode(node)
      setNodes((nodes) => {
        return [
          ...nodes.map((existing) => ({
            ...existing,
            selected: existing.id === duplicated.id ? true : false,
          })),
          duplicated,
        ]
      })
      dispatchCanvasMutationEvent({
        reason: 'duplicate',
        nodeId,
        newNodeId: duplicated.id,
        nodeType: node.type,
      })
    } finally {
      setIsDuplicating(false)
    }
  }, [getNode, nodeId, setNodes])

  const deleteNode = useCallback(() => {
    setIsDeleting(true)
    const node = getNode(nodeId)
    setNodes((nodes) => nodes.filter((candidate) => candidate.id !== nodeId))
    dispatchCanvasMutationEvent({
      reason: 'delete',
      nodeId,
      nodeType: node?.type,
    })
    setIsDeleting(false)
  }, [getNode, nodeId, setNodes])

  const bookmarkNode = useCallback(() => {
    const node = getNode(nodeId)
    if (!node) {
      alert('Unable to bookmark: node is no longer available.')
      return
    }
    const data = node.data as Record<string, unknown> | undefined
    const canvasId = data?.canvasId

    if (typeof canvasId !== 'string' || !canvasId) {
      alert('Unable to bookmark this node because the canvas ID is missing.')
      return
    }

    const snapshot = buildNodeSnapshot(node)
    const nodeLabel =
      typeof data?.label === 'string' && data.label.trim().length > 0
        ? data.label.trim()
        : snapshot.nodeType
    const title = `${snapshot.nodeType.charAt(0).toUpperCase()}${snapshot.nodeType.slice(1)}: ${nodeLabel}`

    startBookmarkTransition(() => {
      void (async () => {
        try {
          const bookmark = await createBookmark({
            canvas_id: canvasId,
            node_id: node.id,
            node_type: snapshot.nodeType,
            content: nodeLabel,
            title,
            metadata: {
              kind: 'node',
              nodeType: snapshot.nodeType,
              nodeLabel,
              savedAt: new Date().toISOString(),
              nodeSnapshot: snapshot,
            },
          })
          addBookmark(bookmark)
          setSidebarOpen(true)
          alert('Bookmark saved!')
        } catch (error) {
          console.error('Failed to bookmark node', error)
          alert('Failed to create bookmark. Please try again.')
        }
      })()
    })
  }, [addBookmark, getNode, nodeId, setSidebarOpen, startBookmarkTransition])

  return {
    duplicateNode,
    deleteNode,
    bookmarkNode,
    isDuplicating,
    isDeleting,
    isBookmarking,
  }
}

export type UseNodeActionsReturn = ReturnType<typeof useNodeActions>
