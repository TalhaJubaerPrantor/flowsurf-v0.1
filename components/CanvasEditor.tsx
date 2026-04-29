/**
 * CanvasEditor - React Flow based canvas editor component
 * 
 * Key Responsibilities:
 * - Provides a visual flow editor using React Flow
 * - Handles node creation, editing, and connections
 * - Manages canvas state and auto-saves changes
 * - Provides toolbar with common flow elements
 * 
 * Dependencies: reactflow
 * Used by: Canvas page for editing individual canvases
 * 
 */

'use client'

import React, { useCallback, useState, useRef, useEffect, useMemo } from 'react'
import {
  ReactFlow,
  MiniMap,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  Connection,
  Edge,
  Node,
  type XYPosition,
  BackgroundVariant,
  Panel,
  useReactFlow,
  ReactFlowProvider,
  PanOnScrollMode,
  SelectionMode,
} from 'reactflow'
// import Image from 'next/image'
import type { ReactFlowInstance } from 'reactflow'
import { nodeTypes } from './CustomNodes'
// html2canvas-pro will be imported dynamically to avoid bundling issues
import { CanvasExport } from '@/lib/types/canvas-sharing'
import ShareModal from '@/components/ShareModal'
import CanvasSelectionModal from '@/components/CanvasSelectionModal'
import DeleteConfirmationModal from '@/components/DeleteConfirmationModal'
import { CANVAS_EXPORT_VERSION, type CanvasMetadata } from '@/lib/types/canvas-sharing'
import CanvasUploadsPanel from '@/components/CanvasUploadsPanel'

// import { createClient } from '@/lib/supabase/client'
import { nanoid } from 'nanoid'
import CustomEdge from './CustomEdge'
import { NodeExpansionOverlays } from './NodeExpansionOverlays'
import { FocusModeContainer } from './FocusModeContainer'
// import { useFocusModeStore } from '@/lib/stores/focus-mode-store'
import { useThemeStore } from '@/lib/stores/theme-store'
import ThemeToggle from './ThemeToggle'
import { exportCanvas } from '@/lib/utils/canvas-export'
import { uploadFile } from '@/lib/actions/file-storage'
import { triggerImageOCR } from '@/lib/services/image-ocr-service'
// Context management is now handled directly in individual nodes
import 'reactflow/dist/style.css'
import '@/styles/text-tool.css'
import { CustomConnectionLine } from './CustomConnectionLine'
import { Spinner } from './Spinner'
import { useCanvasWorkspaceStore } from '@/lib/stores/canvas-workspace-store'
import { ScreenshotSelector, type SelectionArea } from './ScreenshotSelector'
import BookmarkSelectionMenu from './BookmarkSelectionMenu'
// import { ImportExportButtons } from './ImportExportButtons'
import LibraryModal from './LibraryModal'
import { useBookmarkStore } from '@/lib/stores/bookmark-store'
import ChatMergePanel from './ChatMergePanel'
import { useChatSelectionStore } from '@/lib/stores/chat-selection-store'
import { motion, AnimatePresence } from 'framer-motion'
import {
  MessageSquare,
  File,
  Camera,
  Upload,
  BookOpen,
  Map as MapIcon,
  Type,
  MousePointer2,
  Hand,
  FolderOpen,
  XCircle,
  MoreHorizontal,
  Plus,
  FileEdit,
  Sparkles,
  X,
  Maximize,
  ChevronDown
} from 'lucide-react'
// import VoiceInput from './VoiceInput' // VOICE_FEATURE_DISABLED: Voice feature temporarily disabled
import type { BookmarkMetadata, BookmarkCategory } from '@/lib/types/bookmarks'
import { determineBookmarkCategory } from '@/lib/utils/bookmarks'
import { parseBookmarkMetadata } from '@/lib/types/bookmarks'
import { SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_WIDTH_EXPANDED } from './CanvasSidebar'
import { useAISettingsStore } from '@/lib/stores/ai-settings-store'

declare global {
  interface Window {
    reactFlowInstance?: ReactFlowInstance
  }
}

// Removed initial nodes and edges - canvases start empty
// Content is loaded from database via useEffect in the component

const MIN_SCREENSHOT_DIMENSION = 24
// const MIN_NODE_WIDTH = 260
// const MIN_NODE_HEIGHT = 180
// const MAX_NODE_WIDTH = 540
// const MAX_NODE_HEIGHT = 420

// Define edge types with custom edge component
const edgeTypes = {
  smoothstep: CustomEdge,
  default: CustomEdge,
}
const NOTE_BOOKMARK_DEFAULT_WIDTH = 600
const NOTE_BOOKMARK_DEFAULT_HEIGHT = 700
const isNoteLikeType = (nodeType?: string | null) =>
  typeof nodeType === 'string' && ['note', 'text'].includes(nodeType.toLowerCase())

type BookmarkDragData = {
  id: string
  title?: string | null
  content: string
  nodeId?: string | null
  nodeType?: string | null
  category?: BookmarkCategory | null
  metadata?: BookmarkMetadata | null
  createdAt?: string | null
  updatedAt?: string | null
}

interface CanvasEditorProps {
  canvasId: string
  userId: string
  canvasTitle: string
  initialContent?: string
  onSave?: (content: string, title?: string) => void
  onClose?: () => void
  sidebarOffset?: number
  sidebarCollapsed?: boolean
}

interface HistoryEntry {
  nodes: Node[]
  edges: Edge[]
  timestamp: number
  action: string
}

interface ClipboardData {
  nodes: Node[]
  edges: Edge[]
  isCut: boolean
}

interface CanvasNodeData extends Record<string, unknown> {
  label?: string;
  nodeId?: number;
  nodeType?: string;
  chatInputDraft?: string;
  currentPage?: number;
  noteContent?: string;
  zIndex?: number;
  messages?: Array<Record<string, unknown>>;
  _responsiveMode?: string;
  _isImported?: boolean;
}

type UploadDragPayload = {
  id?: string | null
  nodeId?: string | null
  nodeType?: string | null
  label?: string | null
  fileName?: string | null
  fileType?: string | null
  fileUrl?: string | null
  previewUrl?: string | null
  processingStatus?: string | null
  processingMessage?: string | null
  width?: number | null
  height?: number | null
}

/**
 * Internal Canvas Editor component that uses React Flow hooks
 * This component must be wrapped with ReactFlowProvider
 */

function CanvasEditorInner({
  canvasId,
  userId,
  canvasTitle,
  initialContent,
  onSave,
  sidebarOffset: _sidebarOffset,
  sidebarCollapsed,
}: CanvasEditorProps) {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme)
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])

  // Use refs to avoid stale closures in event handlers
  const nodesRef = useRef<Node[]>(nodes)
  const edgesRef = useRef<Edge[]>(edges)

  useEffect(() => {
    nodesRef.current = nodes
  }, [nodes])

  useEffect(() => {
    edgesRef.current = edges
  }, [edges])
  const [isSaving, setIsSaving] = useState(false)
  const [connectingNodeId, setConnectingNodeId] = useState<string | null>(null)
  const [connectingHandleId, setConnectingHandleId] = useState<string | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [title, setTitle] = useState(canvasTitle)
  const [, _setIsEditingTitle] = useState(false)
  const [isShareModalOpen, setIsShareModalOpen] = useState(false)
  const [isCanvasSelectionOpen, setIsCanvasSelectionOpen] = useState(false)
  const [isUploadsPanelOpen, setIsUploadsPanelOpen] = useState(false)
  const [showMinimap, setShowMinimap] = useState(false)
  const [interactionMode, setInteractionMode] = useState<'grab' | 'select'>('grab')
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false)
  const [isBottomRightMenuOpen, setIsBottomRightMenuOpen] = useState(false)
  const [zoomLevel, setZoomLevel] = useState(100)
  const [isZoomDropdownOpen, setIsZoomDropdownOpen] = useState(false)

  const [canvasDataForShare, setCanvasDataForShare] = useState<CanvasExport | null>(null)

  const [showScreenshotSelector, setShowScreenshotSelector] = useState(false)
  const [isCapturingScreenshot, setIsCapturingScreenshot] = useState(false)
  const [isMenuOpen, setIsMenuOpen] = useState(true) // Expanded by default when user enters canvas
  const [showLibraryModal, setShowLibraryModal] = useState(false)
  const [isPanningWithSpace, setIsPanningWithSpace] = useState(false)
  const [hoveredTooltip, setHoveredTooltip] = useState<string | null>(null)
  const [isTextToolActive, setIsTextToolActive] = useState(false)
  const [isMergePanelOpen, setIsMergePanelOpen] = useState(false)

  // Track previous node data to detect actual data changes
  const previousNodeDataRef = useRef<string>('');

  // Chat selection store
  const { selectedChatNodeIds, getSelectedCount, clearSelection, deselectChatNode } = useChatSelectionStore()
  const [isCanvasLocked, setIsCanvasLocked] = useState(false)
  const [selectedNodesCount, setSelectedNodesCount] = useState(0)

  // Debug effect to log lock state changes
  useEffect(() => {
    console.log('Canvas lock state changed to:', isCanvasLocked)
  }, [isCanvasLocked])

  // Reset lock state when canvas changes
  useEffect(() => {
    setIsCanvasLocked(false)
  }, [canvasId])


  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [clipboard, setClipboard] = useState<ClipboardData | null>(null)
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const titleRef = useRef<string>(title)
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const moreMenuDropdownRef = useRef<HTMLDivElement | null>(null)
  const bottomRightMenuDropdownRef = useRef<HTMLDivElement | null>(null)
  const isUndoRedoAction = useRef(false)
  // Track initial load state to prevent race conditions
  const hasLoadedInitialContent = useRef(false)
  const previousCanvasId = useRef<string>(canvasId)
  const reactFlowInstance = useReactFlow()
  const addHistoryEvent = useCanvasWorkspaceStore((state) => state.addHistoryEvent)
  const shareCanvasId = useCanvasWorkspaceStore((state) => state.shareCanvasId)
  const clearShareRequest = useCanvasWorkspaceStore((state) => state.clearShareRequest)
  const libraryCanvasId = useCanvasWorkspaceStore((state) => state.libraryCanvasId)
  const clearLibraryRequest = useCanvasWorkspaceStore((state) => state.clearLibraryRequest)
  const resetBookmarks = useBookmarkStore((state) => state.reset)



  // Sync local title state with prop
  useEffect(() => {
    setTitle(canvasTitle)
  }, [canvasTitle])

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
      }
    }
  }, [])

  // Toolbar is always open by default, user can close it with X button

  useEffect(() => {
    resetBookmarks()
    return () => {
      resetBookmarks()
    }
  }, [canvasId, resetBookmarks])

  // Initialize zoom level
  useEffect(() => {
    if (reactFlowInstance) {
      const viewport = reactFlowInstance.getViewport()
      if (viewport) {
        setZoomLevel(Math.round(viewport.zoom * 100))
      }
    }
  }, [reactFlowInstance])

  // Close more menu dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (moreMenuDropdownRef.current && !moreMenuDropdownRef.current.contains(event.target as globalThis.Node)) {
        setIsMoreMenuOpen(false)
      }
      if (bottomRightMenuDropdownRef.current && !bottomRightMenuDropdownRef.current.contains(event.target as globalThis.Node)) {
        setIsBottomRightMenuOpen(false)
        setIsZoomDropdownOpen(false)
      }
    }

    if (isMoreMenuOpen || isBottomRightMenuOpen || isZoomDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isMoreMenuOpen, isBottomRightMenuOpen, isZoomDropdownOpen])

  const { isLowCostMode, toggleLowCostMode } = useAISettingsStore()

  const recordEvent = useCallback(
    async (eventType: string, eventData: Record<string, unknown>) => {
      try {
        const response = await fetch(`/api/canvas-events/${canvasId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventType, eventData }),
        })
        if (!response.ok) {
          throw new Error(await response.text())
        }
        const data = await response.json()
        if (data?.event) {
          addHistoryEvent(data.event)
        }
      } catch (error) {
        console.error('Failed to record canvas event:', error)
      }
    },
    [canvasId, addHistoryEvent]
  )

  /* 
  const handleTitleCommit = useCallback(
    (nextTitle: string) => {
      const trimmed = nextTitle.trim()
      if (!trimmed || trimmed === lastRecordedTitle) {
        return
      }
      setLastRecordedTitle(trimmed)
      void recordEvent('title_changed', { title: trimmed })
    },
    [lastRecordedTitle, recordEvent]
  )
  */

  const saveCanvas = useCallback(async (nodesOverride?: Node[], edgesOverride?: Edge[]) => {
    if (!onSave) return

    setIsSaving(true)
    try {
      // Get the latest nodes and edges from React Flow instance to ensure we have current state
      // OR use overrides if provided to avoid race conditions with state updates
      const currentNodes = nodesOverride || reactFlowInstance.getNodes()
      const currentEdges = edgesOverride || reactFlowInstance.getEdges()
      const currentTitle = titleRef.current

      const ownNodes = currentNodes.filter((node) => {
        const nodeData = node.data as Record<string, unknown>
        return !nodeData?._isImported
      })

      const ownEdges = currentEdges.filter((edge) => {
        const sourceNode = currentNodes.find((n) => n.id === edge.source)
        const targetNode = currentNodes.find((n) => n.id === edge.target)
        const sourceData = sourceNode?.data as Record<string, unknown> | undefined
        const targetData = targetNode?.data as Record<string, unknown> | undefined

        return !sourceData?._isImported && !targetData?._isImported
      })

      const content = JSON.stringify({ nodes: ownNodes, edges: ownEdges })
      console.log('💾 [CanvasEditor] Saving canvas:', {
        title: currentTitle,
        nodeCount: ownNodes.length,
        // Log state data for debugging
        chatDrafts: ownNodes.filter(n => n.type === 'chat').map(n => ({
          id: n.id,
          draft: (n.data as CanvasNodeData)?.chatInputDraft?.substring(0, 50)
        })),
        pdfPages: ownNodes.filter(n => n.type === 'file').map(n => ({
          id: n.id,
          page: (n.data as CanvasNodeData)?.currentPage
        })),
        noteContent: ownNodes.filter(n => n.type === 'note').map(n => ({
          id: n.id,
          contentLen: (n.data as CanvasNodeData)?.noteContent?.length
        }))
      })
      await onSave(content, currentTitle)
    } catch (error) {
      console.error('Failed to save canvas:', error)
    } finally {
      setIsSaving(false)
    }
  }, [onSave, reactFlowInstance])

  const debouncedSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
    }
    saveTimeoutRef.current = setTimeout(saveCanvas, 1000)
  }, [saveCanvas])

  // Auto-save when nodes data changes (for state like chatInputDraft, currentPage, noteContent)
  useEffect(() => {
    // Skip on initial load
    if (!hasLoadedInitialContent.current) {
      console.log('⏭️ [CanvasEditor] Skipping save - initial content not yet loaded');
      return;
    }

    // Extract only the data fields we care about for persistence
    const nodeDataSnapshot = nodes.map(n => ({
      id: n.id,
      chatInputDraft: (n.data as CanvasNodeData)?.chatInputDraft,
      currentPage: (n.data as CanvasNodeData)?.currentPage,
      noteContent: (n.data as CanvasNodeData)?.noteContent,
    }));

    const currentDataString = JSON.stringify(nodeDataSnapshot);

    // Only save if data actually changed (not position, selection, etc.)
    if (currentDataString === previousNodeDataRef.current) {
      return;
    }

    console.log('🔄 [CanvasEditor] Node data changed, will save in 500ms');
    previousNodeDataRef.current = currentDataString;

    // Trigger save with debounce
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      console.log('💾 [CanvasEditor] Auto-saving due to node data change');
      void saveCanvas();
    }, 500);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [nodes, saveCanvas]);

  // Add current state to history
  const addToHistory = useCallback((action: string) => {
    if (isUndoRedoAction.current) return

    const currentNodes = reactFlowInstance.getNodes()
    const currentEdges = reactFlowInstance.getEdges()

    const newEntry: HistoryEntry = {
      nodes: JSON.parse(JSON.stringify(currentNodes)),
      edges: JSON.parse(JSON.stringify(currentEdges)),
      timestamp: Date.now(),
      action
    }

    // Remove any future history if we're not at the end
    const newHistory = history.slice(0, historyIndex + 1)
    newHistory.push(newEntry)

    // Limit history to 50 entries
    if (newHistory.length > 50) {
      newHistory.shift()
      setHistory(newHistory)
    } else {
      setHistory(newHistory)
      setHistoryIndex(historyIndex + 1)
    }
  }, [history, historyIndex, reactFlowInstance])

  // Undo last action
  const _undo = useCallback(() => {
    if (historyIndex <= 0) return

    isUndoRedoAction.current = true
    const previousEntry = history[historyIndex - 1]

    setNodes(previousEntry.nodes)
    setEdges(previousEntry.edges)
    setHistoryIndex(historyIndex - 1)

    void recordEvent('undo_action', {
      action: previousEntry.action,
      historyDepth: historyIndex
    })

    void saveCanvas() // Save to database

    setTimeout(() => {
      isUndoRedoAction.current = false
    }, 100)
  }, [history, historyIndex, setNodes, setEdges, saveCanvas, recordEvent])

  // Redo action
  const _redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return

    isUndoRedoAction.current = true
    const nextEntry = history[historyIndex + 1]

    setNodes(nextEntry.nodes)
    setEdges(nextEntry.edges)
    setHistoryIndex(historyIndex + 1)

    void recordEvent('redo_action', {
      action: nextEntry.action,
      historyDepth: historyIndex + 2
    })

    void saveCanvas() // Save to database

    setTimeout(() => {
      isUndoRedoAction.current = false
    }, 100)
  }, [history, historyIndex, setNodes, setEdges, saveCanvas, recordEvent])

  // Copy selected nodes
  const copyNodes = useCallback(() => {
    const selectedNodes = nodes.filter(n => n.selected)
    if (selectedNodes.length === 0) return

    const selectedNodeIds = selectedNodes.map(n => n.id)
    const connectedEdges = edges.filter(e =>
      selectedNodeIds.includes(e.source) && selectedNodeIds.includes(e.target)
    )

    setClipboard({
      nodes: JSON.parse(JSON.stringify(selectedNodes)),
      edges: JSON.parse(JSON.stringify(connectedEdges)),
      isCut: false
    })

    void recordEvent('copy_nodes', { count: selectedNodes.length })

    console.log(`Copied ${selectedNodes.length} node(s)`)
  }, [nodes, edges, recordEvent])

  // Cut selected nodes
  const cutNodes = useCallback(() => {
    const selectedNodes = nodes.filter(n => n.selected)
    if (selectedNodes.length === 0) return

    const selectedNodeIds = selectedNodes.map(n => n.id)
    const connectedEdges = edges.filter(e =>
      selectedNodeIds.includes(e.source) && selectedNodeIds.includes(e.target)
    )

    setClipboard({
      nodes: JSON.parse(JSON.stringify(selectedNodes)),
      edges: JSON.parse(JSON.stringify(connectedEdges)),
      isCut: true
    })

    // Delete the nodes
    setNodes(nds => nds.filter(n => !n.selected))
    setEdges(eds => eds.filter(e =>
      !selectedNodeIds.includes(e.source) && !selectedNodeIds.includes(e.target)
    ))

    void recordEvent('cut_nodes', { count: selectedNodes.length })

    addToHistory('cut')
    void saveCanvas()

    console.log(`Cut ${selectedNodes.length} node(s)`)
  }, [nodes, edges, setNodes, setEdges, addToHistory, saveCanvas, recordEvent])

  // Paste nodes from clipboard
  const pasteNodes = useCallback(() => {
    if (!clipboard) return

    const { nodes: clipboardNodes, edges: clipboardEdges } = clipboard

    // Generate new IDs for pasted nodes
    const idMap = new Map<string, string>()
    const newNodes = clipboardNodes.map(node => {
      const newId = nanoid()
      idMap.set(node.id, newId)

      return {
        ...node,
        id: newId,
        position: {
          x: node.position.x + 50, // Offset by 50px
          y: node.position.y + 50
        },
        selected: true
      }
    })

    // Update edge IDs
    const newEdges = clipboardEdges.map(edge => ({
      ...edge,
      id: nanoid(),
      source: idMap.get(edge.source) || edge.source,
      target: idMap.get(edge.target) || edge.target
    }))

    // Deselect existing nodes and ensure pasted nodes are on top
    setNodes(nds => {
      // Remove pasted nodes if they already exist (shouldn't happen, but ensures correct z-index)
      const existingIds = new Set(newNodes.map(n => n.id));
      const filtered = nds.filter(n => !existingIds.has(n.id)).map(n => ({ ...n, selected: false }));
      return [...filtered, ...newNodes]; // Add pasted nodes at the end (top z-index)
    })
    setEdges(eds => [...eds, ...newEdges])

    void recordEvent('paste_nodes', {
      count: newNodes.length,
      isCut: clipboard.isCut
    })

    addToHistory('paste')
    void saveCanvas()

    // Clear clipboard if it was a cut operation
    if (clipboard.isCut) {
      setClipboard(null)
    }

    console.log(`Pasted ${newNodes.length} node(s)`)
  }, [clipboard, setNodes, setEdges, addToHistory, saveCanvas, recordEvent])

  const handleStartScreenshot = useCallback(() => {
    if (isCapturingScreenshot) return
    // Close menu for screenshot functionality
    setIsMenuOpen(false)
    setShowScreenshotSelector(true)
  }, [isCapturingScreenshot])

  const handleCancelScreenshot = useCallback(() => {
    setShowScreenshotSelector(false)
    // Reopen toolbar after cancelling screenshot - user didn't complete action
    setIsMenuOpen(true)
  }, [])

  const getNextZIndex = useCallback(() => {
    // Calculate the actual maximum z-index including all nodes (selected or not)
    return nodes.reduce((max, node) => {
      const z = (node.data as CanvasNodeData)?.zIndex;
      return typeof z === 'number' ? Math.max(max, z) : max;
    }, 0) + 1;
  }, [nodes])

  const getNextNodeId = useCallback((nodeType: string) => {
    const maxId = nodes.reduce((max, node) => {
      const data = node.data as CanvasNodeData;
      if (data?.nodeType === nodeType && typeof data?.nodeId === 'number') {
        return Math.max(max, data.nodeId);
      }
      return max;
    }, 0);
    return maxId + 1;
  }, [nodes])

  // Chat merge handler
  const handleChatMerge = useCallback((method: string, options: Record<string, unknown>) => {
    const selectedNodes = nodes.filter((node) =>
      selectedChatNodeIds.has(node.id) && node.type === 'chat'
    );

    if (selectedNodes.length < 2) {
      console.warn('Need at least 2 chat nodes to merge')
      return
    }

    // Get all messages from selected chat nodes
    const allMessages: Array<{
      nodeId: string
      nodeLabel: string
      role: 'user' | 'assistant'
      content: string
      timestamp?: number
      sources?: unknown[]
    }> = []

    selectedNodes.forEach((node) => {
      const messages = (node.data as CanvasNodeData).messages || []
      const nodeLabel = (node.data as CanvasNodeData).label || `Chat ${node.id}`

      messages.forEach((msg, index) => {
        allMessages.push({
          nodeId: node.id,
          nodeLabel,
          role: msg.role === 'user' ? 'user' : 'assistant',
          content: typeof msg.content === 'string' ? msg.content : '',
          timestamp: typeof msg.timestamp === 'number' ? msg.timestamp : Date.now() + index,
          sources: Array.isArray(msg.sources) ? msg.sources : [],
        })
      })
    })

    // Apply merge method
    let mergedMessages: typeof allMessages = []

    switch (method) {
      case 'sequential':
        // Sequential append - Chat A → Chat B in order
        mergedMessages = allMessages.sort((a, b) => {
          const nodeAIndex = selectedNodes.findIndex(n => n.id === a.nodeId)
          const nodeBIndex = selectedNodes.findIndex(n => n.id === b.nodeId)
          if (nodeAIndex !== nodeBIndex) return nodeAIndex - nodeBIndex
          return (a.timestamp || 0) - (b.timestamp || 0)
        })
        break

      case 'reverse':
        // Reverse sequential - Chat B → Chat A
        mergedMessages = allMessages.sort((a, b) => {
          const nodeAIndex = selectedNodes.findIndex(n => n.id === a.nodeId)
          const nodeBIndex = selectedNodes.findIndex(n => n.id === b.nodeId)
          if (nodeAIndex !== nodeBIndex) return nodeBIndex - nodeAIndex
          return (a.timestamp || 0) - (b.timestamp || 0)
        })
        break

      case 'interleaved':
        // Interleaved by timestamp
        mergedMessages = allMessages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
        break

      case 'alternating':
        // Alternating messages - A1, B1, A2, B2...
        const messagesByNode = new Map<string, typeof allMessages>()
        selectedNodes.forEach(node => {
          messagesByNode.set(node.id, allMessages.filter(m => m.nodeId === node.id))
        })

        const maxLength = Math.max(...Array.from(messagesByNode.values()).map(msgs => msgs.length))
        for (let i = 0; i < maxLength; i++) {
          selectedNodes.forEach(node => {
            const nodeMessages = messagesByNode.get(node.id) || []
            if (nodeMessages[i]) {
              mergedMessages.push(nodeMessages[i])
            }
          })
        }
        break

      default:
        // Default to sequential
        mergedMessages = allMessages.sort((a, b) => {
          const nodeAIndex = selectedNodes.findIndex(n => n.id === a.nodeId)
          const nodeBIndex = selectedNodes.findIndex(n => n.id === b.nodeId)
          if (nodeAIndex !== nodeBIndex) return nodeAIndex - nodeBIndex
          return (a.timestamp || 0) - (b.timestamp || 0)
        })
    }

    // Remove duplicates if option is set
    if (options.removeDuplicates) {
      const seen = new Set<string>()
      mergedMessages = mergedMessages.filter(msg => {
        const key = `${msg.role}:${msg.content.substring(0, 100)}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    }

    // Format merged messages as HTML for note node
    const formatMessageAsHTML = (msg: typeof mergedMessages[0]): string => {
      const roleLabel = msg.role === 'user' ? 'User' : 'Assistant'
      const sourceInfo = options.includeMetadata && msg.nodeLabel
        ? ` <span style="color: #6b7280; font-size: 0.85em;">(from ${msg.nodeLabel})</span>`
        : ''
      const timestamp = options.preserveTimestamps && msg.timestamp
        ? ` <span style="color: #9ca3af; font-size: 0.8em;">${new Date(msg.timestamp).toLocaleString()}</span>`
        : ''

      // Escape HTML in content and convert markdown-style formatting
      const escapedContent = msg.content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>')

      return `<div style="margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid #e5e7eb;">
        <div style="font-weight: 600; color: ${msg.role === 'user' ? '#3b82f6' : '#10b981'}; margin-bottom: 0.5rem;">
          ${roleLabel}${sourceInfo}${timestamp}
        </div>
        <div style="color: #374151; line-height: 1.6;">
          ${escapedContent}
        </div>
      </div>`
    }

    // Get method label for display
    const getMethodLabel = (methodId: string): string => {
      for (const category of [
        {
          id: 'concatenation', options: [
            { id: 'sequential', label: 'Sequential Append' },
            { id: 'reverse', label: 'Reverse Sequential' },
            { id: 'interleaved', label: 'Interleaved by timestamp' },
            { id: 'alternating', label: 'Alternating messages' },
          ]
        },
        {
          id: 'summarization', options: [
            { id: 'full-narrative', label: 'Full narrative summary' },
            { id: 'executive', label: 'Executive summary' },
            { id: 'hierarchical', label: 'Hierarchical summary' },
            { id: 'abstract-detailed', label: 'Abstract + detailed sections' },
            { id: 'per-message', label: 'Per-message summaries' },
            { id: 'progressive', label: 'Progressive summarization' },
          ]
        },
      ]) {
        const option = category.options.find(opt => opt.id === methodId)
        if (option) return option.label
      }
      return methodId
    }

    const methodLabel = getMethodLabel(method)

    const noteHTML = `<h1 style="font-size: 1.5rem; font-weight: 700; margin-bottom: 1rem; color: #111827;">Merged Conversations</h1>
      <p style="color: #6b7280; margin-bottom: 2rem; font-size: 0.9rem;">
        Merged ${selectedNodes.length} conversation${selectedNodes.length !== 1 ? 's' : ''} using <strong>${methodLabel}</strong> method
      </p>
      ${mergedMessages.map(formatMessageAsHTML).join('')}`

    // Create plain text version
    const notePlainText = mergedMessages
      .map(msg => {
        const roleLabel = msg.role === 'user' ? 'User' : 'Assistant'
        const sourceInfo = options.includeMetadata && msg.nodeLabel ? ` (from ${msg.nodeLabel})` : ''
        const timestamp = options.preserveTimestamps && msg.timestamp
          ? ` [${new Date(msg.timestamp).toLocaleString()}]`
          : ''
        return `${roleLabel}${sourceInfo}${timestamp}:\n${msg.content}\n`
      })
      .join('\n---\n\n')

    // Create merged note node
    const firstNode = selectedNodes[0]
    const mergedLabel = `Merged: ${selectedNodes.map(n => n.data.label || 'Chat').join(' + ')}`

    const mergedNode: Node = {
      id: `${Date.now()}`,
      type: 'note',
      position: {
        x: firstNode.position.x + 100,
        y: firstNode.position.y + 100,
      },
      data: {
        ...firstNode.data,
        label: mergedLabel,
        nodeType: 'note',
        noteContent: noteHTML,
        notePlainText: notePlainText,
        mergedFrom: selectedNodes.map(n => n.id),
        mergeMethod: method,
        mergeOptions: options,
        // Store original messages for reference if needed
        originalMessages: mergedMessages,
        zIndex: getNextZIndex(), // Assign highest z-index to ensure new node appears on top
      },
      selected: true, // Auto-select new node
    }

    // Auto-select new node and deselect all others (triggers onSelectionChange -> highest z-index)
    setNodes((nds) => {
      // Deselect all existing nodes and add new node as selected
      const deselectedNodes = nds.map(n => ({ ...n, selected: false }));
      return [...deselectedNodes, mergedNode]; // Add to end (top z-index)
    })

    // Optionally remove original nodes (or keep them)
    // For now, we'll keep them and just clear selection
    clearSelection()

    // Save canvas
    debouncedSave()

    console.log('✅ Merged', selectedNodes.length, 'chat nodes using method:', method)
  }, [nodes, selectedChatNodeIds, setNodes, clearSelection, debouncedSave, getNextZIndex]);

  const handleCaptureScreenshot = useCallback(
    async (selection: SelectionArea) => {
      if (isCapturingScreenshot) {
        return
      }
      const wrapper = canvasWrapperRef.current
      if (!wrapper) {
        setShowScreenshotSelector(false)
        return
      }

      setIsCapturingScreenshot(true)
      setShowScreenshotSelector(false)

      const rect = wrapper.getBoundingClientRect()
      const selectionEndX = selection.x + selection.width
      const selectionEndY = selection.y + selection.height
      const clampedStartX = Math.min(Math.max(selection.x, rect.left), rect.right)
      const clampedStartY = Math.min(Math.max(selection.y, rect.top), rect.bottom)
      const clampedEndX = Math.min(Math.max(selectionEndX, rect.left), rect.right)
      const clampedEndY = Math.min(Math.max(selectionEndY, rect.top), rect.bottom)

      const boundedWidth = Math.max(0, clampedEndX - clampedStartX)
      const boundedHeight = Math.max(0, clampedEndY - clampedStartY)

      if (boundedWidth < MIN_SCREENSHOT_DIMENSION || boundedHeight < MIN_SCREENSHOT_DIMENSION) {
        console.warn('[ScreenshotCapture] Selection too small or outside canvas', {
          selection,
          rect,
        })
        alert('Please drag inside the canvas to capture a screenshot.')
        setIsCapturingScreenshot(false)
        // Reopen toolbar after error - user needs to try again
        setIsMenuOpen(true)
        return
      }

      let pendingNodeId: string | null = null

      try {
        await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

        // Find and replace PDF iframes with canvas-rendered versions before screenshot
        const pdfIframes = wrapper.querySelectorAll('iframe[src]')
        const replacements: Array<{ iframe: HTMLIFrameElement; replacement: HTMLElement }> = []

        // Pre-load pdfjs-dist
        const pdfjsLib = await import('pdfjs-dist')
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js'

        // Replace each PDF iframe with canvas
        for (const iframe of Array.from(pdfIframes) as HTMLIFrameElement[]) {
          const src = iframe.getAttribute('src')
          if (!src || (!src.endsWith('.pdf') && !src.includes('.pdf') && !src.includes('application/pdf'))) {
            continue
          }

          try {
            const iframeRect = iframe.getBoundingClientRect()
            const width = iframeRect.width || 800
            const height = iframeRect.height || 600

            // Create container for canvas
            const container = document.createElement('div')
            container.style.width = `${width}px`
            container.style.height = `${height}px`
            container.style.overflow = 'hidden'
            container.style.backgroundColor = '#ffffff'
            container.style.position = 'relative'

            // Create canvas
            const canvas = document.createElement('canvas')
            const ctx = canvas.getContext('2d')
            if (!ctx) continue

            // Load and render PDF
            const loadingTask = pdfjsLib.getDocument({
              url: src,
              httpHeaders: {},
              withCredentials: false,
            })
            const pdf = await loadingTask.promise
            const page = await pdf.getPage(1)

            // Calculate scale
            const viewport = page.getViewport({ scale: 1 })
            const scale = Math.min(width / viewport.width, 2.0)
            const scaledViewport = page.getViewport({ scale })

            canvas.width = scaledViewport.width
            canvas.height = scaledViewport.height
            canvas.style.width = `${scaledViewport.width}px`
            canvas.style.height = `${scaledViewport.height}px`
            canvas.style.display = 'block'

            // Render PDF to canvas
            await page.render({
              canvasContext: ctx,
              viewport: scaledViewport,
            }).promise

            container.appendChild(canvas)

            // Replace iframe with container
            if (iframe.parentNode) {
              iframe.parentNode.insertBefore(container, iframe)
              iframe.style.display = 'none' // Hide iframe but keep it for restoration
              replacements.push({ iframe, replacement: container })
            }
          } catch (error) {
            console.warn('Failed to render PDF iframe for screenshot:', error, src)
          }
        }

        // Wait a bit for rendering to complete
        await new Promise((resolve) => setTimeout(resolve, 100))

        console.log('[ScreenshotCapture] Starting screenshot capture...', {
          wrapperExists: !!wrapper,
          wrapperDimensions: wrapper ? {
            width: wrapper.offsetWidth,
            height: wrapper.offsetHeight,
          } : null,
        })

        // Use html-to-image as a more reliable alternative to html2canvas-pro
        // html-to-image is already installed and has better Next.js compatibility
        const { toCanvas } = await import('html-to-image')

        console.log('[ScreenshotCapture] Using html-to-image for screenshot capture')

        let renderedCanvas
        try {
          // Use html-to-image's toCanvas which is more reliable
          renderedCanvas = await toCanvas(wrapper, {
            pixelRatio: Math.min(2.5, Math.max(window.devicePixelRatio || 1, 1.5)),
            backgroundColor: '#ffffff',
            cacheBust: true,
            useCORS: true,
          })
          console.log('[ScreenshotCapture] Screenshot capture completed successfully', {
            canvasWidth: renderedCanvas.width,
            canvasHeight: renderedCanvas.height,
          })
        } catch (captureError) {
          console.error('[ScreenshotCapture] Screenshot capture failed:', captureError)
          throw new Error(`Screenshot capture failed: ${captureError instanceof Error ? captureError.message : 'Unknown error'}`)
        }

        // Restore original iframes
        replacements.forEach(({ iframe, replacement }) => {
          iframe.style.display = ''
          if (replacement.parentNode) {
            replacement.parentNode.removeChild(replacement)
          }
        })

        const scaleX = renderedCanvas.width / rect.width
        const scaleY = renderedCanvas.height / rect.height

        const cropX = Math.round((clampedStartX - rect.left) * scaleX)
        const cropY = Math.round((clampedStartY - rect.top) * scaleY)
        const cropWidth = Math.max(1, Math.round(boundedWidth * scaleX))
        const cropHeight = Math.max(1, Math.round(boundedHeight * scaleY))

        const outputCanvas = document.createElement('canvas')
        outputCanvas.width = cropWidth
        outputCanvas.height = cropHeight
        const context = outputCanvas.getContext('2d')
        if (!context) {
          throw new Error('Unable to access canvas context for screenshot')
        }
        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'high'
        context.drawImage(
          renderedCanvas,
          cropX,
          cropY,
          cropWidth,
          cropHeight,
          0,
          0,
          cropWidth,
          cropHeight
        )

        const dataUrl = outputCanvas.toDataURL('image/png')

        const nodeId = nanoid()
        pendingNodeId = nodeId
        const timestamp = new Date().toISOString()
        const fileName = `canvas-screenshot-${timestamp.replace(/[:.]/g, '-')}.png`

        // Use actual selection dimensions plus significant padding for the node
        const NODE_PADDING = 200 // Add 100px padding on each side for much larger display
        const displayWidth = Math.round(boundedWidth + NODE_PADDING)
        const displayHeight = Math.round(boundedHeight + NODE_PADDING)

        const centerScreenX = Math.min(
          Math.max(selection.x + selection.width / 2, rect.left),
          rect.right
        )
        const centerScreenY = Math.min(
          Math.max(selection.y + selection.height / 2, rect.top),
          rect.bottom
        )
        const centerPosition = reactFlowInstance.screenToFlowPosition({
          x: centerScreenX,
          y: centerScreenY,
        })

        const newNode: Node = {
          id: nodeId,
          type: 'screenshot',
          data: {
            label: 'Screenshot',
            canvasId,
            userId,
            nodeType: 'screenshot',
            fileName,
            fileType: 'image/png',
            previewUrl: dataUrl,
            uploadStatus: 'pending',
            processingStatus: 'pending',
            width: displayWidth,
            height: displayHeight,
            createdAt: timestamp,
            originalWidth: Math.round(boundedWidth),
            originalHeight: Math.round(boundedHeight),
            zIndex: getNextZIndex(), // Assign highest z-index to ensure new node appears on top
          },
          position: {
            x: centerPosition.x - displayWidth / 2,
            y: centerPosition.y - displayHeight / 2,
          },
          connectable: true,
          selected: true, // Auto-select new node
        }

        // Auto-select new node and deselect all others (triggers onSelectionChange -> highest z-index)
        setNodes((existing) => {
          // Remove if already exists (shouldn't happen, but ensures correct z-index)
          const filtered = existing.filter(n => n.id !== newNode.id);
          // Deselect all existing nodes and add new node as selected
          const deseasedNodes = filtered.map(n => ({ ...n, selected: false }));
          return [...deseasedNodes, newNode]; // Add to end (top z-index)
        })
        void recordEvent('node_added', {
          nodeId,
          nodeType: 'screenshot',
          label: 'Screenshot',
        })
        debouncedSave()

        // ------------------------------------------------------------------
        // NEW: Background Upload & Vision Processing for Screenshots
        // ------------------------------------------------------------------
        // This ensures the screenshot is stored in Supabase Storage and analyzed by GPT-5 Vision
        void (async () => {
          try {
            // 1. Convert data URL to ArrayBuffer
            const base64Data = dataUrl.split(',')[1]
            const binaryString = atob(base64Data)
            const bytes = new Uint8Array(binaryString.length)
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i)
            }
            const arrayBuffer = bytes.buffer

            // 2. Set status to uploading
            setNodes((nodes) =>
              nodes.map((n) =>
                n.id === nodeId
                  ? {
                    ...n,
                    data: {
                      ...n.data,
                      uploadStatus: 'uploading',
                      processingStatus: 'uploading',
                      processingMessage: 'Uploading screenshot to cloud...',
                    },
                  }
                  : n
              )
            )

            // 3. Upload to Supabase Storage
            // Using 'screenshot' bucket or similar logic in uploadFile
            console.log('[ScreenshotCapture] Uploading screenshot to storage...')
            const { publicUrl } = await uploadFile(arrayBuffer, fileName, 'image/png', canvasId, nodeId)

            // 4. Update node with permanent URL
            setNodes((nodes) =>
              nodes.map((n) =>
                n.id === nodeId
                  ? {
                    ...n,
                    data: {
                      ...n.data,
                      fileUrl: publicUrl,
                      // We can keep using the dataUrl for immediate preview, 
                      // or switch to publicUrl if we want to verify it loaded.
                      // For now, keeping previewUrl as dataUrl is faster for UI.
                      fileType: 'image/png',
                      uploadStatus: 'uploaded',
                      processingStatus: 'processing_vision',
                      processingMessage: 'Analyzing screenshot (Vision)...',
                    },
                  }
                  : n
              )
            )

            // Force save to persist URL
            window.dispatchEvent(new Event('flowsurf:request-save'))

            // 5. Trigger Vision Processing (same as Upload node)
            console.log('[ScreenshotCapture] Triggering Vision API...')

            // Wait for save to complete before triggering OCR (race condition fix)
            setTimeout(async () => {
              try {
                // Note: triggerImageOCR handles both OCR and Vision based on settings/type
                const processingResult = await triggerImageOCR(nodeId, publicUrl, 'screenshot')

                // 6. Update node with results
                setNodes((nodes) =>
                  nodes.map((n) =>
                    n.id === nodeId
                      ? {
                        ...n,
                        data: {
                          ...n.data,
                          processingStatus: 'completed',
                          processingMessage: processingResult.success
                            ? 'Screenshot analyzed'
                            : 'Analysis complete',
                          // Store the text for context retrieval
                          visionText: processingResult.extractedText || '',
                          visionMetadata: processingResult.metadata,
                        },
                      }
                      : n
                  )
                )
                console.log('[ScreenshotCapture] Vision processing complete')
              } catch (ocrError) {
                console.warn('[ScreenshotCapture] OCR processing failed (non-blocking):', ocrError)
              }
            }, 3000) // Wait 3 seconds for canvas sync

          } catch (bgError) {
            console.error('[ScreenshotCapture] Background processing failed:', bgError)
            setNodes((nodes) =>
              nodes.map((n) =>
                n.id === nodeId
                  ? {
                    ...n,
                    data: {
                      ...n.data,
                      processingStatus: 'failed',
                      processingMessage: 'Analysis failed (local copy saved)',
                    },
                  }
                  : n
              )
            )
          }
        })()
      } catch (error) {
        console.error('[ScreenshotCapture] Failed to capture screenshot:', error)
        console.error('[ScreenshotCapture] Error details:', {
          errorMessage: error instanceof Error ? error.message : String(error),
          errorStack: error instanceof Error ? error.stack : undefined,
          pendingNodeId,
          wrapperExists: !!canvasWrapperRef.current,
        })
        if (pendingNodeId) {
          setNodes((existing) => existing.filter((node) => node.id !== pendingNodeId))
          debouncedSave()
        }
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred'
        alert(`Unable to capture screenshot: ${errorMessage}. Please check the console for more details.`)
      } finally {
        setIsCapturingScreenshot(false)
        // Reopen toolbar after completing screenshot - action is done
        setIsMenuOpen(true)
      }
    },
    [
      isCapturingScreenshot,
      canvasWrapperRef,
      reactFlowInstance,
      canvasId,
      userId,
      setNodes,
      recordEvent,
      debouncedSave,
      getNextZIndex,
    ]
  )

  const handleImageUpload = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      if (!file) return

      // Check if file is an image
      if (!file.type.startsWith('image/')) {
        alert('Please select an image file.')
        return
      }

      // Close menu
      setIsMenuOpen(false)

      try {
        // Read file as data URL
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = (e) => {
            if (e.target?.result && typeof e.target.result === 'string') {
              resolve(e.target.result)
            } else {
              reject(new Error('Failed to read file: invalid result'))
            }
          }
          reader.onerror = (e) => {
            console.error('FileReader error:', e)
            reject(new Error(`Failed to read file: ${reader.error?.message || 'unknown error'}`))
          }
          reader.readAsDataURL(file)
        })

        // Get image dimensions
        const img = document.createElement('img')
        await new Promise<void>((resolve, reject) => {
          // Check if image is already loaded (cached images)
          if (img.complete && img.naturalWidth > 0) {
            resolve(undefined)
            return
          }

          img.onload = () => {
            if (img.naturalWidth === 0 || img.naturalHeight === 0) {
              reject(new Error('Invalid image dimensions'))
            } else {
              resolve(undefined)
            }
          }
          img.onerror = (e: Event | string) => {
            console.error('Image load error:', e)
            reject(new Error('Failed to load image: invalid image file'))
          }

          // Set src after setting up listeners
          img.src = dataUrl
        })

        const originalWidth = img.naturalWidth || img.width
        const originalHeight = img.naturalHeight || img.height

        // Validate dimensions
        if (!originalWidth || !originalHeight || originalWidth <= 0 || originalHeight <= 0) {
          throw new Error('Invalid image dimensions')
        }

        // Calculate display dimensions: default width is 500px, maintain aspect ratio
        const DEFAULT_IMAGE_WIDTH = 500
        const aspectRatio = originalWidth / originalHeight

        // Calculate image display size (maintaining aspect ratio)
        let imageDisplayWidth = DEFAULT_IMAGE_WIDTH
        let imageDisplayHeight = DEFAULT_IMAGE_WIDTH / aspectRatio

        // If height is too large, scale down based on height instead
        const MAX_IMAGE_HEIGHT = 500
        if (imageDisplayHeight > MAX_IMAGE_HEIGHT) {
          imageDisplayHeight = MAX_IMAGE_HEIGHT
          imageDisplayWidth = MAX_IMAGE_HEIGHT * aspectRatio
        }

        // Add padding for node structure (header, padding, etc.)
        const NODE_PADDING = 120 // Header (~50px) + padding (40px) + gap (12px) + helper (20px)
        const displayWidth = Math.round(imageDisplayWidth + NODE_PADDING)
        const displayHeight = Math.round(imageDisplayHeight + NODE_PADDING)

        // Get center position of viewport
        const centerPosition = reactFlowInstance.screenToFlowPosition({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        })

        const nodeId = nanoid()
        const timestamp = new Date().toISOString()
        const fileName = file.name || `uploaded-image-${timestamp.replace(/[:.]/g, '-')}.${file.type.split('/')[1] || 'png'}`

        const newNode: Node = {
          id: nodeId,
          type: 'upload',
          data: {
            label: 'Uploaded Image',
            canvasId,
            userId,
            nodeType: 'upload',
            fileName,
            fileType: file.type,
            previewUrl: dataUrl,
            uploadStatus: 'pending',
            processingStatus: 'pending',
            width: displayWidth,
            height: displayHeight,
            createdAt: timestamp,
            originalWidth,
            originalHeight,
            zIndex: getNextZIndex(),
          },
          position: {
            x: centerPosition.x - displayWidth / 2,
            y: centerPosition.y - displayHeight / 2,
          },
          connectable: true,
          selected: true,
        }

        // Auto-select new node and deselect all others
        setNodes((existing) => {
          const filtered = existing.filter(n => n.id !== newNode.id)
          const deselectedNodes = filtered.map(n => ({ ...n, selected: false }))
          return [...deselectedNodes, newNode]
        })

        void recordEvent('node_added', {
          nodeId,
          nodeType: 'upload',
          label: 'Uploaded Image',
        })

        debouncedSave()

        // Reopen toolbar after upload
        setIsMenuOpen(true)

          // Upload file to storage and trigger OCR in background
          // This happens after node is created so user sees immediate feedback
          ; (async () => {
            try {
              // Convert data URL to ArrayBuffer for upload
              const base64Data = dataUrl.split(',')[1]
              const binaryString = atob(base64Data)
              const bytes = new Uint8Array(binaryString.length)
              for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i)
              }
              const arrayBuffer = bytes.buffer

              // Update node status to uploading
              setNodes((nodes) =>
                nodes.map((n) =>
                  n.id === nodeId
                    ? {
                      ...n,
                      data: {
                        ...n.data,
                        uploadStatus: 'uploading',
                        processingStatus: 'uploading',
                        processingMessage: 'Uploading image...',
                      },
                    }
                    : n
                )
              )

              // Upload to storage
              const { publicUrl } = await uploadFile(arrayBuffer, fileName, file.type, canvasId, nodeId)

              // Update node with public URL
              setNodes((nodes) =>
                nodes.map((n) =>
                  n.id === nodeId
                    ? {
                      ...n,
                      data: {
                        ...n.data,
                        fileUrl: publicUrl,
                        previewUrl: publicUrl,
                        uploadStatus: 'uploaded',
                        processingStatus: 'processing_ocr',
                        processingMessage: 'Extracting text from image...',
                      },
                    }
                    : n
                )
              )

              // Force save to ensure node is in DB before OCR
              window.dispatchEvent(new Event('flowsurf:request-save'))

              // Wait for save, then trigger OCR
              setTimeout(async () => {
                try {
                  const ocrResult = await triggerImageOCR(nodeId, publicUrl, 'screenshot')
                  setNodes((nodes) =>
                    nodes.map((n) =>
                      n.id === nodeId
                        ? {
                          ...n,
                          data: {
                            ...n.data,
                            processingStatus: 'completed',
                            processingMessage: ocrResult.success
                              ? `Image uploaded (${ocrResult.metadata?.wordCount || 0} words extracted)`
                              : 'Image uploaded',
                            ocrText: ocrResult.extractedText || '',
                          },
                        }
                        : n
                    )
                  )
                } catch (ocrError) {
                  console.warn('OCR processing failed (non-blocking):', ocrError)
                  setNodes((nodes) =>
                    nodes.map((n) =>
                      n.id === nodeId
                        ? {
                          ...n,
                          data: {
                            ...n.data,
                            processingStatus: 'completed',
                            processingMessage: 'Image uploaded',
                          },
                        }
                        : n
                    )
                  )
                }
              }, 3000) // Wait 3 seconds for canvas sync
            } catch (uploadError) {
              console.error('Background upload failed:', uploadError)
              setNodes((nodes) =>
                nodes.map((n) =>
                  n.id === nodeId
                    ? {
                      ...n,
                      data: {
                        ...n.data,
                        uploadStatus: 'failed',
                        processingStatus: 'failed',
                        processingMessage: 'Upload failed',
                      },
                    }
                    : n
                )
              )
            }
          })()
      } catch (error) {
        console.error('Failed to upload image:', error)
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred'
        console.error('Error details:', {
          error,
          errorMessage,
          file: file?.name,
          fileType: file?.type,
          fileSize: file?.size,
        })
        alert(`Unable to upload image: ${errorMessage}. Please try again.`)
        setIsMenuOpen(true)
      } finally {
        // Reset file input
        if (fileInputRef.current) {
          fileInputRef.current.value = ''
        }
      }
    },
    [
      reactFlowInstance,
      canvasId,
      userId,
      setNodes,
      recordEvent,
      debouncedSave,
      getNextZIndex,
    ]
  )

  const handleStartImageUpload = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  // Store React Flow instance globally for context aggregation
  useEffect(() => {
    window.reactFlowInstance = reactFlowInstance
    console.log('✅ React Flow instance stored globally')

    return () => {
      delete window.reactFlowInstance
    }
  }, [reactFlowInstance])

  useEffect(() => {
    const handleRequestSave = (event?: Event) => {
      // CRITICAL: Force IMMEDIATE save, not debounced
      // This is used when we need to ensure data is in DB before background jobs run
      // If event includes nodes, use them to avoid race conditions with state updates
      const customEvent = event as CustomEvent<{ nodes?: Node[] }> | undefined;
      const nodesOverride = customEvent?.detail?.nodes;
      void saveCanvas(nodesOverride)
    }
    window.addEventListener('flowsurf:request-save', handleRequestSave)

    const handleManualEdgeUpdate = (event: CustomEvent) => {
      const { fromNodeId, toNodeId, edges: newEdges } = event.detail
      console.log('🔗 [CanvasEditor] Received manual edge update:', { fromNodeId, toNodeId, edgesCount: newEdges?.length })

      // Update the edges in React Flow
      if (newEdges) {
        setEdges(newEdges)
        debouncedSave()
        void recordEvent('edge_manual_update', {
          fromNodeId,
          toNodeId,
          edgeCount: newEdges.length
        })
      }
    }

    const handleForceSaveCanvas = () => {
      console.log('🔗 [CanvasEditor] Force save triggered')
      debouncedSave()
    }

    const handleCreateNode = (event: CustomEvent) => {
      const detail = event.detail;
      let newNode: Node;
      let forceSave = false;

      // Support both direct Node object and { node: Node, forceSave: boolean } format
      if (detail && 'id' in detail && 'type' in detail) {
        newNode = detail as Node;
      } else if (detail && 'node' in detail) {
        newNode = detail.node as Node;
        forceSave = !!detail.forceSave;
      } else {
        console.error('❌ [CanvasEditor] Invalid createNode event detail:', detail);
        return;
      }

      console.log('🆕 [CanvasEditor] Creating new node from event:', { nodeId: newNode.id, forceSave });

      // Manually update ref to ensure immediate save works
      // Remove node if it already exists (shouldn't happen for new nodes, but ensures it's on top)
      const filteredNodes = nodesRef.current.filter(n => n.id !== newNode.id);
      const nextNodes = [...filteredNodes, newNode]; // Always add new node at the end (top z-index)
      nodesRef.current = nextNodes;
      setNodes(nextNodes);

      // ALWAYS use immediate save for node creation to prevent race conditions
      // Cancel any pending debounced save
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      // Force immediate save with the new nodes to avoid race condition
      void saveCanvas(nextNodes, edgesRef.current);

      void recordEvent('node_added', {
        nodeId: newNode.id,
        nodeType: newNode.type,
        label: newNode.data?.label || 'New Node',
      });
    };

    const handleCreateEdge = (event: CustomEvent) => {
      const detail = event.detail;
      let newEdge: Edge;
      let forceSave = false;

      // Support both direct Edge object and { edge: Edge, forceSave: boolean } format
      if (detail && 'id' in detail && 'source' in detail) {
        newEdge = detail as Edge;
      } else if (detail && 'edge' in detail) {
        newEdge = detail.edge as Edge;
        forceSave = !!detail.forceSave;
      } else {
        // Fallback for simple edge object if check above failed but it looks like an edge
        if (detail && detail.id && detail.source && detail.target) {
          newEdge = detail as Edge;
        } else {
          console.error('❌ [CanvasEditor] Invalid createEdge event detail:', detail);
          return;
        }
      }

      console.log('🔗 [CanvasEditor] Creating new edge from event:', { edgeId: newEdge.id, forceSave });

      // Manually update ref to ensure immediate save works
      const nextEdges = [...edgesRef.current, newEdge];
      edgesRef.current = nextEdges;
      setEdges(nextEdges);

      // ALWAYS use immediate save for edge creation to prevent race conditions
      // Cancel any pending debounced save
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      // Force immediate save with the new edges to avoid race condition
      void saveCanvas(nodesRef.current, nextEdges);

      void recordEvent('edge_added', {
        edgeId: newEdge.id,
        source: newEdge.source,
        target: newEdge.target,
        relationship: newEdge.data?.relationship || 'default',
      });
    };

    const handleUpdateNodeData = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId: string; data: Record<string, unknown> }>).detail;
      if (!detail || !detail.nodeId || !detail.data) return;

      // Update the specific node's data
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === detail.nodeId
            ? { ...node, data: { ...node.data, ...detail.data } }
            : node
        )
      );

      // Trigger debounced save
      debouncedSave();
    };

    window.addEventListener('manual-edge-update', handleManualEdgeUpdate as EventListener)
    window.addEventListener('force-save-canvas', handleForceSaveCanvas)
    window.addEventListener('createNode', handleCreateNode as EventListener)
    window.addEventListener('createEdge', handleCreateEdge as EventListener)
    window.addEventListener('update-node-data', handleUpdateNodeData as EventListener)

    return () => {
      window.removeEventListener('flowsurf:request-save', handleRequestSave)
      window.removeEventListener('manual-edge-update', handleManualEdgeUpdate as EventListener)
      window.removeEventListener('force-save-canvas', handleForceSaveCanvas)
      window.removeEventListener('createNode', handleCreateNode as EventListener)
      window.removeEventListener('createEdge', handleCreateEdge as EventListener)
      window.removeEventListener('update-node-data', handleUpdateNodeData as EventListener)
    }
  }, [debouncedSave, setEdges, setNodes, recordEvent, saveCanvas])

  useEffect(() => {
    setTitle(canvasTitle)
  }, [canvasTitle])

  // Load initial content from database and sync imported canvases
  // ONLY on mount or when canvas ID changes (not when initialContent prop changes)
  useEffect(() => {
    // Prevent reload if we've already loaded content for this canvas
    if (hasLoadedInitialContent.current && canvasId === previousCanvasId.current) {
      console.log('⏭️ Skipping content reload - already loaded for this canvas')
      return
    }

    const loadContent = async () => {
      console.log('📥 Loading initial canvas content...', { canvasId })

      // Load base canvas content
      if (initialContent) {
        try {
          const parsed = JSON.parse(initialContent)
          const baseNodes = parsed.nodes && Array.isArray(parsed.nodes) ? parsed.nodes : []
          const baseEdges = parsed.edges && Array.isArray(parsed.edges) ? parsed.edges : []

          console.log('📦 [CanvasEditor] Loaded node data:', {
            chatDrafts: baseNodes.filter((n: any) => n.type === 'chat').map((n: any) => ({
              id: n.id,
              draft: n.data?.chatInputDraft?.substring(0, 50)
            })),
            pdfPages: baseNodes.filter((n: any) => n.type === 'file').map((n: any) => ({
              id: n.id,
              page: n.data?.currentPage
            })),
            noteContent: baseNodes.filter((n: any) => n.type === 'note').map((n: any) => ({
              id: n.id,
              contentLen: n.data?.noteContent?.length
            }))
          });

          // Migrate old edges that use 'connection' handle ID to new format
          const migratedEdges = baseEdges.map((edge: Edge) => {
            const newEdge = { ...edge }

            // Convert old 'connection' handle to 'connection-right' or 'connection-left'
            if (edge.sourceHandle === 'connection') {
              newEdge.sourceHandle = 'connection-right' // Default to right for old edges
            }
            if (edge.targetHandle === 'connection') {
              newEdge.targetHandle = 'connection-left' // Default to left for old edges
            }

            return newEdge
          })

          // Load imported content
          try {
            const { getAllImportedContent } = await import('@/lib/actions/canvas-imports')
            const importResult = await getAllImportedContent(canvasId, userId)

            if (importResult.success && importResult.nodes && importResult.edges) {
              // Merge base content with imported content
              const allNodes = [...baseNodes, ...importResult.nodes]
              const allEdges = [...migratedEdges, ...importResult.edges]

              setNodes(allNodes)
              setEdges(allEdges)

              console.log('✅ Loaded canvas with imports:', {
                baseNodes: baseNodes.length,
                importedNodes: importResult.nodes.length,
                totalNodes: allNodes.length
              })
            } else {
              // No imports or error, just use base content
              setNodes(baseNodes)
              setEdges(migratedEdges)
              console.log('✅ Loaded canvas content:', parsed)
            }
          } catch (importError) {
            // If import sync fails, still load base content
            console.error('Error syncing imports:', importError)
            setNodes(baseNodes)
            setEdges(migratedEdges)
          }

          // Mark as loaded for this canvas
          hasLoadedInitialContent.current = true
          previousCanvasId.current = canvasId
        } catch (error) {
          console.error('Error parsing initial content:', error)
        }
      } else {
        // No initial content, mark as loaded anyway
        hasLoadedInitialContent.current = true
        previousCanvasId.current = canvasId
      }
    }

    void loadContent()
  }, [canvasId, userId, setNodes, setEdges, initialContent])

  useEffect(() => {
    const uploadNodes = nodes.filter(
      (node) => node.type === 'file' || node.type === 'screenshot'
    )
    const mappedUploads = uploadNodes.flatMap((node) => {
      const data = (node.data || {}) as Record<string, unknown>
      const base = {
        id: `${canvasId}-${node.id}`,
        nodeId: node.id,
        nodeType: node.type ?? null,
        label: (data.label as string) ?? null,
        canvasId,
        userId,
        fileName: (data.fileName as string) ?? null,
        fileType: (data.fileType as string) ?? null,
        fileUrl: (data.fileUrl as string) ?? null,
        previewUrl: (data.previewUrl as string) ?? null,
        processingStatus:
          (data.processingStatus as string) ?? (data.uploadStatus as string) ?? null,
        processingMessage: (data.processingMessage as string) ?? null,
        updatedAt: (data.updatedAt as string) ?? (data.createdAt as string) ?? null,
        width: typeof node.width === 'number' ? node.width : undefined,
        height: typeof node.height === 'number' ? node.height : undefined,
      }

      if (node.type === 'screenshot') {
        const fileUrl = (data.fileUrl as string) ?? null
        if (!fileUrl) {
          return []
        }
        return [
          {
            ...base,
            fileType: (data.fileType as string) || 'image/png',
            fileName: (data.fileName as string) || 'Screenshot.png',
            previewUrl: (data.previewUrl as string) ?? fileUrl,
            fileUrl,
            processingStatus: 'uploaded',
            processingMessage: (data.processingMessage as string) ?? 'Screenshot saved',
          },
        ]
      }

      return [base]
    })
    // mappedUploads computed but not used - can be removed if functionality is not needed
  }, [nodes, canvasId, userId])

  const triggerShareModal = useCallback(async () => {
    try {
      const data = await exportCanvas(reactFlowInstance, canvasId, {
        includeFileContent: false,
        includeResponses: true,
      })
      setCanvasDataForShare(data)
      setIsShareModalOpen(true)
      if (reactFlowInstance && canvasId) {
        // Clear the share request from store
        const shareCanvasId = useCanvasWorkspaceStore.getState().shareCanvasId
        if (shareCanvasId === canvasId) {
          useCanvasWorkspaceStore.getState().clearShareRequest()
        }
      }
    } catch (error) {
      console.error('Error triggering share modal:', error)
    }
  }, [reactFlowInstance, canvasId])

  const handleShareOtherCanvas = useCallback(async (otherCanvasId: string) => {
    try {
      const { getCanvas } = await import('@/lib/actions/canvas')
      const canvas = await getCanvas(otherCanvasId)

      if (!canvas) {
        console.error('Could not find canvas to share:', otherCanvasId)
        return
      }

      // Construct CanvasExport from DB data
      // The content field in DB stores the React Flow data
      const content = canvas.content as any || { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }

      const metadata: CanvasMetadata = {
        version: CANVAS_EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        canvasId: otherCanvasId,
        canvasName: canvas.title,
        description: 'Exported canvas',
      }

      const exportData: CanvasExport = {
        metadata,
        nodes: content.nodes || [],
        edges: content.edges || [],
        viewport: content.viewport || { x: 0, y: 0, zoom: 1 },
      }

      setCanvasDataForShare(exportData)
      setIsShareModalOpen(true)
    } catch (error) {
      console.error('Error sharing other canvas:', error)
    }
  }, [])

  useEffect(() => {
    if (shareCanvasId) {
      if (shareCanvasId === canvasId) {
        void triggerShareModal()
      } else {
        void handleShareOtherCanvas(shareCanvasId)
      }
      clearShareRequest()
    }
  }, [shareCanvasId, canvasId, triggerShareModal, handleShareOtherCanvas, clearShareRequest])

  useEffect(() => {
    if (libraryCanvasId === canvasId) {
      setShowLibraryModal(true)
      clearLibraryRequest()
    }
  }, [libraryCanvasId, canvasId, clearLibraryRequest])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const handler = (event: Event) => {
      debouncedSave()
      const detail = (event as CustomEvent<{ reason?: string; nodeId?: string; newNodeId?: string; nodeType?: string }>).detail
      if (!detail) return

      if (detail.reason === 'duplicate' && detail.nodeId) {
        void recordEvent('node_duplicated', {
          sourceNodeId: detail.nodeId,
          newNodeId: detail.newNodeId,
          nodeType: detail.nodeType,
        })
      } else if (detail.reason === 'delete' && detail.nodeId) {
        void recordEvent('node_deleted', {
          nodeId: detail.nodeId,
          nodeType: detail.nodeType,
        })
      }
    }

    window.addEventListener('canvas:nodes-mutated', handler as EventListener)
    return () => {
      window.removeEventListener('canvas:nodes-mutated', handler as EventListener)
    }
  }, [debouncedSave, recordEvent])

  // Clean up chat selection when nodes are deleted
  useEffect(() => {
    const handleNodeDeleted = (event: Event) => {
      const customEvent = event as CustomEvent<{ nodeId: string; reason: string; nodeType?: string }>
      const { nodeId, reason, nodeType } = customEvent.detail || {}

      if (reason === 'delete' && nodeId && nodeType === 'chat' && selectedChatNodeIds.has(nodeId)) {
        deselectChatNode(nodeId)
      }
    }

    window.addEventListener('canvas:nodes-mutated', handleNodeDeleted as EventListener)

    // Also check for any deleted nodes in selection (handles edge cases)
    const deletedChatNodeIds = Array.from(selectedChatNodeIds).filter(
      nodeId => !nodes.find(n => n.id === nodeId)
    )
    if (deletedChatNodeIds.length > 0) {
      deletedChatNodeIds.forEach(nodeId => deselectChatNode(nodeId))
    }

    return () => {
      window.removeEventListener('canvas:nodes-mutated', handleNodeDeleted as EventListener)
    }
  }, [nodes, selectedChatNodeIds, deselectChatNode])

  // Handle deletion of selected nodes
  const handleDeleteSelectedNodes = useCallback(() => {
    const selectedNodes = nodes.filter((n) => n.selected)

    if (selectedNodes.length === 0) return

    // Show confirmation modal for bulk delete (more than 5 nodes)
    if (selectedNodes.length > 5) {
      setShowDeleteModal(true)
      return
    }

    // Cancel any pending debounced saves to prevent race conditions
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
      saveTimeoutRef.current = null
    }

    // Delete all selected nodes (no confirmation for <=5 nodes)
    const selectedNodeIds = selectedNodes.map((n) => n.id)

    // Clean up chat selection for deleted chat nodes
    selectedNodeIds.forEach(nodeId => {
      const node = selectedNodes.find(n => n.id === nodeId)
      if (node && node.type === 'chat' && selectedChatNodeIds.has(nodeId)) {
        deselectChatNode(nodeId)
      }
    })

    setNodes((nds) => nds.filter((n) => !n.selected))
    setEdges((eds) => eds.filter((e) =>
      !selectedNodeIds.includes(e.source) && !selectedNodeIds.includes(e.target)
    ))

    // Record bulk delete event
    void recordEvent('nodes_bulk_deleted', {
      count: selectedNodes.length,
      nodeIds: selectedNodeIds,
    })

    addToHistory('delete')
    setSelectedNodesCount(0)
    void saveCanvas() // Save immediately to database
  }, [nodes, setNodes, setEdges, recordEvent, saveCanvas, addToHistory, selectedChatNodeIds, deselectChatNode])

  // Confirm delete from modal
  const confirmDelete = useCallback(() => {
    const selectedNodes = nodes.filter((n) => n.selected)
    const selectedNodeIds = selectedNodes.map((n) => n.id)

    // Cancel any pending debounced saves to prevent race conditions
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
      saveTimeoutRef.current = null
    }

    // Clean up chat selection for deleted chat nodes
    selectedNodeIds.forEach(nodeId => {
      const node = selectedNodes.find(n => n.id === nodeId)
      if (node && node.type === 'chat' && selectedChatNodeIds.has(nodeId)) {
        deselectChatNode(nodeId)
      }
    })

    setNodes((nds) => nds.filter((n) => !n.selected))
    setEdges((eds) => eds.filter((e) =>
      !selectedNodeIds.includes(e.source) && !selectedNodeIds.includes(e.target)
    ))

    void recordEvent('nodes_bulk_deleted', {
      count: selectedNodes.length,
      nodeIds: selectedNodeIds,
    })

    addToHistory('delete')
    setSelectedNodesCount(0)
    setShowDeleteModal(false)
    void saveCanvas() // Save immediately to database
  }, [nodes, setNodes, setEdges, recordEvent, saveCanvas, addToHistory, selectedChatNodeIds, deselectChatNode])

  // Keyboard event handlers for spacebar panning and multi-select actions
  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      // Check if user is typing in an input field
      const target = e.target as HTMLElement
      const isInputField = target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable

      // Detect Mac vs Windows/Linux for Ctrl/Cmd key
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0
      const ctrlKey = isMac ? e.metaKey : e.ctrlKey

      // Copy (Ctrl+C / Cmd+C)
      if (ctrlKey && e.key === 'c' && !isInputField && selectedNodesCount > 0) {
        e.preventDefault()
        copyNodes()
        return
      }

      // Cut (Ctrl+X / Cmd+X)
      if (ctrlKey && e.key === 'x' && !isInputField && selectedNodesCount > 0) {
        e.preventDefault()
        cutNodes()
        return
      }

      // Paste (Ctrl+V / Cmd+V)
      if (ctrlKey && e.key === 'v' && !isInputField) {
        e.preventDefault()
        pasteNodes()
        return
      }

      // Enable panning when spacebar is pressed (but not in input fields)
      if (e.code === 'Space' && !e.repeat && !isInputField) {
        e.preventDefault()
        setIsPanningWithSpace(true)
        if (canvasWrapperRef.current) {
          canvasWrapperRef.current.style.cursor = 'grab'
        }
      }

      // Delete selected nodes (but not in input fields)
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodesCount > 0 && !isInputField) {
        e.preventDefault()
        handleDeleteSelectedNodes()
      }

      // Clear selection with Escape
      if (e.key === 'Escape' && selectedNodesCount > 0 && !isInputField) {
        e.preventDefault()
        setNodes((nds) => nds.map((n) => ({ ...n, selected: false })))
        setSelectedNodesCount(0)
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        setIsPanningWithSpace(false)
        if (canvasWrapperRef.current) {
          canvasWrapperRef.current.style.cursor = 'default'
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      if (canvasWrapperRef.current) {
        canvasWrapperRef.current.style.cursor = 'default'
      }
    }
  }, [selectedNodesCount, setNodes, handleDeleteSelectedNodes, copyNodes, cutNodes, pasteNodes])

  // Handle cursor change for text tool
  useEffect(() => {
    if (canvasWrapperRef.current) {
      if (isTextToolActive) {
        // Create a custom crosshair cursor like Adobe Illustrator
        const createCrosshairCursor = () => {
          // Create an SVG string for a better crosshair
          const svgString = `
            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
              <line x1="16" y1="6" x2="16" y2="26" stroke="#000" stroke-width="2"/>
              <line x1="6" y1="16" x2="26" y2="16" stroke="#000" stroke-width="2"/>
              <circle cx="16" cy="16" r="2" fill="#000"/>
            </svg>
          `;

          // Convert SVG to data URL
          const encodedSvg = encodeURIComponent(svgString);
          const cursorUrl = `url("data:image/svg+xml,${encodedSvg}") 16 16, crosshair`;

          return cursorUrl;
        };

        canvasWrapperRef.current.style.cursor = createCrosshairCursor();
        console.log('Text tool active - cursor set to custom crosshair');
      } else if (!isPanningWithSpace) {
        canvasWrapperRef.current.style.cursor = 'default'
      }
    }
  }, [isTextToolActive, isPanningWithSpace])

  // Connection validation function
  const isValidConnection = useCallback(
    (connection: Connection) => {
      console.log('🔍 Validating connection:', {
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle,
        targetHandle: connection.targetHandle,
        sourceNode: nodes.find(n => n.id === connection.source),
        targetNode: nodes.find(n => n.id === connection.target)
      })

      // Prevent self-connections
      if (connection.source === connection.target) {
        return false
      }

      // Allow all other connections
      return true
    },
    [nodes]
  )

  const restoreBookmarkNode = useCallback(
    (bookmark: BookmarkDragData, position: { x: number; y: number }) => {
      const metadata = bookmark.metadata
      if (!metadata || metadata.kind !== 'node' || !metadata.nodeSnapshot) {
        return false
      }

      const snapshot = metadata.nodeSnapshot

      // Check if a node with this bookmarkId already exists in the canvas
      // This catches cases where the bookmark was already imported
      const existingNodeWithBookmark = nodes.find(
        (node) => {
          const nodeData = node.data as Record<string, unknown>
          return nodeData?.bookmarkId === bookmark.id
        }
      )
      if (existingNodeWithBookmark) {
        console.log('Bookmark already exists in canvas (by bookmarkId), skipping import:', {
          bookmarkId: bookmark.id,
          existingNodeId: existingNodeWithBookmark.id
        })
        alert('This bookmark is already present in the canvas.')
        return false
      }

      // Also check if the original node (by node_id) already exists in the canvas
      // This prevents importing a bookmark of a node that's already present
      if (bookmark.nodeId) {
        const existingOriginalNode = nodes.find((node) => node.id === bookmark.nodeId)
        if (existingOriginalNode) {
          console.log('Original node already exists in canvas, skipping bookmark import:', {
            bookmarkId: bookmark.id,
            originalNodeId: bookmark.nodeId,
            existingNodeId: existingOriginalNode.id
          })
          alert('This node is already present in the canvas.')
          return false
        }
      }

      // Additional check: if the bookmark has nodeSnapshot with originalNodeId, check that too
      const originalNodeId = snapshot?.extras?.originalNodeId
      if (typeof originalNodeId === 'string' && originalNodeId) {
        const existingByOriginalId = nodes.find((node) => node.id === originalNodeId)
        if (existingByOriginalId) {
          console.log('Node with original ID already exists, skipping bookmark import:', {
            bookmarkId: bookmark.id,
            originalNodeId: originalNodeId
          })
          alert('This node is already present in the canvas.')
          return false
        }
      }
      const noteLikeSnapshot = isNoteLikeType(snapshot.nodeType)
      const snapshotWidth =
        typeof snapshot.dimensions?.width === 'number'
          ? snapshot.dimensions.width
          : typeof snapshot.dataDimensions?.width === 'number'
            ? snapshot.dataDimensions.width
            : undefined
      const snapshotHeight =
        typeof snapshot.dimensions?.height === 'number'
          ? snapshot.dimensions.height
          : typeof snapshot.dataDimensions?.height === 'number'
            ? snapshot.dataDimensions.height
            : undefined

      const resolvedWidth = noteLikeSnapshot
        ? NOTE_BOOKMARK_DEFAULT_WIDTH
        : typeof snapshotWidth === 'number'
          ? snapshotWidth
          : 360
      const resolvedHeight = noteLikeSnapshot
        ? NOTE_BOOKMARK_DEFAULT_HEIGHT
        : typeof snapshotHeight === 'number'
          ? snapshotHeight
          : 240

      const nodeData = JSON.parse(
        JSON.stringify(snapshot.data ?? {})
      ) as Record<string, unknown>

      delete nodeData.bookmarkId
      delete nodeData.id
      delete (nodeData as Record<string, unknown>)._isImported
      delete (nodeData as Record<string, unknown>)._sourceCanvasId
      delete (nodeData as Record<string, unknown>)._sourceCanvasTitle

      nodeData.canvasId = canvasId
      nodeData.userId = userId
      nodeData.nodeType = snapshot.nodeType
      nodeData.bookmarkId = bookmark.id
      nodeData.restoredFromBookmark = true
      nodeData.restoredAt = new Date().toISOString()
      nodeData.zIndex = getNextZIndex() // Assign highest z-index to ensure new node appears on top

      if (
        typeof nodeData.label !== 'string' ||
        (typeof nodeData.label === 'string' && nodeData.label.trim().length === 0)
      ) {
        nodeData.label = bookmark.title ?? snapshot.nodeType
      }

      if (noteLikeSnapshot) {
        nodeData.noteDimensions = {
          width: NOTE_BOOKMARK_DEFAULT_WIDTH,
          height: NOTE_BOOKMARK_DEFAULT_HEIGHT,
        }
      }

      const finalWidth = resolvedWidth
      const finalHeight = resolvedHeight

      if (
        noteLikeSnapshot &&
        !nodeData.notePlainText &&
        typeof bookmark.content === 'string'
      ) {
        nodeData.notePlainText = bookmark.content
      }

      const newNodeId = nanoid()
      const newNode: Node = {
        id: newNodeId,
        type: snapshot.reactFlowType,
        data: nodeData,
        position: {
          x: position.x - finalWidth / 2,
          y: position.y - finalHeight / 2,
        },
        connectable: true,
        draggable: true,
        selected: true,
        ...(typeof finalWidth === 'number' ? { width: finalWidth } : {}),
        ...(typeof finalHeight === 'number' ? { height: finalHeight } : {}),
      }

      setNodes((nodes) => [
        ...nodes.map((existing) => ({ ...existing, selected: false })),
        newNode,
      ])
      debouncedSave()
      void recordEvent('bookmark_dropped', {
        bookmarkId: bookmark.id,
        nodeId: newNodeId,
        nodeType: snapshot.nodeType,
        kind: metadata.kind,
      })
      return true
    },
    [canvasId, debouncedSave, nodes, recordEvent, setNodes, userId, getNextZIndex]
  )

  const handleBookmarkDrop = useCallback(
    (bookmark: BookmarkDragData, position: { x: number; y: number }) => {
      if (!bookmark || typeof bookmark.content !== 'string') {
        return
      }

      // Check if a node with this bookmarkId already exists in the canvas
      const existingNodeWithBookmark = nodes.find(
        (node) => (node.data as Record<string, unknown>)?.bookmarkId === bookmark.id
      )
      if (existingNodeWithBookmark) {
        console.log('Bookmark already exists in canvas (by bookmarkId), skipping import:', bookmark.id)
        alert('This bookmark is already present in the canvas.')
        return
      }

      // Also check if the original node (by node_id) already exists in the canvas
      // This prevents importing a bookmark of a node that's already present
      if (bookmark.nodeId) {
        const existingOriginalNode = nodes.find((node) => node.id === bookmark.nodeId)
        if (existingOriginalNode) {
          console.log('Original node already exists in canvas, skipping bookmark import:', bookmark.nodeId)
          alert('This node is already present in the canvas.')
          return
        }
      }

      const restored = restoreBookmarkNode(bookmark, position)
      if (restored) {
        return
      }

      const plain = bookmark.content.trim()
      if (!plain) {
        return
      }
      const idealWidth = NOTE_BOOKMARK_DEFAULT_WIDTH
      const idealHeight = NOTE_BOOKMARK_DEFAULT_HEIGHT
      const restoredAt = new Date().toISOString()
      const nodePosition = {
        x: position.x - idealWidth / 2,
        y: position.y - idealHeight / 2,
      }

      const newNode: Node = {
        id: `bookmark-${bookmark.id}-${Date.now()}`,
        type: 'note',
        data: {
          label: bookmark.title ?? 'Bookmark',
          canvasId,
          userId,
          nodeType: 'note',
          noteContent: plain,
          notePlainText: plain,
          noteDimensions: { width: idealWidth, height: idealHeight },
          bookmarkId: bookmark.id,
          sourceNodeType: bookmark.nodeType ?? 'unknown',
          restoredFromBookmark: true,
          restoredAt,
          zIndex: getNextZIndex(), // Assign highest z-index to ensure new node appears on top
        },
        position: nodePosition,
        connectable: true,
        draggable: true,
        selected: true,
        width: idealWidth,
        height: idealHeight,
      }

      setNodes((nodes) => {
        // Deselect all existing nodes and add new node as selected
        const deseasedNodes = nodes.map(n => ({ ...n, selected: false }));
        return [...deseasedNodes, newNode]; // Add to end (top z-index)
      })
      // Close toolbar after dropping bookmark as node
      setIsMenuOpen(false)
      debouncedSave()
      void recordEvent('bookmark_dropped', {
        bookmarkId: bookmark.id,
        nodeId: newNode.id,
        kind: bookmark.metadata?.kind ?? 'text-selection',
      })
    },
    [canvasId, debouncedSave, nodes, recordEvent, restoreBookmarkNode, setNodes, userId, getNextZIndex, setIsMenuOpen]
  )

  // Handle new connections between nodes
  const onConnect = useCallback(
    (params: Connection) => {
      console.log('🔗 Connection attempt:', {
        source: params.source,
        target: params.target,
        sourceHandle: params.sourceHandle,
        targetHandle: params.targetHandle,
        sourceNode: nodes.find(n => n.id === params.source),
        targetNode: nodes.find(n => n.id === params.target),
        allNodes: nodes.map(n => ({ id: n.id, type: n.type, connectable: n.connectable }))
      })

      setEdges((eds) => {
        const newEdges = addEdge(params, eds)
        // Update edgesRef immediately to ensure save has latest edges
        edgesRef.current = newEdges
        return newEdges
      })
      debouncedSave()
      void recordEvent('edge_added', {
        sourceNodeId: params.source,
        targetNodeId: params.target,
      })

      // Dispatch event to notify nodes about edge changes
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('reactflow-edge-change'))
      }
    },
    [setEdges, debouncedSave, nodes, recordEvent]
  )

  // Handle connection start - track which node and handle we're connecting from
  const onConnectStart = useCallback(
    (event: React.MouseEvent | React.TouchEvent, { nodeId, handleId }: { nodeId: string | null; handleId?: string | null }) => {
      setIsConnecting(true)
      if (nodeId) {
        setConnectingNodeId(nodeId)
        setConnectingHandleId(handleId || null)
        console.log('🔗 Connection started from:', {
          nodeId,
          handleId,
          node: nodes.find(n => n.id === nodeId),
          eventType: event.type,
          target: event.target
        })
      }
    },
    [nodes]
  )

  // Handle connection end - check if dropped on a node body
  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent) => {
      setIsConnecting(false)
      const sourceNodeId = connectingNodeId
      const sourceHandleId = connectingHandleId

      setConnectingNodeId(null)
      setConnectingHandleId(null)

      if (!sourceNodeId) return

      // Get the mouse/touch position
      const clientX = 'touches' in event ? event.touches[0].clientX : event.clientX
      const clientY = 'touches' in event ? event.touches[0].clientY : event.clientY

      // Convert screen coordinates to flow coordinates
      const flowPosition = reactFlowInstance.screenToFlowPosition({ x: clientX, y: clientY })

      // Find the target node at the drop position
      const targetNode = nodes.find((node) => {
        if (node.id === sourceNodeId) return false // Can't connect to self

        // Get node dimensions based on node type
        let nodeWidth = 300 // Default width
        let nodeHeight = 120 // Default height

        if (node.type === 'chat') {
          nodeWidth = 600
          nodeHeight = 700
        } else if (node.type === 'file') {
          nodeWidth = 600
          nodeHeight = 400 // Approximate for file nodes
        }

        return (
          flowPosition.x >= node.position.x &&
          flowPosition.x <= node.position.x + nodeWidth &&
          flowPosition.y >= node.position.y &&
          flowPosition.y <= node.position.y + nodeHeight
        )
      })

      console.log('🔗 Connection end attempt:', {
        sourceNodeId,
        sourceHandleId,
        flowPosition,
        targetNode: targetNode ? { id: targetNode.id, type: targetNode.type, connectable: targetNode.connectable } : null,
        allNodes: nodes.map(n => ({ id: n.id, type: n.type, connectable: n.connectable, position: n.position }))
      })

      if (targetNode) {
        // Create a new edge between the source and target nodes
        // Using default bezier curves for smooth, continuous, unbroken lines
        // Use the actual handle IDs that were being dragged from

        // Determine target handle based on drop position relative to target node center
        // If dropped on left half, connect to left handle; if right half, connect to right handle
        const targetNodeCenterX = targetNode.position.x + (targetNode.width || 300) / 2
        const targetHandle = flowPosition.x < targetNodeCenterX ? 'connection-left' : 'connection-right'

        const newEdge = {
          id: `e-${sourceNodeId}-${targetNode.id}-${Date.now()}`,
          source: sourceNodeId,
          sourceHandle: sourceHandleId || 'connection-right', // Use actual source handle or default to right
          target: targetNode.id,
          targetHandle: targetHandle,
          // Using default bezier for smooth continuous curves
          // No 'type' specified = default smooth bezier
        }

        setEdges((eds) => {
          const newEdges = addEdge(newEdge, eds)
          // Update edgesRef immediately to ensure save has latest edges
          edgesRef.current = newEdges
          return newEdges
        })
        debouncedSave()
        void recordEvent('edge_added', {
          sourceNodeId: sourceNodeId,
          targetNodeId: targetNode.id,
        })
      }
    },
    [connectingNodeId, connectingHandleId, nodes, reactFlowInstance, setEdges, debouncedSave, recordEvent]
  )

  const reuseUploadAsNode = useCallback(
    (payload: UploadDragPayload, dropPosition: XYPosition) => {
      if (!payload) {
        return
      }

      const newNodeId = nanoid()

      setNodes((existingNodes) => {
        const sourceNode = payload.nodeId
          ? existingNodes.find((node) => node.id === payload.nodeId)
          : undefined

        const widthFromPayload = typeof payload.width === 'number' ? payload.width : undefined
        const heightFromPayload = typeof payload.height === 'number' ? payload.height : undefined

        const sourceWidth = typeof sourceNode?.width === 'number' ? sourceNode.width : undefined
        const sourceHeight = typeof sourceNode?.height === 'number' ? sourceNode.height : undefined

        const finalWidth = widthFromPayload ?? sourceWidth
        const finalHeight = heightFromPayload ?? sourceHeight

        const widthForPosition = typeof finalWidth === 'number' ? finalWidth : 360
        const heightForPosition = typeof finalHeight === 'number' ? finalHeight : 240

        const candidateType = (sourceNode?.type ?? payload.nodeType ?? 'file') as string
        const resolvedType = candidateType === 'screenshot' ? 'screenshot' : 'file'

        const baseData = (sourceNode?.data as Record<string, unknown>) ?? {}
        const newNodeData: Record<string, unknown> = {
          ...baseData,
          label:
            payload.label ??
            (baseData.label as string | undefined) ??
            payload.fileName ??
            (resolvedType === 'screenshot' ? 'Screenshot' : 'File node'),
          canvasId,
          userId,
          nodeType: resolvedType,
          fileName:
            payload.fileName ??
            (baseData.fileName as string | undefined) ??
            null,
          fileType:
            payload.fileType ??
            (baseData.fileType as string | undefined) ??
            null,
          fileUrl:
            payload.fileUrl ??
            (baseData.fileUrl as string | undefined) ??
            null,
          previewUrl:
            payload.previewUrl ??
            (baseData.previewUrl as string | undefined) ??
            null,
          processingStatus:
            payload.processingStatus ??
            (baseData.processingStatus as string | undefined) ??
            (payload.fileUrl || payload.previewUrl ? 'uploaded' : undefined),
          processingMessage:
            payload.processingMessage ??
            (baseData.processingMessage as string | undefined) ??
            undefined,
        }

        delete newNodeData._isImported
        delete newNodeData._sourceCanvasId
        delete newNodeData._importedAt
        newNodeData.zIndex = getNextZIndex() // Assign highest z-index to ensure new node appears on top

        const updatedNodes = existingNodes.map((node) => ({
          ...node,
          selected: false,
        }))

        const newNode: Node = {
          id: newNodeId,
          type: resolvedType,
          data: newNodeData,
          position: {
            x: dropPosition.x - widthForPosition / 2,
            y: dropPosition.y - heightForPosition / 2,
          },
          ...(typeof finalWidth === 'number' ? { width: finalWidth } : {}),
          ...(typeof finalHeight === 'number' ? { height: finalHeight } : {}),
          connectable: sourceNode?.connectable ?? true,
          draggable: true,
          selected: true,
        }

        return [...updatedNodes, newNode]
      })

      // Close toolbar after reusing upload as node
      setIsMenuOpen(false)
      debouncedSave()
      void recordEvent('upload_reused', {
        uploadId: payload.id ?? payload.nodeId,
        fileName: payload.fileName,
        fileType: payload.fileType,
        dropPosition,
      })
    },
    [canvasId, userId, debouncedSave, recordEvent, setNodes, getNextZIndex, setIsMenuOpen]
  )

  const handleFlowDrop = useCallback(
    async (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      const dropPosition = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      })

      const uploadPayload = event.dataTransfer.getData('application/x-canvas-upload')
      if (uploadPayload) {
        try {
          const parsedPayload = JSON.parse(uploadPayload) as UploadDragPayload
          reuseUploadAsNode(parsedPayload, dropPosition)
        } catch (error) {
          console.error('Failed to reuse upload via drag-and-drop:', error)
        }
        return
      }

      const bookmarkData = event.dataTransfer.getData('application/x-bookmark')
      if (bookmarkData) {
        try {
          const parsed = JSON.parse(bookmarkData) as BookmarkDragData
          handleBookmarkDrop(parsed, dropPosition)
        } catch (error) {
          console.error('Failed to parse bookmark payload:', error)
        }
        return
      }

      const flowId = event.dataTransfer.getData('application/x-flow-id')
      if (!flowId) {
        return
      }

      if (flowId === canvasId) {
        console.warn('Cannot import a canvas into itself.')
        return
      }

      try {
        // Fetch canvas details to get the title
        const { getCanvas } = await import('@/lib/actions/canvas')
        const sourceCanvas = await getCanvas(flowId)

        if (!sourceCanvas) {
          console.error('Could not find source canvas for import')
          return
        }

        const newNode: Node = {
          id: nanoid(),
          type: 'canvas',
          position: dropPosition,
          data: {
            label: sourceCanvas.title || 'Untitled Canvas',
            canvasId,
            userId,
            nodeType: 'canvas',
            canvasLink: flowId,
            zIndex: getNextZIndex(), // Assign highest z-index to ensure new node appears on top
          },
        }

        setNodes((nds) => {
          // Deselect all existing nodes and add new node as selected
          const deselectedNodes = nds.map(n => ({ ...n, selected: false }));
          return [...deselectedNodes, newNode]; // Add to end (top z-index)
        })
        void recordEvent('node_added', {
          nodeId: newNode.id,
          nodeType: 'canvas',
          label: sourceCanvas.title,
        })
        debouncedSave()
      } catch (error) {
        console.error('Failed to create canvas node from drop:', error)
      }


    },
    [canvasId, userId, debouncedSave, handleBookmarkDrop, reactFlowInstance, recordEvent, reuseUploadAsNode, setEdges, setNodes, getNextZIndex]
  )

  // Add new node
  // NOTE: Different node types use specialized components
  // Nodes can connect bidirectionally without input/output restrictions
  const addNode = useCallback((type: string) => {
    // Map semantic types to React Flow node types
    const nodeTypeMap: Record<string, string> = {
      file: 'file',
      chat: 'chat',
      screenshot: 'screenshot',
      note: 'note',
      text: 'text',
      page: 'default',
    }
    const nodeType = nodeTypeMap[type] || 'default'

    // Node labels based on type
    const nodeLabels: Record<string, string> = {
      file: 'File Node',
      chat: 'Chat Node',
      screenshot: 'Screenshot Node',
      note: 'Note Node',
      text: 'Text Node',
      page: 'Page Node',
      default: 'New Node',
    }

    const label = nodeLabels[type] || 'New Node'

    // Calculate center position based on current viewport
    let position = { x: Math.random() * 400 + 100, y: Math.random() * 300 + 100 }

    if (typeof window !== 'undefined' && reactFlowInstance) {
      // Get the center of the window
      const centerX = window.innerWidth / 2
      const centerY = window.innerHeight / 2

      // Convert screen center to flow position
      const flowCenter = reactFlowInstance.screenToFlowPosition({ x: centerX, y: centerY })

      // Offset slightly so it's centered (assuming average node size ~300x200)
      // Add a small random offset so multiple nodes don't stack perfectly on top of each other
      const randomOffset = Math.random() * 20 - 10
      position = {
        x: flowCenter.x - 150 + randomOffset,
        y: flowCenter.y - 100 + randomOffset
      }
    }

    const nodeId = getNextNodeId(type)
    const newNode: Node = {
      id: `${Date.now()}`,
      type: nodeType, // 'file' for file nodes, 'default' for others
      data: {
        label: `${label} #${nodeId}`, // Add node number to label
        canvasId, // Pass canvas ID for file storage and relational tracking
        userId, // Pass user ID for ownership tracking
        nodeType: type, // Store the semantic node type (file, chat, etc.)
        nodeId, // Sequential node ID for voice commands (per type)
        // Initialize messages array for chat nodes
        ...(type === 'chat' && { messages: [] }),
        zIndex: getNextZIndex(), // Assign highest z-index to ensure new node appears on top
      },
      position,
      // CRITICAL: Set isConnectable to true for all new nodes
      connectable: true,
      selected: true, // Auto-select new node
    }
    // Auto-select new node and deselect all others (triggers onSelectionChange -> highest z-index)
    setNodes((nds) => {
      // Remove if already exists (shouldn't happen, but ensures correct z-index)
      const filtered = nds.filter(n => n.id !== newNode.id);
      // Deselect all existing nodes and add new node as selected
      const deseasedNodes = filtered.map(n => ({ ...n, selected: false }));
      return [...deseasedNodes, newNode]; // Add to end (top z-index)
    })
    // Close toolbar after adding node
    setIsMenuOpen(false)
    void recordEvent('node_added', {
      nodeId: newNode.id,
      nodeType: nodeType,
      label,
    })
    debouncedSave()
  }, [setNodes, debouncedSave, canvasId, userId, recordEvent, reactFlowInstance, getNextZIndex, getNextNodeId, setIsMenuOpen])

  // Add text node at specific position (for click-to-place text tool)
  const addTextNodeAtPosition = useCallback((position: XYPosition) => {
    const nodeId = getNextNodeId('text')
    const newNode: Node = {
      id: `${Date.now()}`,
      type: 'text',
      data: {
        label: `Text #${nodeId}`,
        canvasId, // Pass canvas ID for file storage and relational tracking
        userId, // Pass user ID for ownership tracking
        nodeType: 'text', // Store the semantic node type
        nodeId, // Sequential node ID for voice commands (per type)
        text: 'Click to edit',
        zIndex: getNextZIndex(), // Assign highest z-index to ensure new node appears on top
        // Don't set default color - let TextNode handle it dynamically based on theme
      },
      position,
      connectable: true,
      selected: true, // Auto-select new node
    }
    // Auto-select new node and deselect all others (triggers onSelectionChange -> highest z-index)
    setNodes((nds) => {
      // Remove if already exists (shouldn't happen, but ensures correct z-index)
      const filtered = nds.filter(n => n.id !== newNode.id);
      // Deselect all existing nodes and add new node as selected
      const deseasedNodes = filtered.map(n => ({ ...n, selected: false }));
      return [...deseasedNodes, newNode]; // Add to end (top z-index)
    })
    // Close toolbar after adding text node
    setIsMenuOpen(false)
    void recordEvent('node_added', {
      nodeId: newNode.id,
      nodeType: 'text',
      label: 'Text',
    })
    debouncedSave()
  }, [setNodes, debouncedSave, canvasId, userId, recordEvent, getNextZIndex, getNextNodeId, setIsMenuOpen])

  // Handle node drag start
  // Node drag handlers
  const onNodeDragStart = useCallback((_event: React.MouseEvent, _node: Node) => {
    // Node drag started
  }, [])

  const onNodeDrag = useCallback((_event: React.MouseEvent, _node: Node) => {
    // Node is being dragged
  }, [])

  const onNodeDragStop = useCallback((_event: React.MouseEvent, _node: Node) => {
    // Node drag stopped - save changes
    debouncedSave()
  }, [debouncedSave])

  // Handle node changes (triggers auto-save)
  const handleNodesChange = useCallback((changes: Parameters<typeof onNodesChange>[0]) => {
    onNodesChange(changes)
    debouncedSave()

    changes.forEach((change) => {
      if (change.type === 'remove' && 'id' in change && change.id) {
        void recordEvent('node_deleted', { nodeId: change.id })
      }
      if (
        change.type === 'position' &&
        'id' in change &&
        change.id &&
        'position' in change &&
        change.position &&
        change.dragging === false
      ) {
        void recordEvent('node_moved', {
          nodeId: change.id,
          position: change.position,
        })
      }
    })
  }, [onNodesChange, debouncedSave, recordEvent])

  // Handle edge changes (triggers auto-save)
  const handleEdgesChange = useCallback((changes: Parameters<typeof onEdgesChange>[0]) => {
    onEdgesChange(changes)
    // Update edgesRef after changes are applied
    // Use a small timeout to ensure React Flow has updated the edges state
    setTimeout(() => {
      // Get current edges from React Flow instance to ensure we have the latest
      const currentEdges = reactFlowInstance.getEdges()
      edgesRef.current = currentEdges
    }, 0)
    debouncedSave()
    changes.forEach((change) => {
      if (change.type === 'remove' && 'id' in change && change.id) {
        void recordEvent('edge_deleted', { edgeId: change.id })
      }
    })

    // Dispatch event to notify nodes about edge changes
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('reactflow-edge-change'))
    }
  }, [onEdgesChange, debouncedSave, recordEvent, reactFlowInstance])

  // Handle selection changes (for multi-select tracking)
  const handleSelectionChange = useCallback(
    ({ nodes: selectedNodes }: { nodes: Node[] }) => {
      setSelectedNodesCount(selectedNodes.length)

      // Record multi-select analytics event
      if (selectedNodes.length > 1) {
        void recordEvent('multi_select', { count: selectedNodes.length })
      }
    },
    [recordEvent]
  )

  const isSidebarCollapsed = sidebarCollapsed ?? false
  const _fallbackOffset =
    (isSidebarCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED) + 24
  const handleCanvasSelect = useCallback((selectedCanvasId: string, selectedCanvasTitle: string) => {
    // Calculate center position based on current viewport (same logic as addNode)
    let position = { x: Math.random() * 400 + 100, y: Math.random() * 300 + 100 }

    if (typeof window !== 'undefined' && reactFlowInstance) {
      // Get the center of the window
      const centerX = window.innerWidth / 2
      const centerY = window.innerHeight / 2

      // Convert screen center to flow position
      const flowCenter = reactFlowInstance.screenToFlowPosition({ x: centerX, y: centerY })

      // Offset slightly so it's centered (assuming average node size ~300x200)
      // Add a small random offset so multiple nodes don't stack perfectly on top of each other
      const randomOffset = Math.random() * 20 - 10
      position = {
        x: flowCenter.x - 150 + randomOffset,
        y: flowCenter.y - 100 + randomOffset
      }
    }

    const newNode: Node = {
      id: nanoid(),
      type: 'canvas',
      position: position,
      data: {
        label: selectedCanvasTitle,
        canvasId,
        userId,
        nodeType: 'canvas',
        canvasLink: selectedCanvasId,
        zIndex: getNextZIndex(), // Assign highest z-index to ensure new node appears on top
      },
      selected: true, // Auto-select new node
    }
    // Auto-select new node and deselect all others (triggers onSelectionChange -> highest z-index)
    setNodes((nds) => {
      // Deselect all existing nodes and add new node as selected
      const deselectedNodes = nds.map(n => ({ ...n, selected: false }));
      return [...deselectedNodes, newNode]; // Add to end (top z-index)
    })
    setIsCanvasSelectionOpen(false)
    void recordEvent('node_added', {
      nodeId: newNode.id,
      nodeType: 'canvas',
      label: selectedCanvasTitle,
    })
    debouncedSave()
  }, [canvasId, userId, setNodes, recordEvent, debouncedSave, getNextZIndex, reactFlowInstance])

  // VOICE_FEATURE_DISABLED: Voice command parsing temporarily disabled
  /*
  const parseVoiceCommand = useCallback(async (command: string) => {
    try {
      const response = await fetch('/api/parse-voice-command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ command }),
      })

      if (!response.ok) {
        throw new Error('Failed to parse voice command')
      }

      return await response.json()
    } catch (error) {
      console.error('Voice command parsing error:', error)
      return { action: 'unknown' }
    }
  }, [])

  const handleVoiceCommand = useCallback(async (transcript: string) => {
    console.log('Voice transcript:', transcript)

    const parsedCommand = await parseVoiceCommand(transcript)
    console.log('Parsed command:', parsedCommand)

    switch (parsedCommand.action) {
      case 'create':
        if (parsedCommand.fromType) {
          addNode(parsedCommand.fromType)
        }
        break

      case 'delete':
        if (parsedCommand.fromType && parsedCommand.fromIndex) {
          const nodes = nodesRef.current
          const targetNode = nodes.find(node =>
            node.data?.nodeType === parsedCommand.fromType && node.data?.nodeId === parsedCommand.fromIndex
          )

          if (targetNode) {
            setNodes(nodes => nodes.filter(n => n.id !== targetNode.id))
            debouncedSave()
          } else {
            console.log('Node not found:', parsedCommand.fromType, parsedCommand.fromIndex)
          }
        }
        break

      case 'connect':
        if (parsedCommand.fromType && parsedCommand.fromIndex &&
          parsedCommand.toType && parsedCommand.toIndex) {
          const nodes = nodesRef.current
          const fromNode = nodes.find(node =>
            node.data?.nodeType === parsedCommand.fromType && node.data?.nodeId === parsedCommand.fromIndex
          )
          const toNode = nodes.find(node =>
            node.data?.nodeType === parsedCommand.toType && node.data?.nodeId === parsedCommand.toIndex
          )

          if (fromNode && toNode) {
            const newEdge: Edge = {
              id: nanoid(),
              source: fromNode.id,
              target: toNode.id,
              type: 'smoothstep',
            }
            setEdges(edges => [...edges, newEdge])
            debouncedSave()
          } else {
            console.log('Nodes not found for connection')
          }
        }
        break

      case 'zoom':
        if (parsedCommand.extras?.mode === 'fit') {
          reactFlowInstance.fitView({ padding: 0.2 })
        }
        break

      case 'rename':
        if (parsedCommand.fromType && parsedCommand.fromIndex && parsedCommand.extras?.newName) {
          const nodes = nodesRef.current
          const targetNode = nodes.find(node =>
            node.data?.nodeType === parsedCommand.fromType && node.data?.nodeId === parsedCommand.fromIndex
          )

          if (targetNode) {
            setNodes(nodes =>
              nodes.map(node =>
                node.id === targetNode.id
                  ? { ...node, data: { ...node.data, label: `${parsedCommand.extras.newName} #${targetNode.data.nodeId}` } }
                  : node
              )
            )
            debouncedSave()
          } else {
            console.log('Node not found for rename:', parsedCommand.fromType, parsedCommand.fromIndex)
          }
        }
        break

      default:
        console.log('Unknown command:', parsedCommand.action)
    }
  }, [parseVoiceCommand, addNode, setNodes, setEdges, debouncedSave])
  */

  // Listen for node data updates from custom nodes
  useEffect(() => {
    const handleUpdateNodeData = (event: CustomEvent) => {
      const { id, data } = event.detail;
      console.log('📥 [CanvasEditor] Received update-node-data:', { id, keys: Object.keys(data || {}) });
      if (!id || !data) return;

      // Update the nodes state
      let updatedNodes: Node[] = [];
      setNodes((nodes) => {
        const nodeExists = nodes.some(n => n.id === id);
        if (!nodeExists) {
          console.warn('⚠️ [CanvasEditor] Node not found for update:', id);
          // Just return current nodes if not found
          updatedNodes = nodes;
          return nodes;
        }

        updatedNodes = nodes.map((node) => {
          if (node.id === id) {
            console.log('✅ [CanvasEditor] Updating node data:', { id, newData: data });
            return {
              ...node,
              data: {
                ...node.data,
                ...data,
              },
            };
          }
          return node;
        });

        // Update ref immediately to ensure persistence has latest data
        nodesRef.current = updatedNodes;
        return updatedNodes;
      });

      // Pass the updated nodes explicitly to saveCanvas to avoid race conditions with React Flow state
      // We debounce this call manually here to pass the data
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      saveTimeoutRef.current = setTimeout(() => {
        // We use the Ref here because by the time this runs, there might be other updates
        // But critically, we want to ensure THIS update is captured
        void saveCanvas(nodesRef.current);
      }, 1000);
    };

    window.addEventListener('flowsurf:update-node-data', handleUpdateNodeData as EventListener);
    return () => {
      window.removeEventListener('flowsurf:update-node-data', handleUpdateNodeData as EventListener);
    };
  }, [setNodes, saveCanvas]);

  // Compute nodes with z-index for proper stacking (newer nodes on top)
  const nodesWithZIndex = useMemo(() => {
    return nodes.map((node, index) => ({
      ...node,
      data: {
        ...node.data,
        zIndex: (node.data as any)?.zIndex || index + 1, // Use existing z-index or fallback to index + 1
      },
    }))
  }, [nodes])

  return (
    <div
      ref={canvasWrapperRef}
      className={`relative h-screen w-full bg-gray-50 dark:bg-gray-900 ${isTextToolActive ? 'crosshair-cursor' : ''}`}
      data-connecting={isConnecting ? 'true' : 'false'}
      data-text-tool={isTextToolActive ? 'true' : 'false'}
      style={{ userSelect: 'none' }}
    >
      {/* Text tool indicator */}
      {isTextToolActive && (
        <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-gray-900 dark:bg-gray-800 text-white px-4 py-2 rounded-lg shadow-lg z-50 pointer-events-none ring-2 ring-blue-400 ring-offset-2 ring-offset-gray-50 dark:ring-offset-gray-900">
          <div className="flex items-center gap-2">
            <Type size={16} />
            <span className="text-sm font-medium">Text Tool Active - Click to add text</span>
          </div>
        </div>
      )}
      {/* Hidden file input for image upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageUpload}
        className="hidden"
        aria-label="Upload image"
      />
      <FocusModeContainer nodes={nodes} edges={edges} onChange={setNodes}>
        <ReactFlow
          onDragOver={(event) => {
            const types = Array.from(event.dataTransfer.types)
            if (
              types.includes('application/x-flow-id') ||
              types.includes('application/x-canvas-upload') ||
              types.includes('application/x-bookmark')
            ) {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'copy'
            }
          }}
          onDrop={isCanvasLocked ? undefined : handleFlowDrop}
          nodes={nodesWithZIndex}
          edges={edges}
          onNodesChange={(changes) => {
            if (isCanvasLocked) {
              // When locked, only allow dimension and selection changes, block position changes
              const filteredChanges = changes.filter(change =>
                change.type !== 'position' && change.type !== 'select'
              )
              if (filteredChanges.length > 0) {
                handleNodesChange(filteredChanges)
              }
            } else {
              handleNodesChange(changes)
            }
          }}
          onEdgesChange={handleEdgesChange}
          onConnect={isCanvasLocked ? undefined : onConnect}
          onConnectStart={isCanvasLocked ? undefined : onConnectStart}
          onConnectEnd={isCanvasLocked ? undefined : onConnectEnd}
          onNodeDragStart={isCanvasLocked ? undefined : onNodeDragStart}
          onNodeDrag={isCanvasLocked ? undefined : onNodeDrag}
          onNodeDragStop={isCanvasLocked ? undefined : onNodeDragStop}
          onSelectionChange={isCanvasLocked ? undefined : (changes) => {
            // Call handleSelectionChange for multi-select tracking
            handleSelectionChange(changes)

            if (changes.nodes && changes.nodes.length > 0) {
              // When nodes are selected, bring them to front by giving them the highest z-index
              const selectedNodeIds = new Set(changes.nodes.map((node: { id: string }) => node.id))

              // Get z-indexes of non-selected nodes only to determine what's currently "on top"
              const nonSelectedMaxZIndex = Math.max(0, ...nodes
                .filter(node => !selectedNodeIds.has(node.id))
                .map(node => (node.data as any)?.zIndex || 0))

              // Check if any selected node's z-index is <= non-selected max (meaning it's not on top)
              const needsUpdate = changes.nodes.some((selectedNode: { id: string }) => {
                const node = nodes.find(n => n.id === selectedNode.id)
                const currentZIndex = (node?.data as any)?.zIndex || 0
                return currentZIndex <= nonSelectedMaxZIndex
              })

              if (needsUpdate) {
                setNodes((currentNodes) =>
                  currentNodes.map((node, index) => {
                    if (selectedNodeIds.has(node.id)) {
                      return {
                        ...node,
                        data: {
                          ...node.data,
                          zIndex: nonSelectedMaxZIndex + 1 + index // Ensure selected nodes are above all others
                        }
                      }
                    }
                    return node
                  })
                )
              }
            }
          }}
          nodesDraggable={!isCanvasLocked}
          nodesConnectable={!isCanvasLocked}
          elementsSelectable={!isCanvasLocked}
          edgesFocusable={!isCanvasLocked}
          nodesFocusable={!isCanvasLocked}

          onPaneClick={isCanvasLocked ? undefined : (event) => {
            // Check if text tool is active
            if (isTextToolActive) {
              // Convert screen coordinates to flow position
              const flowPosition = reactFlowInstance.screenToFlowPosition({
                x: event.clientX,
                y: event.clientY
              })
              // Add text node at clicked position
              addTextNodeAtPosition(flowPosition)
              // Deactivate text tool after adding text
              setIsTextToolActive(false)
            }
          }}
          isValidConnection={isValidConnection}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          panOnScroll={!isCanvasLocked}
          zoomOnScroll={!isCanvasLocked}
          zoomOnPinch={!isCanvasLocked}
          panOnScrollMode={PanOnScrollMode.Free}
          selectionOnDrag={interactionMode === 'select'}
          panOnDrag={!isCanvasLocked && interactionMode === 'grab'}
          selectionMode={SelectionMode.Partial}
          deleteKeyCode={isCanvasLocked ? null : "Delete"}
          multiSelectionKeyCode="Shift"
          className="bg-gray-50 dark:bg-gray-900"
          minZoom={0.1}
          maxZoom={4}
          connectionRadius={50}
          defaultViewport={{ x: 0, y: 0, zoom: 0.8 }}
          defaultEdgeOptions={{
            style: { strokeWidth: 3, stroke: '#6366f1' },
            type: 'smoothstep',
          }}
          connectionLineComponent={CustomConnectionLine}
          onMove={(_, viewport) => {
            if (viewport) {
              const zoomPercent = Math.round(viewport.zoom * 100)
              setZoomLevel(zoomPercent)
            }
          }}
        >
          <BookmarkSelectionMenu canvasId={canvasId} />
          {/* Background pattern */}
          <Background variant={BackgroundVariant.Dots} gap={12} size={1} />


          {/* Canvas Locked Indicator */}
          {isCanvasLocked && (
            <Panel position="top-center" className="m-4">
              <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 px-4 py-2 rounded-lg shadow-sm flex items-center gap-2">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
                </svg>
                <span className="font-medium">Canvas Locked</span>
              </div>
            </Panel>
          )}

          {/* Save Indicator */}
          {isSaving && (
            <Panel position="top-left" className="m-4">
              <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-2">
                <Spinner size={14} />
                <span className="text-sm font-medium">Saving...</span>
              </div>
            </Panel>
          )}

          <Panel position="top-right" className="m-4">
            <div className="relative">
              <div className="flex items-center bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                {/* Bookmark Button */}
                <button
                  onClick={() => setShowLibraryModal(true)}
                  className="flex items-center justify-center p-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors border-r border-gray-200 dark:border-gray-700"
                  title="Open library"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 4h14a1 1 0 011 1v15.382a1 1 0 01-1.555.832L12 17l-6.445 4.214A1 1 0 014 20.382V5a1 1 0 011-1z"
                    />
                  </svg>
                </button>

                {/* Share Button */}
                <button
                  onClick={() => {
                    void triggerShareModal()
                  }}
                  className="flex items-center justify-center px-4 py-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors border-r border-gray-200 dark:border-gray-700"
                  title="Share canvas"
                >
                  <span className="text-sm font-medium">Share</span>
                </button>

                {/* More Menu Dropdown (3-dot icon) */}
                <div ref={moreMenuDropdownRef}>
                  <button
                    onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
                    className="flex items-center justify-center p-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                    title="More options"
                  >
                    <MoreHorizontal size={20} />
                  </button>
                </div>
              </div>

              {/* More Menu Dropdown Panel - Outside overflow-hidden container */}
              <AnimatePresence>
                {isMoreMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 overflow-hidden z-50"
                  >
                    <div className="p-3 space-y-3">
                      {/* Interaction Mode Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Interaction Mode
                        </div>
                        <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-1 flex items-center gap-1">
                          <button
                            onClick={() => {
                              setInteractionMode('select')
                              setIsMoreMenuOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md transition-all ${interactionMode === 'select'
                              ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm'
                              : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'
                              }`}
                            title="Select Mode (Drag to select)"
                          >
                            <MousePointer2 size={16} />
                            <span className="text-xs">Select</span>
                          </button>
                          <button
                            onClick={() => {
                              setInteractionMode('grab')
                              setIsMoreMenuOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md transition-all ${interactionMode === 'grab'
                              ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm'
                              : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'
                              }`}
                            title="Grab Mode (Drag to pan)"
                          >
                            <Hand size={16} />
                            <span className="text-xs">Grab</span>
                          </button>
                        </div>
                      </div>

                      {/* Merge Button - Only show when chat nodes are selected */}
                      {getSelectedCount() > 0 && (
                        <div className="px-2">
                          <button
                            onClick={() => {
                              setIsMergePanelOpen(true)
                              setIsMoreMenuOpen(false)
                            }}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                            title="Merge selected chats"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
                              />
                            </svg>
                            <span className="text-sm font-medium">
                              Merge ({getSelectedCount()})
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Divider */}
                      <div className="border-t border-gray-200 dark:border-gray-700" />

                      {/* Canvas Controls Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Canvas Controls
                        </div>

                        {/* Zoom Controls */}
                        <div className="flex items-center gap-2 px-2">
                          <button
                            onClick={() => reactFlowInstance?.zoomIn()}
                            className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Zoom In"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v12m6-6H6" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Zoom In</span>
                          </button>
                          <button
                            onClick={() => reactFlowInstance?.zoomOut()}
                            className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Zoom Out"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 12H6" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Zoom Out</span>
                          </button>
                        </div>

                        {/* Fit View Button */}
                        <div className="px-2">
                          <button
                            onClick={() => reactFlowInstance?.fitView({ padding: 0.2 })}
                            className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Fit View"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Fit View</span>
                          </button>
                        </div>

                        {/* Lock Canvas Toggle */}
                        <button
                          onClick={() => setIsCanvasLocked(!isCanvasLocked)}
                          className="w-full flex items-center justify-between p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <svg className="w-4 h-4 text-gray-600 dark:text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                              {isCanvasLocked ? (
                                <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
                              ) : (
                                <path d="M10 2a5 5 0 00-5 5v2a2 2 0 00-2 2v5a2 2 0 002 2h10a2 2 0 002-2v-5a2 2 0 00-2-2H7V7a3 3 0 015.905-.75 1 1 0 001.937-.5A5.002 5.002 0 0010 2z" />
                              )}
                            </svg>
                            <span className="text-sm text-gray-700 dark:text-gray-300">
                              {isCanvasLocked ? 'Unlock Canvas' : 'Lock Canvas'}
                            </span>
                          </div>
                          <div className={`w-9 h-5 rounded-full transition-colors ${isCanvasLocked ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                            }`}>
                            <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${isCanvasLocked ? 'translate-x-4 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5'
                              }`} />
                          </div>
                        </button>

                        {/* Minimap Toggle */}
                        <button
                          onClick={() => setShowMinimap(!showMinimap)}
                          className="w-full flex items-center justify-between p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <MapIcon size={16} className="text-gray-600 dark:text-gray-400" />
                            <span className="text-sm text-gray-700 dark:text-gray-300">Show Minimap</span>
                          </div>
                          <div className={`w-9 h-5 rounded-full transition-colors ${showMinimap ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                            }`}>
                            <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${showMinimap ? 'translate-x-4 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5'
                              }`} />
                          </div>
                        </button>
                      </div>

                      {/* Divider */}
                      <div className="border-t border-gray-200 dark:border-gray-700" />

                      {/* Appearance Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Appearance
                        </div>
                        <div className="px-2">
                          <ThemeToggle />
                        </div>
                      </div>

                      {/* Divider */}
                      <div className="border-t border-gray-200 dark:border-gray-700" />

                      {/* AI Settings Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          AI Preferences
                        </div>
                        <div className="px-2">
                          <button
                            onClick={toggleLowCostMode}
                            className="w-full flex items-center justify-between p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <svg className="w-4 h-4 text-gray-600 dark:text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                              </svg>
                              <span className="text-sm text-gray-700 dark:text-gray-300">Low Cost Mode</span>
                            </div>
                            <div className={`w-9 h-5 rounded-full transition-colors ${isLowCostMode ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                              }`}>
                              <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${isLowCostMode ? 'translate-x-4 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5'
                                }`} />
                            </div>
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

          </Panel>

          <Panel position="top-right" className="m-4">
            <div className="relative">
              <div className="flex items-center bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                {/* Bookmark Button */}
                <button
                  onClick={() => setShowLibraryModal(true)}
                  className="flex items-center justify-center p-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors border-r border-gray-200 dark:border-gray-700"
                  title="Open library"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 4h14a1 1 0 011 1v15.382a1 1 0 01-1.555.832L12 17l-6.445 4.214A1 1 0 014 20.382V5a1 1 0 011-1z"
                    />
                  </svg>
                </button>

                {/* Share Button */}
                <button
                  onClick={() => {
                    void triggerShareModal()
                  }}
                  className="flex items-center justify-center px-4 py-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors border-r border-gray-200 dark:border-gray-700"
                  title="Share canvas"
                >
                  <span className="text-sm font-medium">Share</span>
                </button>

                {/* More Menu Dropdown (3-dot icon) */}
                <div ref={moreMenuDropdownRef}>
                  <button
                    onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
                    className="flex items-center justify-center p-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                    title="More options"
                  >
                    <MoreHorizontal size={20} />
                  </button>
                </div>
              </div>

              {/* More Menu Dropdown Panel - Outside overflow-hidden container */}
              <AnimatePresence>
                {isMoreMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 overflow-hidden z-50"
                  >
                    <div className="p-3 space-y-3">
                      {/* Interaction Mode Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Interaction Mode
                        </div>
                        <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-1 flex items-center gap-1">
                          <button
                            onClick={() => {
                              setInteractionMode('select')
                              setIsMoreMenuOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md transition-all ${interactionMode === 'select'
                              ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm'
                              : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'
                              }`}
                            title="Select Mode (Drag to select)"
                          >
                            <MousePointer2 size={16} />
                            <span className="text-xs">Select</span>
                          </button>
                          <button
                            onClick={() => {
                              setInteractionMode('grab')
                              setIsMoreMenuOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md transition-all ${interactionMode === 'grab'
                              ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm'
                              : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'
                              }`}
                            title="Grab Mode (Drag to pan)"
                          >
                            <Hand size={16} />
                            <span className="text-xs">Grab</span>
                          </button>
                        </div>
                      </div>

                      {/* Merge Button - Only show when chat nodes are selected */}
                      {getSelectedCount() > 0 && (
                        <div className="px-2">
                          <button
                            onClick={() => {
                              setIsMergePanelOpen(true)
                              setIsMoreMenuOpen(false)
                            }}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                            title="Merge selected chats"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
                              />
                            </svg>
                            <span className="text-sm font-medium">
                              Merge ({getSelectedCount()})
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Divider */}
                      <div className="border-t border-gray-200 dark:border-gray-700" />

                      {/* Canvas Controls Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Canvas Controls
                        </div>

                        {/* Zoom Controls */}
                        <div className="flex items-center gap-2 px-2">
                          <button
                            onClick={() => reactFlowInstance?.zoomIn()}
                            className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Zoom In"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v12m6-6H6" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Zoom In</span>
                          </button>
                          <button
                            onClick={() => reactFlowInstance?.zoomOut()}
                            className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Zoom Out"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 12H6" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Zoom Out</span>
                          </button>
                        </div>

                        {/* Fit View Button */}
                        <div className="px-2">
                          <button
                            onClick={() => reactFlowInstance?.fitView({ padding: 0.2 })}
                            className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Fit View"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Fit View</span>
                          </button>
                        </div>

                        {/* Lock Canvas Toggle */}
                        <button
                          onClick={() => setIsCanvasLocked(!isCanvasLocked)}
                          className="w-full flex items-center justify-between p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <svg className="w-4 h-4 text-gray-600 dark:text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                              {isCanvasLocked ? (
                                <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
                              ) : (
                                <path d="M10 2a5 5 0 00-5 5v2a2 2 0 00-2 2v5a2 2 0 002 2h10a2 2 0 002-2v-5a2 2 0 00-2-2H7V7a3 3 0 015.905-.75 1 1 0 001.937-.5A5.002 5.002 0 0010 2z" />
                              )}
                            </svg>
                            <span className="text-sm text-gray-700 dark:text-gray-300">
                              {isCanvasLocked ? 'Unlock Canvas' : 'Lock Canvas'}
                            </span>
                          </div>
                          <div className={`w-9 h-5 rounded-full transition-colors ${isCanvasLocked ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                            }`}>
                            <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${isCanvasLocked ? 'translate-x-4 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5'
                              }`} />
                          </div>
                        </button>

                        {/* Minimap Toggle */}
                        <button
                          onClick={() => setShowMinimap(!showMinimap)}
                          className="w-full flex items-center justify-between p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <MapIcon size={16} className="text-gray-600 dark:text-gray-400" />
                            <span className="text-sm text-gray-700 dark:text-gray-300">Show Minimap</span>
                          </div>
                          <div className={`w-9 h-5 rounded-full transition-colors ${showMinimap ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                            }`}>
                            <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${showMinimap ? 'translate-x-4 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5'
                              }`} />
                          </div>
                        </button>
                      </div>

                      {/* Divider */}
                      <div className="border-t border-gray-200 dark:border-gray-700" />

                      {/* Appearance Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Appearance
                        </div>
                        <div className="px-2">
                          <ThemeToggle />
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

          </Panel>



          <Panel position="top-right" className="m-4">
            <div className="relative">
              <div className="flex items-center bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                {/* Bookmark Button */}
                <button
                  onClick={() => setShowLibraryModal(true)}
                  className="flex items-center justify-center p-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors border-r border-gray-200 dark:border-gray-700"
                  title="Open library"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 4h14a1 1 0 011 1v15.382a1 1 0 01-1.555.832L12 17l-6.445 4.214A1 1 0 014 20.382V5a1 1 0 011-1z"
                    />
                  </svg>
                </button>

                {/* Share Button */}
                <button
                  onClick={() => {
                    void triggerShareModal()
                  }}
                  className="flex items-center justify-center px-4 py-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors border-r border-gray-200 dark:border-gray-700"
                  title="Share canvas"
                >
                  <span className="text-sm font-medium">Share</span>
                </button>

                {/* More Menu Dropdown (3-dot icon) */}
                <div ref={moreMenuDropdownRef}>
                  <button
                    onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
                    className="flex items-center justify-center p-2 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                    title="More options"
                  >
                    <MoreHorizontal size={20} />
                  </button>
                </div>
              </div>

              {/* More Menu Dropdown Panel - Outside overflow-hidden container */}
              <AnimatePresence>
                {isMoreMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 overflow-hidden z-50"
                  >
                    <div className="p-3 space-y-3">
                      {/* Interaction Mode Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Interaction Mode
                        </div>
                        <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-1 flex items-center gap-1">
                          <button
                            onClick={() => {
                              setInteractionMode('select')
                              setIsMoreMenuOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md transition-all ${interactionMode === 'select'
                              ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm'
                              : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'
                              }`}
                            title="Select Mode (Drag to select)"
                          >
                            <MousePointer2 size={16} />
                            <span className="text-xs">Select</span>
                          </button>
                          <button
                            onClick={() => {
                              setInteractionMode('grab')
                              setIsMoreMenuOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md transition-all ${interactionMode === 'grab'
                              ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm'
                              : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'
                              }`}
                            title="Grab Mode (Drag to pan)"
                          >
                            <Hand size={16} />
                            <span className="text-xs">Grab</span>
                          </button>
                        </div>
                      </div>

                      {/* Merge Button - Only show when chat nodes are selected */}
                      {getSelectedCount() > 0 && (
                        <div className="px-2">
                          <button
                            onClick={() => {
                              setIsMergePanelOpen(true)
                              setIsMoreMenuOpen(false)
                            }}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                            title="Merge selected chats"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
                              />
                            </svg>
                            <span className="text-sm font-medium">
                              Merge ({getSelectedCount()})
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Divider */}
                      <div className="border-t border-gray-200 dark:border-gray-700" />

                      {/* Canvas Controls Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Canvas Controls
                        </div>

                        {/* Zoom Controls */}
                        <div className="flex items-center gap-2 px-2">
                          <button
                            onClick={() => reactFlowInstance?.zoomIn()}
                            className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Zoom In"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v12m6-6H6" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Zoom In</span>
                          </button>
                          <button
                            onClick={() => reactFlowInstance?.zoomOut()}
                            className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Zoom Out"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 12H6" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Zoom Out</span>
                          </button>
                        </div>

                        {/* Fit View Button */}
                        <div className="px-2">
                          <button
                            onClick={() => reactFlowInstance?.fitView({ padding: 0.2 })}
                            className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            title="Fit View"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                            </svg>
                            <span className="text-xs text-gray-700 dark:text-gray-300">Fit View</span>
                          </button>
                        </div>

                        {/* Lock Canvas Toggle */}
                        <button
                          onClick={() => setIsCanvasLocked(!isCanvasLocked)}
                          className="w-full flex items-center justify-between p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <svg className="w-4 h-4 text-gray-600 dark:text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                              {isCanvasLocked ? (
                                <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
                              ) : (
                                <path d="M10 2a5 5 0 00-5 5v2a2 2 0 00-2 2v5a2 2 0 002 2h10a2 2 0 002-2v-5a2 2 0 00-2-2H7V7a3 3 0 015.905-.75 1 1 0 001.937-.5A5.002 5.002 0 0010 2z" />
                              )}
                            </svg>
                            <span className="text-sm text-gray-700 dark:text-gray-300">
                              {isCanvasLocked ? 'Unlock Canvas' : 'Lock Canvas'}
                            </span>
                          </div>
                          <div className={`w-9 h-5 rounded-full transition-colors ${isCanvasLocked ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                            }`}>
                            <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${isCanvasLocked ? 'translate-x-4 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5'
                              }`} />
                          </div>
                        </button>

                        {/* Minimap Toggle */}
                        <button
                          onClick={() => setShowMinimap(!showMinimap)}
                          className="w-full flex items-center justify-between p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <MapIcon size={16} className="text-gray-600 dark:text-gray-400" />
                            <span className="text-sm text-gray-700 dark:text-gray-300">Show Minimap</span>
                          </div>
                          <div className={`w-9 h-5 rounded-full transition-colors ${showMinimap ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                            }`}>
                            <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${showMinimap ? 'translate-x-4 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5'
                              }`} />
                          </div>
                        </button>
                      </div>

                      {/* Divider */}
                      <div className="border-t border-gray-200 dark:border-gray-700" />

                      {/* Appearance Section */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-2">
                          Appearance
                        </div>
                        <div className="px-2">
                          <ThemeToggle />
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

          </Panel>

          {/* Bottom-right control panel */}
          <Panel position="bottom-right" className="m-4 z-40">
            <div className="relative">
              <div className="flex items-center gap-1 bg-white dark:bg-gray-800 rounded-md border border-gray-200 dark:border-gray-700 px-2 py-1">
                {/* Zoom Level Display with Dropdown */}
                <div className="relative" ref={bottomRightMenuDropdownRef}>
                  <button
                    onClick={() => setIsZoomDropdownOpen(!isZoomDropdownOpen)}
                    className="flex items-center gap-1 text-gray-900 dark:text-gray-100 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                    title="Zoom level"
                  >
                    <span className="text-xs font-medium">{zoomLevel}%</span>
                    <ChevronDown size={12} className="text-gray-600 dark:text-gray-400" />
                  </button>

                  {/* Zoom Dropdown Menu */}
                  <AnimatePresence>
                    {isZoomDropdownOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute right-0 bottom-full mb-1 w-28 bg-white dark:bg-gray-800 rounded-md shadow-lg border border-gray-200 dark:border-gray-700 overflow-hidden z-50"
                      >
                        <div className="py-0.5">
                          {[25, 50, 75, 100, 125, 150, 200].map((level) => (
                            <button
                              key={level}
                              onClick={() => {
                                const zoom = level / 100
                                const viewport = reactFlowInstance?.getViewport()
                                if (reactFlowInstance && viewport) {
                                  reactFlowInstance.setViewport(
                                    {
                                      x: viewport.x,
                                      y: viewport.y,
                                      zoom: zoom,
                                    },
                                    { duration: 300 }
                                  )
                                }
                                setZoomLevel(level)
                                setIsZoomDropdownOpen(false)
                              }}
                              className={`w-full text-left px-2 py-1 text-xs hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors ${zoomLevel === level
                                ? 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100 font-medium'
                                : 'text-gray-700 dark:text-gray-300'
                                }`}
                            >
                              {level}%
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Fullscreen/Expand Icon */}
                <button
                  onClick={() => reactFlowInstance?.fitView({ padding: 0.2 })}
                  className="flex items-center justify-center p-1 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded transition-colors"
                  title="Fit to view"
                >
                  <Maximize size={14} className="text-gray-600 dark:text-gray-400" />
                </button>

                {/* Map/Layers Icon */}
                <button
                  onClick={() => setShowMinimap(!showMinimap)}
                  className="flex items-center justify-center p-1 text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded transition-colors"
                  title="Toggle minimap"
                >
                  <MapIcon size={14} className="text-gray-600 dark:text-gray-400" />
                </button>
              </div>
            </div>
          </Panel>

          {/* Mini map positioned on top of the bottom-right panel */}
          <AnimatePresence>
            {showMinimap && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 10 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="absolute bottom-0 right-0 z-50"
                style={{ marginBottom: '44px', marginRight: '0px' }}
              >
                <MiniMap
                  nodeStrokeColor={(n) => {
                    // Solid nodes - stroke color matches fill color
                    if (n.type === 'chat') return '#3b82f6'
                    if (n.type === 'file') return '#10b981'
                    if (n.type === 'note') return '#fbbf24'
                    if (n.type === 'prompt') return resolvedTheme === 'dark' ? '#e5e7eb' : '#000000'
                    if (n.type === 'input') return '#0041d0'
                    if (n.type === 'output') return '#ff0072'
                    return '#6b7280'
                  }}
                  nodeColor={(n) => {
                    // Solid filled nodes in minimap
                    if (n.type === 'chat') return '#3b82f6'
                    if (n.type === 'file') return '#10b981'
                    if (n.type === 'note') return '#fbbf24'
                    if (n.type === 'prompt') return resolvedTheme === 'dark' ? '#e5e7eb' : '#000000'
                    if (n.type === 'input') return '#0041d0'
                    if (n.type === 'output') return '#ff0072'
                    return '#6b7280'
                  }}
                  nodeBorderRadius={2}
                  className={`shadow-2xl border-2 rounded-lg ${resolvedTheme === 'dark'
                    ? 'border-gray-600 dark:border-gray-600'
                    : 'border-gray-300 dark:border-gray-300'
                    }`}
                  style={{
                    backgroundColor: resolvedTheme === 'dark' ? '#1f2937' : 'white',
                  }}
                  maskColor={resolvedTheme === 'dark' ? 'rgba(0, 0, 0, 0.5)' : 'rgba(240, 242, 243, 0.7)'}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bottom center toolbar - expandable/collapsible */}
          {!isCanvasLocked && (
            <Panel position="bottom-center" className="m-4">
              <AnimatePresence mode="wait">
                {isMenuOpen ? (
                  // Expanded toolbar with all icons
                  <motion.div
                    className="
                      flex items-center gap-1
                      bg-white dark:bg-gray-800 rounded-2xl
                      px-3 py-2
                      shadow-lg
                      border border-gray-200 dark:border-gray-700
                    "
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.8, opacity: 0 }}
                    transition={{ duration: 0.2, ease: "easeInOut" }}
                  >
                    {/* 1. Plus/X Icon - toggle expand/collapse */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('collapse')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                        onClick={() => setIsMenuOpen(false)}
                        className="
                          w-10 h-10 rounded-lg
                          flex items-center justify-center
                          bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400
                          hover:bg-gray-200 dark:hover:bg-gray-600
                          transition-all duration-200
                        "
                      >
                        <X size={20} />
                      </button>
                      {hoveredTooltip === 'collapse' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          Collapse
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 2. Cursor/Pointer Icon - highlighted in blue when active */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('select')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={() => setInteractionMode(interactionMode === 'select' ? 'grab' : 'select')}
                      className={`
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    transition-all duration-200
                    ${interactionMode === 'select'
                          ? 'bg-blue-500 text-white'
                          : 'bg-transparent text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }
                  `}
                      >
                        <MousePointer2 size={20} />
                      </button>
                      {hoveredTooltip === 'select' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          {interactionMode === 'select' ? 'Select' : 'Grab'}
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 3. Document/Page Icon */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('canvas')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={() => setIsCanvasSelectionOpen(!isCanvasSelectionOpen)}
                      className={`
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    transition-all duration-200
                    ${isCanvasSelectionOpen
                          ? 'bg-gray-100 dark:bg-gray-700 text-black dark:text-white'
                          : 'bg-transparent text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }
                  `}
                      >
                        <BookOpen size={20} />
                      </button>
                      {hoveredTooltip === 'canvas' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          Import Canvas
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 4. Text Tool Icon */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('text')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={() => {
                        setIsTextToolActive(!isTextToolActive);
                      }}
                      className={`
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    transition-all duration-200
                    ${isTextToolActive
                          ? 'bg-gray-100 dark:bg-gray-700 text-black dark:text-white'
                          : 'bg-transparent text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }
                  `}
                      >
                        <Type size={20} />
                      </button>
                      {hoveredTooltip === 'text' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          Text
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 5. Edit/Annotate Document Icon */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('note')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={() => addNode('note')}
                      className="
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    bg-transparent text-gray-600 dark:text-gray-400
                    hover:bg-gray-100 dark:hover:bg-gray-700
                    transition-all duration-200
                  "
                      >
                        <FileEdit size={20} />
                      </button>
                      {hoveredTooltip === 'note' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          Note
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 6. Camera/Screenshot Icon */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('screenshot')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={handleStartScreenshot}
                      className="
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    bg-transparent text-gray-600 dark:text-gray-400
                    hover:bg-gray-100 dark:hover:bg-gray-700
                    transition-all duration-200
                  "
                      >
                        <Camera size={20} />
                      </button>
                      {hoveredTooltip === 'screenshot' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          Screenshot
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 7. AI Chat/Sparkle Chat Icon */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('chat')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={() => addNode('chat')}
                      className="
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    bg-transparent text-gray-600 dark:text-gray-400
                    hover:bg-gray-100 dark:hover:bg-gray-700
                    transition-all duration-200
                    relative
                  "
                      >
                        <MessageSquare size={20} />
                        <Sparkles size={10} className="absolute top-1 right-1 text-blue-500" />
                      </button>
                      {hoveredTooltip === 'chat' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          Chat
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 8. Uploads/Folder Icon */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('uploads')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={() => setIsUploadsPanelOpen(!isUploadsPanelOpen)}
                      className={`
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    transition-all duration-200
                    ${isUploadsPanelOpen
                          ? 'bg-gray-100 dark:bg-gray-700 text-black dark:text-white'
                          : 'bg-transparent text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }
                  `}
                      >
                        <FolderOpen size={20} />
                      </button>
                      {hoveredTooltip === 'uploads' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          Uploads
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 9. File Node Icon */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('file')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={() => addNode('file')}
                      className="
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    bg-transparent text-gray-600 dark:text-gray-400
                    hover:bg-gray-100 dark:hover:bg-gray-700
                    transition-all duration-200
                  "
                      >
                        <File size={20} />
                      </button>
                      {hoveredTooltip === 'file' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          File
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>

                    {/* 10. Upload Image Icon */}
                    <div
                      className="relative"
                      onMouseEnter={() => setHoveredTooltip('upload')}
                      onMouseLeave={() => setHoveredTooltip(null)}
                    >
                      <button
                      onClick={handleStartImageUpload}
                      className="
                    w-10 h-10 rounded-lg
                    flex items-center justify-center
                    bg-transparent text-gray-600 dark:text-gray-400
                    hover:bg-gray-100 dark:hover:bg-gray-700
                    transition-all duration-200
                  "
                      >
                        <Upload size={20} />
                      </button>
                      {hoveredTooltip === 'upload' && (
                        <div className="
                          absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2
                          px-2 py-1
                          bg-gray-900 dark:bg-gray-700 text-white text-xs
                          rounded-md whitespace-nowrap
                          z-50
                          pointer-events-none
                        ">
                          Upload
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1
                            border-4 border-transparent border-t-gray-900 dark:border-t-gray-700
                          " />
                        </div>
                      )}
                    </div>
                  </motion.div>
                ) : (
                  // Collapsed - only Plus icon with rounded rectangle shape
                  <motion.button
                    onClick={() => setIsMenuOpen(true)}
                    className="
                      w-12 h-12
                      bg-white dark:bg-gray-800
                      shadow-lg
                      flex items-center justify-center
                      hover:scale-110
                      transition-transform
                      border border-gray-200 dark:border-gray-700
                      rounded-2xl
                    "
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.8, opacity: 0 }}
                    transition={{ duration: 0.2, ease: "easeInOut" }}
                    title="Expand toolbar"
                  >
                    <Plus size={24} className="text-gray-600 dark:text-gray-400" />
                  </motion.button>
                )}
              </AnimatePresence>
            </Panel>
          )}

          {/* Selection Indicator - shows when nodes are selected - REMOVED */}
          {/* {selectedNodesCount > 0 && (
            <Panel position="bottom-left" className="m-4" style={{ left: `${leftPanelOffset}px` }}>
              <div className="bg-blue-600 dark:bg-blue-700 text-white px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
                    <path fillRule="evenodd" d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 100 2h.01a1 1 0 100-2H7zm3 0a1 1 0 100 2h3a1 1 0 100-2h-3z" clipRule="evenodd" />
                  </svg>
                  <span className="font-semibold">
                    {selectedNodesCount} node{selectedNodesCount !== 1 ? 's' : ''} selected
                  </span>
                </div>
                <div className="flex items-center gap-3 text-sm opacity-95 border-l border-blue-500 dark:border-blue-600 pl-4">
                  <div className="flex items-center gap-1.5">
                    <kbd className="px-2 py-0.5 bg-blue-700 dark:bg-blue-800 rounded text-xs font-mono">Del</kbd>
                    <span>delete</span>
                  </div>
                  <span className="opacity-50">•</span>
                  <div className="flex items-center gap-1.5">
                    <kbd className="px-2 py-0.5 bg-blue-700 dark:bg-blue-800 rounded text-xs font-mono">Esc</kbd>
                    <span>clear</span>
                  </div>
                </div>
              </div>
            </Panel>
          )} */}


        </ReactFlow>
      </FocusModeContainer>

      {showScreenshotSelector && (
        <ScreenshotSelector
          onCancel={handleCancelScreenshot}
          onCapture={handleCaptureScreenshot}
        />
      )}

      {/* Share Modal */}
      {canvasDataForShare && (
        <ShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          canvasId={canvasId}
          canvasData={canvasDataForShare}
        />
      )}

      <CanvasSelectionModal
        isOpen={isCanvasSelectionOpen}
        onClose={() => setIsCanvasSelectionOpen(false)}
        onSelect={handleCanvasSelect}
        currentCanvasId={canvasId}
      />

      {/* Uploads Panel Modal */}
      <AnimatePresence>
        {isUploadsPanelOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, x: "-50%", scale: 0.95 }}
            animate={{ opacity: 1, y: 0, x: "-50%", scale: 1 }}
            exit={{ opacity: 0, y: 20, x: "-50%", scale: 0.95 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="fixed bottom-24 left-1/2 z-50 pointer-events-none w-[600px]"
          >
            <div className="pointer-events-auto bg-[#F2F2F2] dark:bg-gray-900 rounded-2xl shadow-2xl w-full h-[500px] flex flex-col relative overflow-hidden border border-white/20">
              {/* Close Button - Top Right */}
              <button
                onClick={() => setIsUploadsPanelOpen(false)}
                className="absolute top-4 right-4 text-red-500 hover:text-red-600 z-10 transition-colors"
              >
                <XCircle className="w-5 h-5" />
              </button>

              {/* Content Container */}
              <div className="p-4 flex flex-col h-full">
                {/* Header Title */}
                <h2 className="text-base font-bold text-black dark:text-white mb-3">Uploaded Files</h2>

                {/* Uploads Panel */}
                <div className="flex-1 overflow-hidden">
                  <CanvasUploadsPanel canvasId={canvasId} userId={userId} />
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={showDeleteModal}
        nodeCount={selectedNodesCount}
        onConfirm={confirmDelete}
        onCancel={() => setShowDeleteModal(false)}
      />

      {/* Node Expansion Overlays - For focus mode */}
      <NodeExpansionOverlays />

      {/* Chat Merge Panel */}
      <ChatMergePanel
        isOpen={isMergePanelOpen}
        onClose={() => setIsMergePanelOpen(false)}
        selectedNodeIds={Array.from(selectedChatNodeIds)}
        onMerge={handleChatMerge}
        nodes={nodes}
      />

      {/* Library Modal */}
      <LibraryModal
        isOpen={showLibraryModal}
        onClose={() => setShowLibraryModal(false)}
        canvasId={canvasId}
        onRestoreBookmark={(bookmark, position) => {
          const flowPosition = reactFlowInstance.screenToFlowPosition(position)
          handleBookmarkDrop(
            {
              id: bookmark.id,
              title: bookmark.title,
              content: bookmark.content,
              nodeId: bookmark.node_id,
              nodeType: bookmark.node_type,
              category: determineBookmarkCategory(bookmark),
              metadata: parseBookmarkMetadata(bookmark),
              createdAt: bookmark.created_at,
              updatedAt: bookmark.updated_at,
            },
            flowPosition
          )
        }}
      />
    </div>
  )
}

/**
 * Main Canvas Editor component wrapper
 * Provides ReactFlowProvider context for the inner component
 * 
 * @export
 */
export default function CanvasEditor(props: CanvasEditorProps) {
  return (
    <ReactFlowProvider>
      <CanvasEditorInner {...props} />
    </ReactFlowProvider>
  )
}
