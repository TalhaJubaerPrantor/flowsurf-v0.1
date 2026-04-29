/**
 * Custom Node Components for React Flow
 *
 * Key Responsibilities:
 * - Provides custom node types with intuitive connection handles
 * - Adds circular plus icons on node sides for edge creation
 * - Handles different node types (input, default, output)
 * - Manages visual feedback for connection states
 *
 * Dependencies: reactflow, React
 * Used by: CanvasEditor component
 */

'use client'

import { useAISettingsStore } from "@/lib/stores/ai-settings-store"

import Image from 'next/image'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Handle, NodeProps, Position, useReactFlow, type Edge, type Node, NodeResizer } from 'reactflow'
import { useThemeStore } from '@/lib/stores/theme-store'
// import type { ReactNode, MouseEvent as ReactMouseEvent } from 'react'
// import { useSimpleNodeContext } from '@/lib/hooks/useSimpleContext'
// import * as pdfjsLib from 'pdfjs-dist'
// import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
// import { uploadFile } from '@/lib/actions/file-storage'
// import { startDocumentProcessing } from '@/lib/actions/document-processing'
import type { Components as MarkdownComponents } from 'react-markdown'
import ReactMarkdown from 'react-markdown'
// import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
// import { vscDarkPlus } from 'react-syntax-highlighter/dist/cjs/styles/prism'
// import ContextPreview from './ContextPreview'
// import type { PromptMode, WebSearchSource } from '@/lib/types/prompt'

// import { Handle, Position, NodeProps, useReactFlow } from "reactflow";
// import Image from "next/image";
// import { useState, useEffect, useRef, } from "react";
import { startDocumentProcessing } from "@/lib/actions/document-processing"
import { uploadFile } from "@/lib/actions/file-storage"
import { useSimpleNodeContext } from "@/lib/hooks/useSimpleContext"
// Two-phase PDF processing: client-side for instant chat
// import { extractPDFTextClientSide } from "@/lib/services/client-pdf-extractor"
// import { chunkText } from "@/lib/services/client-chunking"
// UPGRADED: Use InstantRAG (BM25) for ~50ms indexing instead of embedding-based
// import { getInstantRAG } from "@/lib/services/instant-rag"
import { simpleContextManager } from "@/lib/utils/simple-context-manager"
import dynamic from 'next/dynamic'
import type { PDFDocumentProxy } from "pdfjs-dist" // RenderTask removed
import * as pdfjsLib from "pdfjs-dist"
import type {
  MouseEvent as ReactMouseEvent,
  ReactNode
} from "react"
import { createPortal } from "react-dom"
import { HiArrowLeft } from "react-icons/hi"
// import { GripHorizontal } from "lucide-react"

// Notion-like TipTap Editor
import { NotionEditor } from './NotionEditor'

// import ReactMarkdown from "react-markdown";
// import type { Components as MarkdownComponents } from "react-markdown";
import rehypeKatex from "rehype-katex"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
// import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
// import NodeHeaderWithFocusIcons from "@/components/NodeHeaderWithFocusIcons"
// import NodeHoverActions from '@/components/NodeHoverActions'
import { NotionImportModal } from './NotionImportModal'
import { useNodeActions } from '@/lib/hooks/useNodeActions'

import { useAdvancedFocusModeStore } from "@/lib/stores/advanced-focus-mode-store"
import { useBookmarkStore } from '@/lib/stores/bookmark-store'
import { BetterPDFViewer } from './BetterPDFViewer'
// Removed: triggerNodeEmbedding - not needed for small content nodes
// Embeddings are only used for large FILE documents (PDFs, etc.)
import { triggerImageOCR } from '@/lib/services/image-ocr-service'

interface CustomNodeData extends Record<string, unknown> {
  label?: string;
  canvasId?: string;
  userId?: string;
  nodeType?: string;
  zIndex?: number;
  _responsiveMode?: string;
  _containerWidth?: number;
  _containerHeight?: number;
  deleteNode?: (e?: React.MouseEvent) => void;
  duplicateNode?: (e?: React.MouseEvent) => void;
  bookmarkNode?: (e?: React.MouseEvent) => void;
  isBookmarking?: boolean;
  isDuplicating?: boolean;
  isDeleting?: boolean;
  messages?: any[];
  chatInputDraft?: string;
  currentPage?: number;
  style?: { width?: number; height?: number };
  focusDimensions?: { width?: number; height?: number };
  initialContext?: boolean;
  [key: string]: unknown;
}

// Helper function to get node action handlers - works in both fullscreen and split mode
const useNodeActionsWithSplitModeSupport = (nodeId: string, data: CustomNodeData) => {
  const defaultActions = useNodeActions({ nodeId })

  // If in fullscreen or split mode and action handlers are provided in data, use those
  if ((data._responsiveMode === 'split-screen' || data._responsiveMode === 'fullscreen') && data.deleteNode) {
    return {
      duplicateNode: (e?: React.MouseEvent) => {
        if (data.duplicateNode) data.duplicateNode(e)
        else defaultActions.duplicateNode()
      },
      deleteNode: (e?: React.MouseEvent) => {
        if (data.deleteNode) data.deleteNode(e)
        else defaultActions.deleteNode()
      },
      bookmarkNode: (e?: React.MouseEvent) => {
        if (data.bookmarkNode) data.bookmarkNode(e)
        else defaultActions.bookmarkNode()
      },
      isBookmarking: data.isBookmarking || false,
      isDuplicating: data.isDuplicating || false,
      isDeleting: data.isDeleting || false,
    }
  }

  return defaultActions
}

// Helper function to determine if hover actions should be visible
const _shouldShowHoverActions = (isHovered: boolean, data: CustomNodeData) => {
  // Always show hover actions in split mode for better UX
  return data._responsiveMode === 'split-screen' ? true : isHovered
}

// Helper hook to check if a node is already bookmarked
const useIsNodeBookmarked = (nodeId: string) => {
  const bookmarks = useBookmarkStore((state) => state.bookmarks)
  return useMemo(() => {
    return bookmarks.some((bookmark) => bookmark.node_id === nodeId)
  }, [bookmarks, nodeId])
}
import type { PromptMode, WebSearchSource } from "@/lib/types/prompt"
import {
  ASSISTANT_HTML_CLASS,
  ASSISTANT_MARKDOWN_CLASS,
  ChatSourceMetadata,
  ensureStructuredMarkdown,
  normalizeChatSources,
} from "@/lib/utils/chat-markdown"
import { isHTML, sanitizeHTML } from "@/lib/utils/html-sanitizer"
import { useChildNodeCreator } from "@/lib/hooks/useChildNodeCreator"
import "katex/dist/katex.min.css"
import "katex/dist/katex.min.css"


// Custom CSS for minimal, subtle resize handles
const resizeHandleStyles = `
  /* Subtle resize visuals: hidden by default, shown on hover */
  .react-flow__resize-control,
  .react-flow__resize-control-line,
  .react-flow__resizer-line,
  .react-flow__nodesselection-rect,
  .react-flow__nodesselection,
  .react-flow__resize-line {
    display: initial !important;
    opacity: 0 !important;
    visibility: visible !important;
  }
  /* Hide selection rectangle entirely to avoid visible borders */
  .react-flow__nodesselection-rect {
    display: none !important;
  }
  /* Force controls to be fully invisible (no green borders) when not hovered */
  .react-flow__resize-control {
    background: transparent !important;
    border: 1.5px solid transparent !important;
    box-shadow: none !important;
  }
  .react-flow__resize-line,
  .react-flow__resizer-line,
  .react-flow__resize-control-line {
    border-color: transparent !important;
    background: transparent !important;
    box-shadow: none !important;
  }
  /* Keep hidden even when selected; only reveal on hover */
  .react-flow__node.selected .react-flow__resize-control-line,
  .react-flow__node.selected .react-flow__resizer-line,
  .react-flow__node.selected .react-flow__resize-line {
    opacity: 0 !important;
  }
  .react-flow__node.selected:hover .react-flow__resize-control-line,
  .react-flow__node.selected:hover .react-flow__resizer-line,
  .react-flow__node.selected:hover .react-flow__resize-line {
    opacity: 0.25 !important;
  }
  /* Do NOT reveal on hover; only reveal during active resize */
  .react-flow__node:hover .react-flow__resize-control,
  .react-flow__node:hover .react-flow__resize-control-line,
  .react-flow__node:hover .react-flow__resizer-line,
  .react-flow__node:hover .react-flow__resize-line,
  .react-flow__node:hover .react-flow__resize-handle {
    opacity: 0 !important;
    border-color: transparent !important;
  }
  
  /* Base handle style - small and neutral */
  .react-flow__resize-handle {
    opacity: 0 !important;
    width: 8px !important;
    height: 8px !important;
    border-radius: 4px !important;
    background-color: transparent !important;
    border: 1.5px solid transparent !important; /* hidden by default */
    transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease !important;
    cursor: default !important;
    pointer-events: all !important;
    z-index: 1000 !important;
    position: absolute !important;
  }
  /* Only visible during active resizing */
  /* Hide on selected state unless hovered */
  .react-flow__node.selected .react-flow__resize-handle {
    opacity: 0 !important;
  }
  .react-flow__node.selected:hover .react-flow__resize-handle {
    opacity: 0.35 !important;
    border-color: #9CA3AF !important; /* gray-400 */
  }

  /* Keep handles visible during active resizing for user feedback */
  .react-flow__node.resizing .react-flow__resize-control,
  .react-flow__node.resizing .react-flow__resize-control-line,
  .react-flow__node.resizing .react-flow__resizer-line,
  .react-flow__node.resizing .react-flow__resize-line,
  .react-flow__node.resizing .react-flow__resize-handle {
    opacity: 0.6 !important;
    border-color: #9CA3AF !important;
  }
  .react-flow__node.resizing .react-flow__resize-line,
  .react-flow__node.resizing .react-flow__resizer-line,
  .react-flow__node.resizing .react-flow__resize-control,
  .react-flow__node.resizing .react-flow__resize-control-line {
    display: initial !important;
  }

  /* Hover feedback stronger on direct handle hover */
  .react-flow__resize-handle:hover {
    background-color: rgba(156,163,175,0.2) !important; /* gray-400 */
    border-color: #6B7280 !important; /* gray-600 */
    opacity: 0.6 !important;
    cursor: inherit !important;
  }
  
  /* Edge handles - MUCH WIDER for super easy grabbing */
  .react-flow__resize-handle.left,
  .react-flow__resize-handle.right {
    cursor: ew-resize !important;
  }
  .react-flow__resize-handle.top,
  .react-flow__resize-handle.bottom {
    cursor: ns-resize !important;
  }
  
  /* Corner handles - larger for easier clicking */
  .react-flow__resize-handle.top.left,
  .react-flow__resize-handle.top.right,
  .react-flow__resize-handle.bottom.left,
  .react-flow__resize-handle.bottom.right {
    width: 28px !important;
    height: 28px !important;
    border-radius: 4px !important;
  }
  
  /* Add extended hit area with pseudo-element for even easier grabbing */
  .react-flow__resize-handle::before {
    content: '' !important;
    position: absolute !important;
    top: -6px !important;
    left: -6px !important;
    right: -6px !important;
    bottom: -6px !important;
    cursor: inherit !important;
  }

  /* Corner cursors by diagonal */
  .react-flow__resize-handle.top.left,
  .react-flow__resize-handle.bottom.right {
    cursor: nwse-resize !important;
  }
  .react-flow__resize-handle.top.right,
  .react-flow__resize-handle.bottom.left {
    cursor: nesw-resize !important;
  }
  
  /* Dark mode support */
  .dark .react-flow__resize-handle {
    background-color: transparent !important;
    border: 1.5px solid #6B7280 !important; /* gray-600 */
    z-index: 1000 !important;
  }
  
  .dark .react-flow__resize-handle:hover {
    background-color: rgba(107,114,128,0.25) !important; /* gray-600 */
  }
  
  /* Selection visuals minimal */
  .react-flow__resize-control {
    display: initial !important;
    opacity: 0 !important;
  }
  
  .react-flow__resize-control-line {
    display: initial !important;
    opacity: 0 !important;
  }
  
  .react-flow__resizer-line {
    display: initial !important;
    opacity: 0 !important;
  }
  
  /* Selection rect visible */
  .react-flow__nodesselection-rect {
    display: initial !important;
    opacity: 1 !important;
  }
  
  .react-flow__resize-line {
    display: initial !important;
    opacity: 0 !important;
  }
  
  /* Keep default selection indicators */
  .react-flow__nodesselection {
    display: initial !important;
  }
  
  /* Allow resizer wrapper defaults */
  .react-flow__resize-wrapper { }
  
  /* Smooth resizing - disable transitions during resize for immediate feedback */
  .react-flow__node.resizing,
  .react-flow__node.resizing * {
    transition: none !important;
  }
  
  /* Enable GPU acceleration for smoother resizing */
  .react-flow__node {
    will-change: width, height;
    transform: translateZ(0);
  }
`;

// Inject styles on mount
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const styleId = 'react-flow-resize-handle-styles';
  const existing = document.getElementById(styleId) as HTMLStyleElement | null;
  if (existing) {
    // Always refresh styles so hot reload picks up updates
    existing.textContent = resizeHandleStyles;
    // Re-append to end of <head> to maximize priority
    document.head.appendChild(existing);
  } else {
    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.textContent = resizeHandleStyles;
    document.head.appendChild(styleEl);
  }
}
import { Bookmark, BookmarkCheck, Columns, Copy, Download, Maximize2, Save, Trash2, Upload, FileText, ChevronDown, ChevronUp, FolderOpen, RotateCw, ThumbsUp, Filter, ArrowUp, CloudUpload, Globe, Plus } from 'lucide-react'
import { nanoid } from 'nanoid'
import { vscDarkPlus } from "react-syntax-highlighter/dist/cjs/styles/prism"
import { ChatLoader } from "./ChatLoader"
import ContextPreview from "./ContextPreview"
import { CanvasNode } from "./nodes/CanvasNode"
import { ContextSourceBadge, ContextSource } from './context/ContextSourceBadge';
import { ContextProvenanceModal } from './context/ContextProvenanceModal';

// Editor configuration types (TipTap handles its own config)


const isWebSearchSource = (value: unknown): value is WebSearchSource => {
  if (typeof value !== "object" || value === null) return false;
  const record = value as CustomNodeData;
  return typeof record.url === "string" && typeof record.title === "string";
};

const sanitizeSources = (value: unknown): WebSearchSource[] => {
  if (!Array.isArray(value)) return [];
  return value.filter(isWebSearchSource).map((source) => ({ ...source }));
};

const PROMPT_MODE_CONFIGS: Array<{
  id: PromptMode;
  label: string;
  description: string;
  placeholder: string;
}> = [
    {
      id: "general",
      label: "General Query",
      description: "General questions using AI knowledge",
      placeholder: "Ask me anything...",
    },
    {
      id: "web_search",
      label: "Web Search",
      description: "Search the web for current information",
      placeholder: "Search the web...",
    },
    {
      id: "code_generation",
      label: "Code Generation",
      description: "Generate and explain code",
      placeholder: "Describe the code you need...",
    },
    {
      id: "data_analysis",
      label: "Data Analysis",
      description: "Analyze data and provide insights",
      placeholder: "Describe your data analysis task...",
    },
    {
      id: "document_summary",
      label: "Document Summary",
      description: "Summarize documents and content",
      placeholder: "Paste content to summarize...",
    },
    {
      id: "translation",
      label: "Language Translation",
      description: "Translate between languages",
      placeholder: "Enter text to translate...",
    },
    {
      id: "writing",
      label: "Writing Assistant",
      description: "Creative and professional writing",
      placeholder: "Describe what you want to write...",
    },
  ];

// const ENABLE_PDF_TEXT_LAYER = true;
const EMPTY_ANNOTATIONS: unknown[] = [];
type PdfTextLayerTask = {
  cancel: () => void
  promise: Promise<void>
}

// Configure PDF.js worker
if (typeof window !== "undefined") {
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js`;
}

// Custom Input Node Component
export function InputNode({ data, isConnectable, id }: NodeProps) {
  const { setNodes } = useReactFlow()
  const [isHovered, setIsHovered] = useState(false);
  const nodeContainerRef = useRef<HTMLDivElement>(null)

  const handleDelete = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    event.preventDefault()
    setNodes((nodes) => nodes.filter((node) => node.id !== id))
  }

  // InputNode doesn't need context management - it's just a connection point

  return (
    <div className="relative">
      <NodeResizer
        isVisible={true}
        minWidth={280}
        minHeight={180}
        color="#D1D5DB"
        handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
        lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
        onResize={(_, params) => {
          const { width, height } = params;
          if (nodeContainerRef.current) {
            nodeContainerRef.current.style.width = `${width}px`;
            nodeContainerRef.current.style.height = `${height}px`;
          }
        }}
        onResizeEnd={(_, params) => {
          const { width, height } = params;
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    height,
                  },
                }
                : node
            )
          );
        }}
      />

      {/* Resize Handle Indicator removed for a subtler UI */}

      <div
        ref={nodeContainerRef}
        className={`
          group relative bg-white
          px-8 py-6 ${data._responsiveMode ? 'rounded-none shadow-none' : 'rounded-xl shadow-lg'}
          min-w-[280px] max-w-[350px]
          border border-gray-200
          transition-all duration-200
          ${data._responsiveMode ? '' : 'hover:shadow-xl hover:border-gray-300'}
        `}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <button
          type="button"
          aria-label="Delete node"
          onMouseDown={(event) => {
            event.stopPropagation()
          }}
          onClick={handleDelete}
          className="
          absolute top-3 right-3
          w-7 h-7 rounded-full
          bg-red-500 text-white text-sm font-bold
          flex items-center justify-center
          shadow-md
          hover:bg-red-600
          focus:outline-none focus:ring-2 focus:ring-red-400 focus:ring-offset-2
          transition-opacity duration-150
          opacity-0 group-hover:opacity-100 focus:opacity-100
          z-[110]
        "
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
        </button>

        <Handle
          type="source"
          position={Position.Left}
          id={`${id}-source-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        {/* Left side handles - source and target */}
        <Handle
          type="source"
          position={Position.Left}
          id="connection-left"
          isConnectable={isConnectable}
          className={`
          !absolute !left-0 !top-1/2 !transform !-translate-x-1/2 !-translate-y-1/2
          !w-12 !h-12 !bg-white !rounded-full !shadow-lg !border-2 !border-gray-300
          hover:!border-purple-500 hover:!shadow-xl hover:!bg-purple-50
          !transition-all !duration-200 !ease-in-out
          !cursor-pointer
          !flex !items-center !justify-center
          !z-[100]
          group
          ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}
        `}
          style={{
            opacity: isHovered ? 1 : 0.8,
          }}
        >
          <div
            className="
          absolute inset-0 flex items-center justify-center
          text-gray-400 group-hover:text-purple-600 text-2xl font-bold
          transition-colors duration-200
          pointer-events-none
        "
          >
            +
          </div>
        </Handle>

        <Handle
          type="target"
          position={Position.Left}
          id="connection-left"
          isConnectable={isConnectable}
          className={`!absolute !left-0 !top-1/2 !transform !-translate-x-1/2 !-translate-y-1/2 !opacity-0 !pointer-events-none ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        {/* Right side handles - source and target */}
        <Handle
          type="source"
          position={Position.Right}
          id="connection-right"
          isConnectable={isConnectable}
          className={`
          !absolute !right-0 !top-1/2 !transform !translate-x-1/2 !-translate-y-1/2
          !w-12 !h-12 !bg-white !rounded-full !shadow-lg !border-2 !border-gray-300
          hover:!border-purple-500 hover:!shadow-xl hover:!bg-purple-50
          !transition-all !duration-200 !ease-in-out
          !cursor-pointer
          !flex !items-center !justify-center
          !z-[100]
          group
          ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}
        `}
          style={{
            opacity: isHovered ? 1 : 0.8,
          }}
        >
          <div
            className="
          absolute inset-0 flex items-center justify-center
          text-gray-400 group-hover:text-purple-600 text-2xl font-bold
          transition-colors duration-200
          pointer-events-none
        "
          >
            +
          </div>
        </Handle>

        <Handle
          type="target"
          position={Position.Right}
          id="connection-right"
          isConnectable={isConnectable}
          className={`!absolute !right-0 !top-1/2 !transform !translate-x-1/2 !-translate-y-1/2 !opacity-0 !pointer-events-none ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        {/* Top and Bottom handles */}
        <Handle
          type="target"
          position={Position.Top}
          id="connection-top"
          style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Top}
          id={`${id}-source-top`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id="connection-bottom"
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Bottom}
          id={`${id}-target-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        <div className="drag-handle flex items-center gap-3 mb-3 cursor-grab active:cursor-grabbing">
          <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
          <div className="text-base font-semibold text-gray-900">
            {data.label}
          </div>
        </div>
        <div className="nodrag nopan text-sm text-gray-500 leading-relaxed">
          Bidirectional connections
        </div>

        {/* Additional content area */}
        <div className="nodrag nopan mt-4 pt-3 border-t border-gray-100">
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <svg
              className="w-3 h-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
              />
            </svg>
            Functional node
          </div>
        </div>
      </div>
    </div>
  );
}

// Inline Rename Component for Node Labels
function InlineRenameLabel({
  label,
  nodeId,
  setNodes,
  className = ''
}: {
  label: string
  nodeId: string
  setNodes: (payload: Node[] | ((nds: Node[]) => Node[])) => void
  className?: string
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editedLabel, setEditedLabel] = useState(label)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setEditedLabel(label)
  }, [label])

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    setIsEditing(true)
  }

  const handleBlur = () => {
    saveLabel()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      saveLabel()
    } else if (e.key === 'Escape') {
      setEditedLabel(label)
      setIsEditing(false)
    }
  }

  const saveLabel = () => {
    const trimmedLabel = editedLabel.trim()
    if (trimmedLabel && trimmedLabel !== label) {
      setNodes((nds: Node[]) =>
        nds.map((node) =>
          node.id === nodeId
            ? {
              ...node,
              data: {
                ...node.data,
                label: trimmedLabel,
              },
            }
            : node
        )
      )
      // Dispatch event for CanvasEditor to save
      window.dispatchEvent(
        new CustomEvent('update-node-data', {
          detail: {
            id: nodeId,
            data: { label: trimmedLabel },
          },
        })
      )
    } else if (!trimmedLabel) {
      setEditedLabel(label)
    }
    setIsEditing(false)
  }

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={editedLabel}
        onChange={(e) => setEditedLabel(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
        className={`${className} bg-white dark:bg-gray-800 border border-blue-400 rounded px-1 py-0.5 outline-none focus:ring-2 focus:ring-blue-300 text-sm font-semibold uppercase tracking-wide`}
        maxLength={50}
      />
    )
  }

  return (
    <span
      className={`${className} cursor-text select-none`}
      onDoubleClick={handleDoubleClick}
      title="Double-click to rename"
    >
      {label}
    </span>
  )
}

// Custom Default Node Component
export function DefaultNode({ data, isConnectable, id, selected }: NodeProps) {
  const {
    duplicateNode,
    deleteNode,
    bookmarkNode,
    isBookmarking,
    isDuplicating,
    isDeleting,
  } = useNodeActions({ nodeId: id })
  const isBookmarked = useIsNodeBookmarked(id)

  const { enterFocusFull, enterFocusHalf } = useAdvancedFocusModeStore()
  const { setNodes } = useReactFlow()
  const nodeContainerRef = useRef<HTMLDivElement>(null)

  const handleFullFocus = (e: React.MouseEvent) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusFull(id, canvasState)
  }

  const handleSplitFocus = (e: React.MouseEvent) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusHalf(id, 'left', canvasState)
  }

  const [isHovered, setIsHovered] = useState(false);

  // Simple context management for DefaultNode
  const { summary: _contextSummary } = useSimpleNodeContext(
    id,
    "default",
    selected
  );

  return (
    <div className="relative">
      <NodeResizer
        isVisible={true}
        minWidth={280}
        minHeight={220}
        color="#D1D5DB"
        handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
        lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
        onResize={(_, params) => {
          const { width, height } = params;
          // Update local styles immediately for smoothness
          if (nodeContainerRef.current) {
            nodeContainerRef.current.style.width = `${width}px`;
            nodeContainerRef.current.style.height = `${height}px`;
          }
          // Mirror ChatNode by keeping the wrapper style in sync during drag
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    height,
                  },
                }
                : node
            )
          );
        }}
        onResizeEnd={(_, params) => {
          const { width, height } = params;
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    height,
                  },
                  data: {
                    ...node.data,
                    focusDimensions: { width, height },
                  },
                }
                : node
            )
          );
        }}
      />

      {/* Resize Handle Indicator removed for a subtler UI */}

      {/* Header Bar - Outside Node */}
      <div
        className={`drag-handle bg-transparent border-transparent ${data._responsiveMode ? 'rounded-none' : 'rounded-t-xl'} px-3 py-2.5 flex items-center justify-between gap-2 z-[250] cursor-grab active:cursor-grabbing`}
        style={{
          width: 'min(350px, 100%)',
          marginBottom: '-1px',
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* 3x3 Dot Grid Icon */}
          <svg className="w-4 h-4 text-gray-400 dark:text-gray-500 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
            <circle cx="3" cy="3" r="1.5" />
            <circle cx="8" cy="3" r="1.5" />
            <circle cx="13" cy="3" r="1.5" />
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="13" cy="8" r="1.5" />
            <circle cx="3" cy="13" r="1.5" />
            <circle cx="8" cy="13" r="1.5" />
            <circle cx="13" cy="13" r="1.5" />
          </svg>
          <InlineRenameLabel
            label={data.label || 'NODE'}
            nodeId={id}
            setNodes={setNodes}
            className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate"
          />
        </div>

        {/* Buttons Container - Visible only on hover */}
        <div className={`flex items-center gap-2 flex-shrink-0 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
          {(data as any).nodeType !== 'research' && (
            <>
              {/* Split View Button */}
              <button
                onClick={handleSplitFocus}
                className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
                title="Split view - Node takes 50% canvas"
                aria-label="Split view focus"
              >
                <Columns className="w-3.5 h-3.5" strokeWidth={2} />
              </button>

              {/* Bookmark Button */}
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  bookmarkNode()
                }}
                disabled={isBookmarking}
                className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                title="Bookmark node"
                aria-label="Bookmark node"
              >
                {isBookmarking ? (
                  <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
                ) : isBookmarked ? (
                  <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={2} fill="currentColor" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" strokeWidth={2} />
                )}
              </button>

              {/* Copy/Duplicate Button */}
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  duplicateNode()
                }}
                disabled={isDuplicating}
                className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                title="Duplicate node"
                aria-label="Duplicate node"
              >
                {isDuplicating ? (
                  <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={2} />
                )}
              </button>

              {/* Full Focus Button */}
              <button
                onClick={handleFullFocus}
                className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
                title="Full focus - Node takes entire viewport"
                aria-label="Full screen focus"
              >
                <Maximize2 className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </>
          )}

          {/* Delete Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              deleteNode()
            }}
            disabled={isDeleting}
            className={`w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm`}
            title="Delete node"
            aria-label="Delete node"
          >
            {isDeleting ? (
              <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>
        </div>
      </div>

      <div
        ref={nodeContainerRef}
        className={`
          group relative bg-white dark:bg-gray-800
          ${data._responsiveMode ? 'rounded-none shadow-none' : 'rounded-xl shadow-lg'}
          min-w-[280px] max-w-[350px]
          border-2
          transition-all duration-200
          ${data._responsiveMode ? '' : 'hover:shadow-xl'}
          flex flex-col
          ${selected
            ? "border-blue-500 dark:border-blue-400 shadow-2xl"
            : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
          }
        `}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Content */}
        <div className="nodrag nopan p-6">
          <div className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed mb-4">
            Single connection point
          </div>

          {/* Additional content area */}
          <div className="pt-3 border-t border-gray-100 dark:border-gray-700">
            <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500">
              <svg
                className="w-3 h-3"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
                />
              </svg>
              Functional node
            </div>
          </div>
        </div>

        {/* Standard Handles - All 4 sides */}
        <Handle
          type="source"
          position={Position.Left}
          id={`${id}-source-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Left}
          id="connection"
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Right}
          id="connection"
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Right}
          id={`${id}-target-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Top}
          id="connection-top"
          style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Top}
          id={`${id}-source-top`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id="connection-bottom"
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Bottom}
          id={`${id}-target-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        {/* Visual Handles - Left and Right sides only */}
        <Handle
          type="source"
          position={Position.Left}
          id="connection-left"
          isConnectable={isConnectable}
          className={`!absolute !left-0 !top-1/2 !transform !-translate-x-1/2 !-translate-y-1/2 !z-[200] ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          style={{
            opacity: isHovered ? 1 : 0.8,
          }}
        >
        </Handle>

        <Handle
          type="target"
          position={Position.Left}
          id="connection-left"
          isConnectable={isConnectable}
          className={`!absolute !left-0 !top-1/2 !transform !-translate-x-1/2 !-translate-y-1/2 !opacity-0 !pointer-events-none ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        <Handle
          type="source"
          position={Position.Right}
          id="connection-right"
          isConnectable={isConnectable}
          className={`!absolute !right-0 !top-1/2 !transform !translate-x-1/2 !-translate-y-1/2 !z-[200] ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          style={{
            opacity: isHovered ? 1 : 0.8,
          }}
        >
        </Handle>

        <Handle
          type="target"
          position={Position.Right}
          id="connection-right"
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
      </div>
    </div>
  );
}

// Custom Chat Node Component
export function ChatNode({ data, isConnectable, id, selected }: NodeProps) {
  const { setNodes, setEdges, getNodes, getEdges } = useReactFlow();
  const [isHovered, setIsHovered] = useState(false);
  // Use selector for better performance and safety
  const isLowCostMode = useAISettingsStore((state) => state.isLowCostMode);
  const [messages, setMessages] = useState<
    Array<{
      role: "user" | "assistant";
      content: string;
      sources?: ChatSourceMetadata[];
    }>
  >([]);

  // Initialize from data prop - simple and reliable
  const [inputValue, setInputValue] = useState((data.chatInputDraft as string) || "");
  const lastPersistedValueRef = useRef((data.chatInputDraft as string) || "");

  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);

  // Models list state (compact selector shown in the input area)
  const [models] = useState([
    { id: 'gpt-5-mini', label: 'GPT-5 Mini', tier: 'moderate', logo: '֎' },
    { id: 'claude-4.5', label: 'Claude Sonnet 4.5', tier: 'moderate', logo: '✶' },
    { id: 'gemini-2.5', label: 'Gemini 2.5 Flash', tier: 'moderate', logo: '✦' },
    { id: 'gemini-3-pro', label: 'Gemini 3 Pro', tier: 'moderate', logo: '✦' },
  ]);
  const [selectedModel, setSelectedModel] = useState(models.find(m => m.id === 'gemini-3-pro') || models[0]);
  const [_modelDropdownOpen, _setModelDropdownOpen] = useState(false);
  const [_connectedFiles, setConnectedFiles] = useState<
    Array<{
      node_id: string;
      file_name: string;
      file_type: string;
      file_url?: string;
    }>
  >([]);

  const nodeData = data as CustomNodeData;
  const canvasId =
    typeof nodeData.canvasId === 'string' ? nodeData.canvasId : undefined;
  const nodeLabel =
    typeof nodeData.label === 'string' ? nodeData.label : 'Chat node';
  const semanticType =
    typeof nodeData.nodeType === 'string' ? nodeData.nodeType : 'chat';
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const nodeContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const {
    duplicateNode,
    deleteNode,
    bookmarkNode,
    isBookmarking,
    isDuplicating,
    isDeleting,
  } = useNodeActionsWithSplitModeSupport(id, data)
  const isBookmarked = useIsNodeBookmarked(id)

  // Context Visualization State
  const [contextMetadata, setContextMetadata] = useState<{
    sources: ContextSource[];
    confidence: number;
    queryId: string | null;
  } | null>(null);
  const [isProvenanceModalOpen, setIsProvenanceModalOpen] = useState(false);

  const { enterFocusFull, enterFocusHalf } = useAdvancedFocusModeStore()

  const handleFullFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusFull(id, canvasState)
  }

  const handleSplitFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusHalf(id, 'left', canvasState)
  }

  // Handle node body click for interaction
  const _activateNode = useCallback(() => {
    // Node is always ready for interaction
    // No need to manage active state or draggability
  }, []);

  const handleNodeBodyClick = (_e: React.MouseEvent<HTMLDivElement>) => {
    // Allow normal interaction with node content
    // Dragging is controlled by drag-handle class on header
  };

  // Handle mouse down on main container
  const handleMouseDown = (_e: React.MouseEvent<HTMLDivElement>) => {
    // Dragging is controlled by drag-handle class on header
    // Content area has nodrag class to prevent dragging from there
  };

  // No need for complex drag state management
  // ReactFlow's drag-handle class handles everything

  // Check if node has custom dimensions from Focus Mode (stored in data like NoteNode)
  const focusDimensionsData = (data as CustomNodeData).focusDimensions as
    { width?: number; height?: number } | undefined;

  // Check if we're in responsive mode (fullscreen or split-screen focus mode)
  const isResponsiveMode = (data as CustomNodeData)._responsiveMode === 'fullscreen' ||
    (data as CustomNodeData)._responsiveMode === 'split-screen';
  const containerWidth = (data as CustomNodeData)._containerWidth as number | undefined;
  const containerHeight = (data as CustomNodeData)._containerHeight as number | undefined;

  // In responsive modes, size the node based on the container; otherwise fall back to normal sizing
  const nodeWidth = isResponsiveMode && containerWidth
    ? Math.max(
      containerWidth - (data._responsiveMode === 'split-screen' ? 8 : 16),
      data._responsiveMode === 'split-screen' ? 300 : 400
    ) // Split-screen: smaller min-width & padding
    : (data.style?.width ??
      (typeof focusDimensionsData?.width === "number"
        ? focusDimensionsData.width
        : 600));

  const nodeHeight = isResponsiveMode && containerHeight
    ? Math.max(
      containerHeight - (data._responsiveMode === 'split-screen' ? 8 : 16),
      data._responsiveMode === 'split-screen' ? 200 : 300
    ) // Split-screen: smaller min-height & padding
    : (data.style?.height ??
      (typeof focusDimensionsData?.height === "number"
        ? focusDimensionsData.height
        : 700));

  // Simple context management
  const { summary: _contextSummary, contexts, refreshContext } = useSimpleNodeContext(
    id,
    "chat",
    selected
  );

  // Extract PDF selection from connected file nodes
  const pdfSelectionContext = useMemo(() => {
    if (!contexts || contexts.length === 0) return null;

    // Find PDF selection from connected file nodes
    for (const ctx of contexts) {
      if (ctx.nodeType === 'file' && ctx.metadata) {
        const metadata = ctx.metadata as CustomNodeData;
        if (metadata.pdfSelection && typeof metadata.pdfSelection === 'object') {
          const selection = metadata.pdfSelection as { text: string; page: number; section?: string; line?: number };
          if (selection.text && selection.text.trim().length > 0) {
            return {
              text: selection.text,
              page: selection.page,
              section: selection.section,
              line: selection.line,
              fileName: typeof metadata.fileName === 'string' ? metadata.fileName : 'PDF'
            };
          }
        }
      }
    }
    return null;
  }, [contexts]);

  // Listen for PDF selection changes from connected file nodes and refresh context
  useEffect(() => {
    const handlePdfSelectionChange = (event: Event) => {
      const customEvent = event as CustomEvent;
      const { nodeId } = customEvent.detail || {};

      // Check if this selection is from a connected file node
      const reactFlowInstance = window.reactFlowInstance;
      if (reactFlowInstance) {
        const edges = reactFlowInstance.getEdges();
        const isConnected = edges.some(edge => edge.source === nodeId && edge.target === id);

        if (isConnected) {
          console.log('🔄 PDF selection changed in connected file node, refreshing context for chat node:', id);
          // Small delay to ensure node data is updated
          setTimeout(() => {
            refreshContext();
          }, 100);
        }
      }
    };

    window.addEventListener('pdfSelectionChanged', handlePdfSelectionChange);
    return () => {
      window.removeEventListener('pdfSelectionChanged', handlePdfSelectionChange);
    };
  }, [id, refreshContext]);

  // Persist chat input draft (debounced) - update node data which triggers save
  useEffect(() => {
    const timer = setTimeout(() => {
      // Don't sync if the value hasn't changed from what we last persisted
      if (inputValue === lastPersistedValueRef.current) return;

      console.log('💬 [ChatNode] Persisting draft:', { id, draft: inputValue });
      lastPersistedValueRef.current = inputValue;

      // Update node data directly - this will trigger CanvasEditor save
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                chatInputDraft: inputValue,
              },
            }
            : node
        )
      );
    }, 500);

    return () => clearTimeout(timer);
  }, [inputValue, id, setNodes]);

  // Sync input value when data changes externally (e.g., after page reload from DB)
  useEffect(() => {
    const externalDraft = (data.chatInputDraft as string) || "";
    // Only restore if the external value is different from our local value AND our last persisted value
    // This prevents "echo" synchronization from overwriting active typing
    if (externalDraft && externalDraft !== inputValue && externalDraft !== lastPersistedValueRef.current) {
      console.log('📥 [ChatNode] Restoring from external change:', { id, draft: externalDraft });
      setInputValue(externalDraft);
      lastPersistedValueRef.current = externalDraft;
    }
  }, [data.chatInputDraft, id, inputValue]);

  // Initialize and load messages from node data
  useEffect(() => {
    // Initialize messages array if not present
    if (!Array.isArray(data.messages)) {
      console.log('🔧 ChatNode: Initializing messages array', { id });
      setNodes((nds) =>
        nds.map((n) => {
          if (n.id === id) {
            return {
              ...n,
              data: {
                ...n.data,
                messages: [],
              },
            };
          }
          return n;
        })
      );
      setMessages([]);
    } else if (data.messages && Array.isArray(data.messages)) {
      const normalizedMessages = (data.messages as Array<Record<string, unknown>>).map((message) => {
        if (!message || typeof message !== "object") {
          return {
            role: "assistant" as const,
            content: "",
            sources: [] as ChatSourceMetadata[],
          };
        }

        if (message.role === "user") {
          return {
            role: "user" as const,
            content: String(message.content ?? ""),
          };
        }

        const normalizedSources = normalizeChatSources(message.sources);
        const structuredContent = ensureStructuredMarkdown(
          String(message.content ?? ""),
          normalizedSources,
        );

        return {
          role: "assistant" as const,
          content: structuredContent,
          sources: normalizedSources,
        };
      });

      setMessages(normalizedMessages);
    }
  }, [data.messages, id, setNodes]);




  // Auto-scroll to bottom only when loading (streaming response)
  useEffect(() => {
    if (isLoading && messagesContainerRef.current) {
      // Use scrollTop instead of scrollIntoView to prevent viewport jumping
      messagesContainerRef.current.scrollTop =
        messagesContainerRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  // Get connected files when component mounts
  useEffect(() => {
    const getConnectedFiles = async () => {
      try {
        // Get userId and canvasId from node data
        const userId = data.userId as string;
        const canvasId = data.canvasId as string;

        // Skip if required parameters are missing
        if (!userId || !canvasId) {
          console.warn("Missing userId or canvasId for connected files fetch");
          return;
        }

        const response = await fetch(
          `/api/connected-files/${id}?user_id=${userId}&canvas_id=${canvasId}`
        );
        if (response.ok) {
          const data = await response.json();
          setConnectedFiles(data.connected_files || []);
        } else {
          console.warn(
            "Failed to fetch connected files:",
            response.status,
            response.statusText
          );
          setConnectedFiles([]);
        }
      } catch (error) {
        console.error("Error getting connected files:", error);
      }
    };

    getConnectedFiles();
  }, [id, data.userId, data.canvasId]);

  const handleSendMessage = useCallback(async (overrideContent?: string) => {
    const contentToSend = typeof overrideContent === 'string' ? overrideContent : inputValue;

    console.log('🔵 ChatNode: handleSendMessage called', { contentToSend, isLoading, id });

    if (!contentToSend.trim() || isLoading) {
      console.log('⚠️ ChatNode: Send blocked', { hasInput: !!contentToSend.trim(), isLoading });
      return;
    }

    const userMessage = { role: "user" as const, content: contentToSend };
    const currentMessages = Array.isArray(messages) ? messages : [];
    const newMessages = [...currentMessages, userMessage];
    setMessages(newMessages);
    setInputValue("");
    setIsLoading(true);
    setIsStreaming(false);

    console.log('🚀 ChatNode: Sending message', {
      message: contentToSend,
      id,
      userId: data.userId,
      canvasId: data.canvasId,
      model: selectedModel?.id
    });

    // Update node data with user message
    try {
      // Create assistant message placeholder
      const assistantMessage = {
        role: "assistant" as const,
        content: "",
        sources: [] as ChatSourceMetadata[],
      };
      const messagesWithAssistant = [...newMessages, assistantMessage];

      // Update both local state and React Flow node data with assistant placeholder included
      setMessages(messagesWithAssistant);
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                messages: messagesWithAssistant,
              },
            }
            : node
        )
      );

      // Stream response from AI backend
      // Note: connectedFileIds will be automatically determined by the RAG service
      const requestBody = {
        query: contentToSend,
        chatNodeId: id,
        model: selectedModel?.id,
        isLowCostMode: isLowCostMode === true // Strict true check ensures boolean
      };

      console.log('📡 ChatNode: Calling API', { endpoint: '/api/chat/stream', requestBody });

      const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });

      console.log('📥 ChatNode: API response', { ok: response.ok, status: response.status, statusText: response.statusText });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        console.error('❌ ChatNode: API error', { status: response.status, errorText });
        throw new Error(`HTTP error! status: ${response.status} - ${errorText}`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("No response stream available");
      }

      let assistantContent = "";
      const rawSources: unknown[] = [];
      let streamError: string | null = null;

      // Read streaming response
      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        const chunk = new TextDecoder().decode(value);
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));

              if ((data.type === "content" || data.type === "text") && data.content) {
                setIsStreaming(true);
                assistantContent += data.content;

                // Store the current content value to avoid closure issues
                let currentContent = assistantContent;

                // CRITICAL: Strip any "**Sources:**" that appears during streaming
                if (currentContent.includes('**Sources:**') || currentContent.includes('**Source:**')) {
                  const sourcesIndex = currentContent.search(/\*\*Sources?:\*\*/i);
                  if (sourcesIndex !== -1) {
                    currentContent = currentContent.substring(0, sourcesIndex).trim();
                  }
                }

                // Update assistant message in real-time
                setMessages((prev) => {
                  const updated = [...prev];
                  const lastMessage = updated[updated.length - 1];
                  if (lastMessage && lastMessage.role === "assistant") {
                    // Create a new message object to ensure React detects the change
                    updated[updated.length - 1] = {
                      ...lastMessage,
                      content: currentContent,
                    };
                  }
                  return updated;
                });
              } else if (data.type === "thinking") {
                // AI is thinking/searching - could show a loading indicator
                console.log("🤔 AI:", data.content);
              } else if (data.type === "sources" && data.sources) {
                // Multiple sources returned at once
                rawSources.push(...data.sources);
                console.log("📚 Found sources:", data.sources.length);
              } else if (data.type === "source" && data.source) {
                // Single source (legacy support)
                rawSources.push(data.source);
              } else if (data.type === "context_metadata" && data.metadata) {
                // NEW: Capture context metadata for visualization
                console.log("📊 Context metadata:", data.metadata);
                const sources: ContextSource[] = [];
                if (data.metadata.memoryCount > 0) sources.push('memory');
                if (data.metadata.documentCount > 0) sources.push('documents');
                if (data.metadata.graphNodeCount > 0) sources.push('graph');

                setContextMetadata({
                  sources,
                  confidence: data.metadata.confidence || 0.8,
                  queryId: data.metadata.queryId || null,
                });
              } else if (data.type === "error") {
                // Capture error and break gracefully instead of throwing
                streamError = data.content || "Unknown error";
                console.error("❌ Stream error received:", streamError);
                break;
              } else if (data.type === "done") {
                // Stream complete
              } else {
                console.log(
                  "Frontend: Received unknown chunk type:",
                  data.type,
                  data
                );
              }
            } catch (parseError) {
              console.error("Error parsing SSE data:", parseError);
            }
          }
        }

        // Break outer loop if error was encountered
        if (streamError) break;
      }

      // If there was a stream error, throw it to be handled by outer catch
      if (streamError) {
        throw new Error(streamError);
      }

      // Final update with sources and content
      const finalContent = assistantContent;
      const normalizedSources = normalizeChatSources(rawSources);
      const structuredContent = ensureStructuredMarkdown(
        finalContent,
        normalizedSources
      );

      // Create the final messages array with updated content and sources
      const finalMessages = [
        ...newMessages,
        {
          role: "assistant" as const,
          content: structuredContent,
          sources: normalizedSources,
        },
      ];

      // Update local state
      setMessages(finalMessages);

      // Update node data with final messages (this prevents the useEffect from overwriting the state)
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                messages: finalMessages,
              },
            }
            : node
        )
      );
    } catch (error) {
      console.error("❌ ChatNode: Error sending message:", error);

      const errorText = error instanceof Error ? error.message : "Failed to get response";

      // Add error message
      const errorMessage = {
        role: "assistant" as const,
        content: `Sorry, I encountered an error: ${errorText}\n\nPlease check:\n- Your internet connection\n- The console for detailed errors\n- That the chat API is running`,
      };
      const messagesWithError = [...newMessages, errorMessage];
      setMessages(messagesWithError);

      // Update node data with error
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                messages: messagesWithError,
              },
            }
            : node
        )
      );
    } finally {
      setIsLoading(false);
      setIsStreaming(false);
      console.log('✅ ChatNode: Send complete', { id });
    }
  }, [inputValue, isLoading, messages, data, id, selectedModel, setNodes, isLowCostMode]);
  // Helper function to extract plain text from HTML or markdown content
  const extractPlainText = useCallback((content: string): string => {
    // Check if content is HTML
    if (isHTML(content)) {
      // Create a temporary div to parse HTML
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = content;
      return tempDiv.textContent || tempDiv.innerText || '';
    }
    // For markdown, remove common markdown syntax
    return content
      .replace(/#{1,6}\s/g, '') // Remove headers
      .replace(/\*\*(.+?)\*\*/g, '$1') // Remove bold
      .replace(/\*(.+?)\*/g, '$1') // Remove italic
      .replace(/\[(.+?)\]\(.+?\)/g, '$1') // Remove links, keep text
      .replace(/`{1,3}(.+?)`{1,3}/g, '$1') // Remove code blocks
      .replace(/^[-*+]\s/gm, '') // Remove list markers
      .replace(/^>\s/gm, '') // Remove blockquotes
      .trim();
  }, []);

  // Helper function to copy message content to clipboard (plain text only)
  const handleCopyMessage = useCallback(async (content: string) => {
    const plainText = extractPlainText(content);
    try {
      await navigator.clipboard.writeText(plainText);
    } catch (err) {
      console.error("Failed to copy text: ", err);
      // Fallback for older browsers
      const textArea = document.createElement("textarea");
      textArea.value = plainText;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
    }
  }, [extractPlainText]);

  // Handle initialContext for child nodes created from PDF selections
  // Helper function to create a branched chat node with only the clicked message
  const handleBranchChat = useCallback((messageIndex: number) => {
    // Only include the clicked message in the branched chat
    const clickedMessage = messages[messageIndex];
    const branchedMessages = [clickedMessage];

    // Calculate position for new node (to the right of current node)
    // Get position from React Flow instance, not from data
    const nodes = getNodes();
    const currentNode = nodes.find((n: Node) => n.id === id);
    const currentX = (currentNode?.position?.x || 0) + 400;
    const currentY = currentNode?.position?.y || 0;

    const newNodeId = `chat-${nanoid()}`;
    const newNode = {
      id: newNodeId,
      type: "chat",
      position: { x: currentX, y: currentY },
      data: {
        label: "Branched Chat", // Changed from "Chat node" to "Branched Chat"
        canvasId: nodeData.canvasId,
        userId: nodeData.userId,
        messages: branchedMessages,
        isBranched: true // Mark as branched for UI indication
      }
    };

    // Create edge from current node to branched node
    const newEdge = {
      id: `edge-${id}-${newNodeId}`,
      source: id,
      target: newNodeId,
      type: "smoothstep"
    };

    setNodes((nodes) => [...nodes, newNode]);
    setEdges((edges) => [...edges, newEdge]);
  }, [messages, nodeData, id, setNodes, setEdges, getNodes]);

  // Helper function to export message to a new note node
  const _handleExportToNote = useCallback((content: string) => {
    const plainText = extractPlainText(content);

    // Calculate position for new node (below current node)
    // Get position from React Flow instance, not from data
    const nodes = getNodes();
    const currentNode = nodes.find((n: Node) => n.id === id);
    const currentX = currentNode?.position?.x || 0;
    const currentY = (currentNode?.position?.y || 0) + 400;

    const newNodeId = `note-${nanoid()}`;
    const newNode = {
      id: newNodeId,
      type: "note",
      position: { x: currentX, y: currentY },
      data: {
        label: "Note",
        canvasId: nodeData.canvasId,
        userId: nodeData.userId,
        noteContent: plainText
      }
    };

    // Create edge from current node to note node
    const newEdge = {
      id: `edge-${id}-${newNodeId}`,
      source: id,
      target: newNodeId,
      type: "smoothstep"
    };

    setNodes((nodes) => [...nodes, newNode]);
    setEdges((edges) => [...edges, newEdge]);
  }, [nodeData, id, setNodes, setEdges, extractPlainText, getNodes]);

  // Helper function to pin message to connected FileNodes
  const _handlePinMessage = useCallback((message: any) => {
    const plainText = extractPlainText(message.content);

    // Get edges to find connected file nodes
    const reactFlowInstance = window.reactFlowInstance;
    if (!reactFlowInstance) {
      console.warn('⚠️ React Flow instance not available');
      return;
    }

    const nodes = reactFlowInstance.getNodes();
    const edges = reactFlowInstance.getEdges();

    // Find all file nodes connected to this chat node
    const connectedFileNodeIds = edges
      .filter(e => e.source === id || e.target === id)
      .map(e => e.source === id ? e.target : e.source);

    const connectedFileNodes = nodes.filter(
      n => connectedFileNodeIds.includes(n.id) && n.type === 'file'
    );

    if (connectedFileNodes.length === 0) {
      console.warn('⚠️ No connected file nodes found');
      return;
    }

    // Get current page from PDF selection context (if available)
    const currentPage = pdfSelectionContext?.page || 1;

    // Create annotation object with page information
    const annotation = {
      id: `annotation-${Date.now()}`,
      content: plainText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      fromChatNode: id,
      messageId: message.id || Date.now(),
      page: currentPage, // Add page number
    };

    // Add annotation to all connected file nodes
    setNodes((nds) =>
      nds.map((node) => {
        if (connectedFileNodes.some(fn => fn.id === node.id)) {
          const existingAnnotations = Array.isArray(node.data.annotations)
            ? node.data.annotations
            : [];

          return {
            ...node,
            data: {
              ...node.data,
              annotations: [...existingAnnotations, annotation],
            },
          };
        }
        return node;
      })
    );

    console.log('📌 Pinned message to', connectedFileNodes.length, 'file node(s)', 'on page', currentPage);
  }, [id, setNodes, extractPlainText, pdfSelectionContext]);

  // Handle citation clicks (shared logic for both Markdown and HTML modes)
  const handleCitationClick = useCallback((citationIndex: number, message: any) => {
    console.log('📌 Citation clicked:', citationIndex);

    // Find metadata for this citation
    // citations are 1-based in text, but sources array is 0-based
    if (message.sources && message.sources[citationIndex - 1]) {
      const source = message.sources[citationIndex - 1];
      console.log('📄 Source metadata:', source);

      // Trigger highlight in connected file nodes (Use hook derived functions)
      if (getNodes && getEdges) {
        const nodes = getNodes();
        const edges = getEdges();

        // Find connected file nodes
        const connectedFileNodeIds = edges
          .filter((e: Edge) => e.source === id || e.target === id)
          .map((e: Edge) => e.source === id ? e.target : e.source);

        const connectedFileNodes = nodes.filter(
          n => connectedFileNodeIds.includes(n.id) && n.type === 'file'
        );

        if (connectedFileNodes.length > 0) {
          console.log('🔄 Updating', connectedFileNodes.length, 'file nodes with search text');

          const searchText = (source as any).text || (source as any).pageContent || (source as any).quote || source.title || '';
          const pageToJump = source.page || 1;

          setNodes((nds) =>
            nds.map((n) => {
              if (connectedFileNodes.some(fn => fn.id === n.id)) {
                return {
                  ...n,
                  data: {
                    ...n.data,
                    searchText: searchText, // Trigger highlight
                    searchTimestamp: Date.now(), // Trigger effect even if text same
                    currentPage: parseInt(String(pageToJump), 10), // Jump to page
                  }
                };
              }
              return n;
            })
          );
        } else {
          console.warn('⚠️ No connected file nodes to highlight');
        }
      }
    }
  }, [id, setNodes, getNodes, getEdges]);

  // We no longer auto-send, but we keep this effect in case we want to do other initialization
  // currently it's empty as we just display the context in the UI
  useEffect(() => {
    // No auto-send logic anymore
  }, []);

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Enable child node creation from selection
  const { createChildChat } = useChildNodeCreator({
    nodeId: id,
    canvasId,
    userId: data.userId as string,
    sourceLabel: nodeLabel
  });

  useEffect(() => {
    const handleCreateChatEvent = (e: CustomEvent) => {
      const { nodeId, text } = e.detail;
      if (nodeId === id && text) {
        createChildChat(text);
      }
    };

    window.addEventListener('createChatFromSelection', handleCreateChatEvent as EventListener);
    return () => {
      window.removeEventListener('createChatFromSelection', handleCreateChatEvent as EventListener);
    };
  }, [id, createChildChat]);

  return (
    <div className="relative">
      <NodeResizer
        isVisible={true}
        minWidth={300}
        minHeight={300}
        color="#D1D5DB"
        handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
        lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
        onResize={(_, params) => {
          const { width, height } = params;
          // Update local styles immediately for smoothness
          if (nodeContainerRef.current) {
            nodeContainerRef.current.style.width = `${width}px`;
            nodeContainerRef.current.style.height = `${height}px`;
          }
        }}
        onResizeEnd={(_, params) => {
          const { width, height } = params;
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    height,
                  },
                  data: {
                    ...node.data,
                    focusDimensions: { width, height },
                  },
                }
                : node
            )
          );
        }}
      />

      {/* Resize Handle Indicator removed for a subtler UI */}

      {/* Context Provenance Modal */}
      <ContextProvenanceModal
        isOpen={isProvenanceModalOpen}
        onClose={() => setIsProvenanceModalOpen(false)}
        queryId={contextMetadata?.queryId || null}
      />

      {/* Top Header Bar with All Buttons - Side by Side - Outside Node */}
      <div
        className={`drag-handle bg-transparent border-transparent ${data._responsiveMode ? 'rounded-none' : 'rounded-t-xl'} px-3 py-2.5 flex items-center justify-between gap-2 z-[250] cursor-grab active:cursor-grabbing`}
        style={{
          width: `${nodeWidth}px`,
          marginBottom: '-1px', // Connect visually with the node below
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* 3x3 Dot Grid Icon */}
          <svg className="w-4 h-4 text-gray-400 dark:text-gray-500 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
            <circle cx="3" cy="3" r="1.5" />
            <circle cx="8" cy="3" r="1.5" />
            <circle cx="13" cy="3" r="1.5" />
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="13" cy="8" r="1.5" />
            <circle cx="3" cy="13" r="1.5" />
            <circle cx="8" cy="13" r="1.5" />
            <circle cx="13" cy="13" r="1.5" />
          </svg>
          <InlineRenameLabel
            label={nodeLabel}
            nodeId={id}
            setNodes={setNodes}
            className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate"
          />

          {/* Context Source Badge - Shows when context metadata is available */}
          {contextMetadata && (
            <ContextSourceBadge
              sources={contextMetadata.sources}
              confidence={contextMetadata.confidence}
              onClick={() => setIsProvenanceModalOpen(true)}
              className="ml-2"
            />
          )}


        </div>

        {/* Buttons Container - Visible only on hover */}
        <div className={`flex items-center gap-2 flex-shrink-0 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
          {/* Split View Button */}
          <button
            onClick={handleSplitFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Split view - Node takes 50% canvas"
            aria-label="Split view focus"
          >
            <Columns className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Bookmark Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              bookmarkNode()
            }}
            disabled={isBookmarking}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Bookmark node"
            aria-label="Bookmark node"
          >
            {isBookmarking ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : isBookmarked ? (
              <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={2} fill="currentColor" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Copy/Duplicate Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              duplicateNode()
            }}
            disabled={isDuplicating}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Duplicate node"
            aria-label="Duplicate node"
          >
            {isDuplicating ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Full Focus Button */}
          <button
            onClick={handleFullFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Full focus - Node takes entire viewport"
            aria-label="Full screen focus"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Delete Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              deleteNode()
            }}
            disabled={isDeleting}
            className={`w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm`}
            title="Delete node"
            aria-label="Delete node"
          >
            {isDeleting ? (
              <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>
        </div>
      </div>

      {/* Main Chat Card */}
      <div
        ref={nodeContainerRef}
        data-node-id={id}
        data-node-type={semanticType}
        data-node-label={nodeLabel}
        data-canvas-id={canvasId ?? ''}
        data-bookmark-selectable="true"
        className={`
          group relative bg-white dark:bg-gray-800
          ${data._responsiveMode ? 'rounded-none shadow-none' : 'rounded-xl shadow-lg'}
          border-2
          transition-all duration-200
          ${data._responsiveMode ? '' : 'hover:shadow-xl'}
          flex flex-col
          overflow-visible
          ${selected && !data._responsiveMode
            ? 'border-blue-500 dark:border-blue-400 shadow-2xl cursor-default'
            : data._responsiveMode
              ? 'border-gray-200 dark:border-gray-700 cursor-default'
              : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 cursor-default'
          }
        `}
        style={{
          width: `${nodeWidth}px`,
          height: `${nodeHeight}px`,
          zIndex: 1000 + ((data as any)?.zIndex || 1), // Base z-index + custom z-index to override React Flow
          ...(data._responsiveMode && { borderRadius: 0 }),
        }}
        onClick={(e) => {
          // Handle interaction with node
          handleNodeBodyClick(e);
        }}
        onMouseDown={handleMouseDown}
        onWheelCapture={(e) => {
          // CRITICAL: Block ALL zoom attempts on the entire chat node
          // WHY: Prevent browser zoom (Cmd/Ctrl + scroll) from zooming the page
          // This catches any wheel events from child elements too
          if (e.ctrlKey || e.metaKey) {
            e.stopPropagation();
            e.preventDefault();
            return false;
          }
        }}
      >
        <Handle
          type="source"
          position={Position.Left}
          id={`${id}-source-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Left}
          id={`${id}-target-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Right}
          id={`${id}-source-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Right}
          id={`${id}-target-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Top}
          id={`${id}-target-top`}
          style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Top}
          id={`${id}-source-top`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id={`${id}-source-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Bottom}
          id={`${id}-target-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        {/* Expansion Menu Overlay - REMOVED - Now using NodeHeaderWithFocusIcons */}

        {/* Focus Mode Expand Button - REMOVED - Now using NodeHeaderWithFocusIcons */}

        {/* Inner content wrapper to handle overflow */}
        <div className={`flex-1 flex flex-col overflow-hidden ${data._responsiveMode ? '' : 'rounded-xl'}`}>
          {/* Chat Messages Area */}
          <div
            ref={messagesContainerRef}
            className="nodrag nopan flex-1 overflow-x-hidden overflow-y-auto p-6 space-y-4 min-h-0 nowheel"
            style={{
              overscrollBehavior: "contain",
              cursor: "text",
              touchAction: "auto",
              userSelect: "text",
              WebkitUserSelect: "text",
              MozUserSelect: "text",
              msUserSelect: "text",
            }}
            onWheelCapture={(e) => {
              // CRITICAL: Use onWheelCapture to intercept event BEFORE it bubbles
              // WHY: Capture phase happens before bubble phase - catches event first
              // This prevents BOTH React Flow zoom AND browser zoom

              if (!messagesContainerRef.current) return;

              // Stop event immediately
              e.stopPropagation();
              e.preventDefault();

              // Check if Cmd/Ctrl is pressed (browser zoom attempt)
              if (e.ctrlKey || e.metaKey) {
                // Block browser zoom completely
                return false;
              }

              // Natural smooth scrolling using native browser behavior
              // Let the overflow-y-auto handle it naturally
              const container = messagesContainerRef.current;

              // Just update scrollTop directly - browser will handle smoothness
              // because of CSS overflow-y-auto
              container.scrollTop += e.deltaY;

              return false;
            }}
          >
            {(data as CustomNodeData).initialContext && (
              <div className="mb-4 mx-4 mt-4 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-lg animate-in fade-in slide-in-from-top-2">
                <p className="text-sm text-gray-700 dark:text-gray-300 italic text-center">
                  Context includes the selected text plus all connected Files.
                </p>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="chat-card-bg flex flex-col items-center justify-center h-full text-center">
                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4 pointer-events-none">
                  <svg
                    className="w-8 h-8 text-gray-400 dark:text-gray-500"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                    />
                  </svg>
                </div>
                <p className="text-gray-400 dark:text-gray-500 text-sm">Start a conversation</p>
              </div>
            ) : (
              messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex flex-col ${message.role === "user" ? "items-end" : "items-start"} group`}
                >
                  {message.role === "user" ? (
                    // User message: light gray bubble on the right
                    <div className="max-w-[80%] rounded-2xl px-4 py-3 break-words bg-gray-200 dark:bg-gray-600 text-gray-900 dark:text-gray-100">
                      <p className="text-sm leading-relaxed whitespace-pre-wrap break-words overflow-wrap-anywhere">
                        {message.content}
                      </p>
                    </div>
                  ) : (
                    // AI message: plain text on the left, no bubble
                    <>
                      <div className="max-w-[80%] break-words">
                        {(() => {
                          const content = message.content || "";
                          const isHTMLContent = isHTML(content);

                          if (isHTMLContent) {
                            // Render HTML with sanitization
                            const sanitized = sanitizeHTML(content);

                            // Inject citation links into HTML
                            const processedHTML = sanitized.replace(
                              /\[\s*(\d+)\s*\]/g,
                              '<a href="citation:$1" class="inline-flex items-center justify-center min-w-[1.2rem] h-[1.2rem] px-0.5 text-[0.7rem] font-bold align-top bg-blue-100 hover:bg-blue-200 text-blue-800 rounded dark:bg-blue-900/50 dark:text-blue-300 dark:hover:bg-blue-900 mx-0.5 cursor-pointer transition-colors no-underline" title="Click to highlight in document">[$1]</a>'
                            );

                            return (
                              <div
                                className={ASSISTANT_HTML_CLASS}
                                dangerouslySetInnerHTML={{ __html: processedHTML }}
                                onClick={(e) => {
                                  const target = (e.target as HTMLElement).closest('a');
                                  if (target && target.getAttribute('href')?.startsWith('citation:')) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    const href = target.getAttribute('href') || '';
                                    const citationIndex = parseInt(href.split(':')[1]);
                                    handleCitationClick(citationIndex, message);
                                  }
                                }}
                              />
                            );
                          } else {
                            // Render Markdown
                            // Pre-process content to make citations clickable
                            const _processedContent = content.replace(/\[(\d+)\]/g, '[$1](citation:$1)');

                            return (
                              <div className={ASSISTANT_MARKDOWN_CLASS}>
                                <ReactMarkdown
                                  remarkPlugins={[remarkGfm, remarkMath]}
                                  rehypePlugins={[rehypeKatex]}
                                  urlTransform={(uri) => {
                                    if (uri.startsWith('citation:')) return uri;
                                    return uri;
                                  }}
                                  components={{
                                    code({ node: _node, inline, className, children, ...props }: any) {
                                      const match = /language-(\w+)/.exec(className || '');
                                      return !inline && match ? (
                                        <SyntaxHighlighter
                                          style={vscDarkPlus}
                                          language={match[1]}
                                          PreTag="div"
                                          {...props}
                                        >
                                          {String(children).replace(/\n$/, '')}
                                        </SyntaxHighlighter>
                                      ) : (
                                        <code className={className} {...props}>
                                          {children}
                                        </code>
                                      );
                                    },
                                    // Custom link handler for citations
                                    a({ node: _node, href, children, ...props }: any) {
                                      // Check if this is a citation link
                                      if (href && href.startsWith('citation:')) {
                                        const citationIndex = parseInt(href.split(':')[1]);

                                        return (
                                          <a
                                            href={href}
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              handleCitationClick(citationIndex, message);
                                            }}
                                            className="inline-flex items-center justify-center min-w-[1.2rem] h-[1.2rem] px-0.5 text-[0.7rem] font-bold align-top bg-blue-100 hover:bg-blue-200 text-blue-800 rounded dark:bg-blue-900/50 dark:text-blue-300 dark:hover:bg-blue-900 mx-0.5 cursor-pointer transition-colors no-underline"
                                            title="Click to highlight in document"
                                            {...props}
                                          >
                                            {children}
                                          </a>
                                        );
                                      }

                                      // Default link behavior
                                      return (
                                        <a href={href} className="text-blue-600 dark:text-blue-400 hover:underline" {...props}>
                                          {children}
                                        </a>
                                      );
                                    }
                                  }}
                                >
                                  {/* Pre-process content to make citations clickable */}
                                  {content.replace(/\[\s*(\d+)\s*\]/g, '[$1](citation:$1)')}
                                </ReactMarkdown>
                              </div>
                            );
                          }
                        })()}
                      </div>
                      {/* Action icons: copy, redo, thumbs up - only for assistant messages */}
                      <div className="flex items-center gap-2 mt-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                        <button
                          onClick={() => handleCopyMessage(message.content)}
                          className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                          title="Copy"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleBranchChat(index)}
                          className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                          title="Regenerate"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>
                        <button
                          className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                          title="Thumbs up"
                        >
                          <ThumbsUp className="w-4 h-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}

            {isLoading && (
              <div className="flex justify-start px-4 mb-4">
                <ChatLoader isStreaming={isStreaming} />
              </div>
            )}

            {/* Auto-scroll anchor */}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          < div
            className="nodrag nopan border-t border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-900 nowheel"
            style={{
              cursor: "default",
              touchAction: "auto",
            }}
            data-no-activate="true"
            onWheelCapture={(e) => {
              // Prevent canvas zoom AND browser zoom when interacting with input area
              // Use capture phase to intercept early
              e.stopPropagation();
              e.preventDefault();

              // Block browser zoom
              if (e.ctrlKey || e.metaKey) {
                return false;
              }

              return false;
            }}
          >


            {/* PDF Selection Context Display */}
            {pdfSelectionContext && (
              <div className="mb-4 mx-4 p-4 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 rounded-lg relative">
                {/* Close button */}
                <button
                  onClick={() => {
                    // Clear PDF selection from connected file nodes
                    const reactFlowInstance = window.reactFlowInstance;
                    if (reactFlowInstance) {
                      const nodes = reactFlowInstance.getNodes();
                      const edges = reactFlowInstance.getEdges();
                      const connectedFileNodes = edges
                        .filter(e => e.target === id && e.source)
                        .map(e => nodes.find(n => n.id === e.source))
                        .filter(n => n && n.type === 'file');

                      // Clear selection from all connected file nodes
                      setNodes((nds) =>
                        nds.map((node) => {
                          if (connectedFileNodes.some(fn => fn?.id === node.id)) {
                            return {
                              ...node,
                              data: {
                                ...node.data,
                                pdfSelection: null,
                              },
                            };
                          }
                          return node;
                        })
                      );
                    }
                  }}
                  className="absolute top-3 right-3 w-5 h-5 flex items-center justify-center text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-200 transition-colors"
                  title="Clear selection"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>

                {/* Header */}
                <div className="flex items-center gap-2 mb-2">
                  <svg className="w-4 h-4 text-purple-600 dark:text-purple-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>

                  <span className="text-xs font-medium text-purple-600 dark:text-purple-400">
                    {(() => {
                      const parts = [`p.${pdfSelectionContext.page}`];
                      if (pdfSelectionContext.line) parts.push(`L${pdfSelectionContext.line}`);
                      if (pdfSelectionContext.section) parts.push(`§${pdfSelectionContext.section}`);
                      return parts.join(', ');
                    })()}
                  </span>
                </div>

                {/* Selected text */}
                <p className="text-sm text-purple-800 dark:text-purple-200 italic mt-2 line-clamp-3">
                  {pdfSelectionContext.text}
                </p>
              </div>
            )}

            {/* Text input with send button inside */}
            <div className={`relative flex items-center bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg focus-within:ring-2 focus-within:ring-gray-400 dark:focus-within:ring-gray-500 shadow-sm transition-all ${selected ? "" : "hover:border-gray-400"}`}>
              {/* Filter/Slider icon on the left */}
              <div className="pl-3 pr-2 flex-shrink-0">
                <Filter className="w-4 h-4 text-gray-400 dark:text-gray-500" />
              </div>

              <textarea
                ref={inputRef}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Ask Flowsurf Anything..."
                // Allow focusing/typing even when the node isn't selected yet.
                // On focus/mouse-down we programmatically select the node so the
                // UI becomes active and the textarea retains focus.
                onFocus={() => {
                  if (!selected) {
                    setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === id })))
                    // Re-focus after React re-render
                    setTimeout(() => inputRef.current?.focus(), 0)
                  }
                }}
                onMouseDown={(e) => {
                  // Prevent parent handlers from interfering and ensure selection
                  e.stopPropagation()
                  if (!selected) {
                    setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === id })))
                    setTimeout(() => inputRef.current?.focus(), 0)
                  }
                }}
                className={`flex-1 py-3 bg-transparent border-none focus:ring-0 resize-none text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none ${selected ? "nopan" : "cursor-grab"
                  }`}
                style={{
                  cursor: selected ? "text" : "grab",
                }}
                rows={1}
              />

              {/* Model selector and Send button */}
              <div className="flex items-center gap-2 pr-2 flex-shrink-0">
                {/* Model selector */}
                <div className="relative">
                  <select
                    value={selectedModel?.id || 'gemini-3-pro'}
                    onChange={(e) => {
                      const selected = models.find(m => m.id === e.target.value);
                      if (selected) setSelectedModel(selected);
                    }}
                    className="appearance-none pl-3 pr-6 py-1.5 bg-transparent hover:bg-gray-100 dark:hover:bg-gray-700/50 rounded text-xs font-medium text-gray-700 dark:text-gray-300 cursor-pointer focus:outline-none transition-colors"
                  >
                    {models.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.label}
                      </option>
                    ))}
                  </select>
                  <div className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
                    <ChevronDown className="w-3 h-3" />
                  </div>
                </div>

                {/* Send button - blue circular with upward arrow */}
                <button
                  onClick={() => {
                    console.log('ChatNode: send clicked', { model: selectedModel?.id });
                    handleSendMessage();
                  }}
                  disabled={isLoading || !inputValue.trim()}
                  className="w-8 h-8 flex items-center justify-center bg-blue-500 hover:bg-blue-600 text-white rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
                >
                  {isLoading ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <ArrowUp className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Quick Action Prompts - Show when PDF selection is available */}
            {pdfSelectionContext && (
              <div className="flex gap-2 mt-3 flex-wrap">
                {[
                  'Summarize this document',
                  'Key points',
                  'Explain this section',
                  'What are the main concepts?'
                ].map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => setInputValue(prompt)}
                    className="px-3 py-1.5 text-xs bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors border border-gray-200 dark:border-gray-600"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div >
    </div >
  );
}

// Custom Output Node Component
export function OutputNode({ data, isConnectable, id }: NodeProps) {
  const { setNodes } = useReactFlow()
  const [_isHovered, _setIsHovered] = useState(false);
  const nodeContainerRef = useRef<HTMLDivElement>(null)

  const handleDelete = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    event.preventDefault()
    setNodes((nodes) => nodes.filter((node) => node.id !== id))
  }

  // OutputNode doesn't need context management - it's just a connection point

  return (
    <div className="relative">
      <NodeResizer
        isVisible={true}
        minWidth={280}
        minHeight={180}
        color="#D1D5DB"
        handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
        lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
        onResize={(_, params) => {
          const { width, height } = params;
          if (nodeContainerRef.current) {
            nodeContainerRef.current.style.width = `${width}px`;
            nodeContainerRef.current.style.height = `${height}px`;
          }
          // Keep React Flow node.style in sync for immediate width changes
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    height,
                  },
                }
                : node
            )
          );
        }}
        onResizeEnd={(_, params) => {
          const { width, height } = params;
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    height,
                  },
                }
                : node
            )
          );
        }}
      />

      {/* Resize Handle Indicator removed for a subtler UI */}

      <div
        ref={nodeContainerRef}
        className={`
          group relative bg-white
          px-8 py-6 ${data._responsiveMode ? 'rounded-none shadow-none' : 'rounded-xl shadow-lg'}
          min-w-[280px] max-w-[350px]
          border border-gray-200
          transition-all duration-200
          ${data._responsiveMode ? '' : 'hover:shadow-xl hover:border-gray-300'}
        `}
      >
        <button
          type="button"
          aria-label="Delete node"
          onMouseDown={(event) => {
            event.stopPropagation()
          }}
          onClick={handleDelete}
          className="
          absolute top-3 right-3
          w-7 h-7 rounded-full
          bg-red-500 text-white text-sm font-bold
          flex items-center justify-center
          shadow-md
          hover:bg-red-600
          focus:outline-none focus:ring-2 focus:ring-red-400 focus:ring-offset-2
          transition-opacity duration-150
          opacity-0 group-hover:opacity-100 focus:opacity-100
          z-[110]
        "
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
        </button>

        {/* Connection handles on all sides */}
        <Handle
          type="source"
          position={Position.Left}
          id={`${id}-source-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        {/* Left side handles - source and target */}
        <Handle
          type="source"
          position={Position.Left}
          id="connection"
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Right}
          id="connection-right"
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Right}
          id={`${id}-target-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Top}
          id="connection-top"
          style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Top}
          id={`${id}-source-top`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id="connection-bottom"
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Bottom}
          id={`${id}-target-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        <Handle
          type="target"
          position={Position.Right}
          id="connection-right"
          isConnectable={isConnectable}
          className="!absolute !right-0 !top-1/2 !transform !translate-x-1/2 !-translate-y-1/2 !opacity-0 !pointer-events-none"
        />

        <div className="drag-handle flex items-center gap-3 mb-3 cursor-grab active:cursor-grabbing">
          <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
          <div className="text-base font-semibold text-gray-900">
            {data.label}
          </div>
        </div>
        <div className="nodrag nopan text-sm text-gray-500 leading-relaxed">
          Bidirectional connections
        </div>

        {/* Additional content area */}
        <div className="nodrag nopan mt-4 pt-3 border-t border-gray-100">
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <svg
              className="w-3 h-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
              />
            </svg>
            Functional node
          </div>
        </div>
      </div>
    </div>
  );
}

// Custom File Node Component with Upload Interface and File Viewer
// Locally define Annotation interface if not imported
interface _Annotation {
  id: string;
  content: string;
  timestamp: string;
  page: number;
  fromChatNode?: string;
  messageId?: number;
}

export function FileNode({ data, isConnectable, id, selected }: NodeProps) {
  const { setNodes } = useReactFlow();
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string>("");
  const [isImageFullscreen, setIsImageFullscreen] = useState(false);

  // Track if PDF has loaded and been initialized with saved page
  const pdfInitializedRef = useRef<boolean | string>(false);

  // Helper to safely get initial page
  const getInitialPage = (d: unknown): number => {
    const customData = d as CustomNodeData;
    return typeof customData?.currentPage === 'number' ? customData.currentPage : 1;
  };

  const savedPageRef = useRef<number>(getInitialPage(data));
  const initialPage = useMemo(() => getInitialPage(data), [data]);

  const [currentPage, setCurrentPage] = useState<number>(initialPage);

  // Stub handler for removing annotation
  const _handleRemoveAnnotation = (annotationId: string) => {
    console.log('Stub: removing annotation', annotationId);
    // Implementation can be added when annotation feature is fully fleshed out
  };
  const [csvData, setCsvData] = useState<string[][]>([]);

  // URL to PDF State
  const [urlInput, setUrlInput] = useState("");
  const [isUrlInputMode, setIsUrlInputMode] = useState(false);
  const [isConverting, setIsConverting] = useState(false);

  // Check if URL is convertible to PDF
  const isUrlConvertible = async (url: string): Promise<boolean> => {
    try {
      const urlObj = new URL(url);

      // Only HTTP/HTTPS URLs can be converted
      if (!['http:', 'https:'].includes(urlObj.protocol)) {
        return false;
      }

      // Check for common non-convertible file extensions
      const pathname = urlObj.pathname.toLowerCase();
      const nonConvertibleExtensions = [
        '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
        '.zip', '.rar', '.tar', '.gz', '.7z',
        '.mp4', '.avi', '.mov', '.wmv', '.flv',
        '.mp3', '.wav', '.ogg', '.flac',
        '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.svg', '.webp',
        '.exe', '.dmg', '.deb', '.rpm', '.msi'
      ];

      if (nonConvertibleExtensions.some(ext => pathname.endsWith(ext))) {
        return false;
      }

      // Try to check if URL is accessible (HEAD request)
      // Note: This might fail due to CORS, but we'll try
      try {
        const _headResponse = await fetch(url, {
          method: 'HEAD',
          mode: 'no-cors', // Use no-cors to avoid CORS issues
        });

        // If we can't check due to CORS, assume it's convertible and let the API handle it
        return true;
      } catch {
        // If HEAD fails, still try conversion (might be CORS issue)
        return true;
      }
    } catch {
      return false;
    }
  };

  const handleUrlToPdf = async () => {
    if (!urlInput) return;

    // Basic URL format validation
    try {
      new URL(urlInput);
    } catch {
      alert("Please enter a valid URL (e.g., https://example.com)");
      return;
    }

    // Check if URL is convertible before attempting conversion
    const convertible = await isUrlConvertible(urlInput);
    if (!convertible) {
      alert("Sorry, the link is not convertable to PDF");
      return;
    }

    setIsConverting(true);

    try {
      const response = await fetch('/api/url-to-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: urlInput }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Failed to convert URL to PDF' }));
        throw new Error(errorData.error || 'Failed to convert URL to PDF');
      }

      const blob = await response.blob();

      // Verify it's actually a PDF
      if (blob.type !== 'application/pdf' && !blob.type.includes('pdf')) {
        throw new Error('The response is not a valid PDF file');
      }

      // Create a filename based on the URL
      const urlObj = new URL(urlInput);
      const hostname = urlObj.hostname.replace('www.', '');
      const pathname = urlObj.pathname.replace(/\//g, '-').replace(/^-|-$/g, '');
      const filename = `${hostname}${pathname ? '-' + pathname : ''}.pdf`;

      const file = new File([blob], filename, { type: 'application/pdf' });

      // Use existing processFile logic
      await processFile(file);
      setUrlInput(""); // Reset input on success

    } catch (error) {
      console.error('URL to PDF conversion failed:', error);
      alert("Sorry, the link is not convertable to PDF");
    } finally {
      setIsConverting(false);
    }
  };


  const dbCurrentPage = (data as CustomNodeData)?.currentPage;
  useEffect(() => {
    if (typeof dbCurrentPage === 'number') {
      const dbPage = dbCurrentPage as number;
      savedPageRef.current = dbPage; // Always update saved page ref
      if (dbPage !== currentPage) {
        console.log('📥 [FileNode] Restoring from database:', { id, page: dbPage });
        setCurrentPage(dbPage);
      }
    }
  }, [dbCurrentPage, currentPage, id]);

  // Check if node has custom dimensions from Focus Mode (stored in data like NoteNode)
  const focusDimensionsData = (data as CustomNodeData).focusDimensions as
    { width?: number; height?: number } | undefined;

  // Check if we're in responsive mode
  const isResponsiveMode = (data as CustomNodeData)._responsiveMode === 'fullscreen' ||
    (data as CustomNodeData)._responsiveMode === 'split-screen';
  const containerWidth = (data as CustomNodeData)._containerWidth as number | undefined;
  const containerHeight = (data as CustomNodeData)._containerHeight as number | undefined;

  const nodeWidth = isResponsiveMode && containerWidth
    ? Math.max(
      containerWidth - (data._responsiveMode === 'split-screen' ? 8 : 16),
      data._responsiveMode === 'split-screen' ? 300 : 400
    )
    : (
      // Prefer persisted style width, then focusDimensions, then default (same as chat node)
      (typeof (data as CustomNodeData)?.style?.width === 'number' ? (data as any).style.width : undefined) ??
      (typeof focusDimensionsData?.width === 'number' ? focusDimensionsData.width : undefined) ??
      600  // Same as ChatNode default width
    );
  // Determine default height based on whether file is uploaded
  const hasFile = !!(fileUrl || uploadedFile || (data as any)?.fileUrl);
  const defaultHeight = hasFile ? 800 : 420; // Lower height when empty

  const nodeHeight = isResponsiveMode && containerHeight
    ? Math.max(
      containerHeight - (data._responsiveMode === 'split-screen' ? 8 : 16),
      data._responsiveMode === 'split-screen' ? 200 : 300
    )
    : (
      // Prefer persisted style height, then focusDimensions, then default
      (typeof (data as CustomNodeData)?.style?.height === 'number' ? (data as any).style.height : undefined) ??
      (typeof focusDimensionsData?.height === 'number' ? focusDimensionsData.height : undefined) ??
      defaultHeight
    );
  const [_totalPages, setTotalPages] = useState(1);
  const [fileContent, setFileContent] = useState<string>("");
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [_isLoadingPdf, setIsLoadingPdf] = useState(false);
  const _canvasRef = useRef<HTMLCanvasElement>(null);
  const _textLayerRef = useRef<HTMLDivElement>(null);
  const _textLayerRenderTaskRef = useRef<PdfTextLayerTask | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null); // NEW: Ref for file input
  const _pdfContainerRef = useRef<HTMLDivElement>(null); // NEW: Ref for PDF container
  const nodeContainerRef = useRef<HTMLDivElement>(null)
  const objectUrlRef = useRef<string | null>(null); // Track object URL for cleanup

  // PDF TEXT SELECTION STATE - For sharing with connected chat nodes
  const [pdfSelection, setPdfSelection] = useState<{
    text: string;
    page: number;
    section?: string;
    line?: number;
  } | null>(null);

  const _reactFlowInstance = useReactFlow();
  const nodeData = data as CustomNodeData;
  const canvasId =
    typeof nodeData.canvasId === 'string' ? nodeData.canvasId : undefined;
  const userId =
    typeof nodeData.userId === 'string' ? nodeData.userId : undefined;
  const nodeLabel =
    typeof nodeData.label === 'string' ? nodeData.label : 'File node';
  const semanticType =
    typeof nodeData.nodeType === 'string' ? nodeData.nodeType : 'file';
  const {
    duplicateNode,
    deleteNode,
    bookmarkNode,
    isBookmarking,
    isDuplicating,
    isDeleting,
  } = useNodeActionsWithSplitModeSupport(id, data)
  const isBookmarked = useIsNodeBookmarked(id)

  const { enterFocusFull, enterFocusHalf } = useAdvancedFocusModeStore()

  const handleFullFocus = (e: React.MouseEvent) => {
    e.stopPropagation()
    // If it's an image, show image fullscreen instead of node fullscreen
    if (uploadedFile && fileUrl) {
      // Calculate fileType inline to avoid using getFileType before it's defined
      const extension = uploadedFile.name.split(".").pop()?.toLowerCase();
      const imageExtensions = ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "ico"];
      if (extension && imageExtensions.includes(extension)) {
        setIsImageFullscreen(true)
        return
      }
    }
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusFull(id, canvasState)
  }

  const handleSplitFocus = (e: React.MouseEvent) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusHalf(id, 'left', canvasState)
  }

  // FileNode doesn't need context management - it only provides context to other nodes

  // Initialize content from node data if it exists (for shared/cloned canvases)
  useEffect(() => {
    console.log('🔍 FileNode init effect - checking for file data:', {
      hasFileContent: !!data.fileContent,
      hasFileUrl: !!data.fileUrl,
      fileName: data.fileName,
      fileType: data.fileType
    });

    // Check if file content already exists in node data (from shared canvas)
    if (data.fileContent && typeof data.fileContent === 'string') {
      setFileContent(data.fileContent as string)

      // If it's CSV data, parse it
      if (data.fileName && (data.fileName as string).toLowerCase().endsWith('.csv')) {
        const csvText = data.fileContent as string
        const rows = csvText.split('\n').map(row => {
          const cells: string[] = []
          let currentCell = ''
          let inQuotes = false

          for (let i = 0; i < row.length; i++) {
            const char = row[i]
            if (char === '"') {
              inQuotes = !inQuotes
            } else if (char === ',' && !inQuotes) {
              cells.push(currentCell.trim())
              currentCell = ''
            } else {
              currentCell += char
            }
          }
          cells.push(currentCell.trim())
          return cells
        })
        setCsvData(rows.filter(row => row.some(cell => cell.length > 0)))
      }
    }

    // RECOVERY LOGIC: If stuck in "uploading" state but no progress, reset
    if (data.processingStatus === 'uploading' || data.processingStatus === 'uploaded') {
      if (!data.fileUrl) {
        console.warn('⚠️ FileNode stuck in uploading/uploaded state without fileUrl. Resetting.');
        // We can't easily reset node data from here without triggering infinite loops if we're not careful.
        // But we can ensure local state doesn't show "uploading"
      }
    }

    // For PDFs, check if we have a fileUrl to load
    // Check both explicit fileUrl OR if the node has stored fileType='application/pdf'
    const isPdf =
      (data.fileName && (data.fileName as string).toLowerCase().endsWith('.pdf')) ||
      (data.fileType === 'application/pdf');

    if (data.fileUrl && isPdf) {
      console.log('📄 Loading PDF from fileUrl:', data.fileUrl);
      setFileUrl(data.fileUrl as string)
      loadPDF(data.fileUrl as string)
    }
  }, [data.fileContent, data.fileUrl, data.fileName, data.fileType, data.processingStatus])



  // Resize node when image is loaded from existing data
  useEffect(() => {
    // Check if we have an image file URL and haven't set dimensions yet
    if (data.fileUrl && data.fileType && data.fileType.startsWith('image/')) {
      // Only resize if dimensions aren't already set
      const hasDimensions = data.focusDimensions?.width && data.focusDimensions?.height;

      if (!hasDimensions) {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';

        img.onload = () => {
          let imageWidth = img.naturalWidth;
          let imageHeight = img.naturalHeight;

          // Limit maximum dimensions to reasonable canvas size
          const maxWidth = 1200;
          const maxHeight = 800;

          // Maintain aspect ratio while respecting max dimensions
          const aspectRatio = imageWidth / imageHeight;
          if (imageWidth > maxWidth) {
            imageWidth = maxWidth;
            imageHeight = maxWidth / aspectRatio;
          }
          if (imageHeight > maxHeight) {
            imageHeight = maxHeight;
            imageWidth = maxHeight * aspectRatio;
          }

          // Ensure minimum dimensions
          imageWidth = Math.max(imageWidth, 300);
          imageHeight = Math.max(imageHeight, 300);

          // Update node dimensions
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width: imageWidth,
                    height: imageHeight,
                  },
                  data: {
                    ...node.data,
                    focusDimensions: { width: imageWidth, height: imageHeight },
                  },
                }
                : node
            )
          );
        };

        img.onerror = () => {
          console.error('Failed to load image for dimension detection:', data.fileUrl);
        };

        img.src = data.fileUrl as string;
      }
    }
  }, [data.fileUrl, data.fileType, data.focusDimensions, id, setNodes]);

  // Load file from storage URL if it exists in node data
  useEffect(() => {
    // Skip if we already have content loaded from node data
    if (fileContent || pdfDoc) {
      return
    }

    if (data.fileUrl && data.fileName) {
      // Fetch file from Supabase Storage
      fetch(data.fileUrl as string)
        .then((res) => res.blob())
        .then((blob) => {
          const file = new File([blob], data.fileName as string, {
            type: (data.fileType as string) || "application/octet-stream",
          });
          setUploadedFile(file);
          setFileUrl(data.fileUrl as string);

          // If it's a PDF, load it
          if ((data.fileName as string).toLowerCase().endsWith(".pdf")) {
            loadPDF(data.fileUrl as string);
          }
        })
        .catch((err) => console.error("Error loading file from storage:", err));
    }
  }, [data.fileUrl, data.fileName, data.fileType, fileContent, pdfDoc]);

  // POLL FOR PROCESSING STATUS UPDATES
  // WHY: Backend updates status in DB, but frontend needs to refresh
  // HOW: Poll every 3 seconds while status is not final (completed/failed)
  // IMPORTANT: Do NOT overwrite ready_local status with processing!
  useEffect(() => {
    // Poll for any non-final status: uploading, uploaded, or processing
    // BUT stop polling if we're already ready_local (instant chat available)
    const shouldPoll = data.processingStatus &&
      !['completed', 'failed', 'ready_local'].includes(data.processingStatus);

    if (!shouldPoll) {
      return; // Only poll if status is not final or ready_local
    }

    console.log(`📊 Starting status polling for node ${id} (current: ${data.processingStatus})`);

    const pollInterval = setInterval(async () => {
      try {
        // Fetch latest status from database via the canvas
        const response = await fetch(`/api/nodes/${id}/status`);

        if (response.ok) {
          const { processingStatus, processingMessage } = await response.json();

          console.log(`🔄 Polled status for ${id}: ${processingStatus}`);

          // CRITICAL: Preserve ready_local status - only upgrade to completed/failed
          // Do NOT downgrade from ready_local to processing!
          const currentStatus = data.processingStatus;
          const isCurrentlyReady = currentStatus === 'ready_local';
          const isUpgrade = processingStatus === 'completed' || processingStatus === 'failed';

          if (isCurrentlyReady && !isUpgrade) {
            console.log(`⚡ Skipping status update: preserving ready_local (server says ${processingStatus})`);
            return;
          }

          // Update node data if status changed
          if (processingStatus !== currentStatus) {
            console.log(
              `✅ Status changed! Updating node ${id} from ${currentStatus} to: ${processingStatus}`
            );

            setNodes((nodes) =>
              nodes.map((node) =>
                node.id === id
                  ? {
                    ...node,
                    data: {
                      ...node.data,
                      processingStatus,
                      processingMessage:
                        processingMessage || `Status: ${processingStatus}`,
                    },
                  }
                  : node
              )
            );

            // Stop polling once completed or failed
            if (
              processingStatus === "completed" ||
              processingStatus === "failed"
            ) {
              clearInterval(pollInterval);
            }
          }
        }
      } catch (error) {
        console.error("Error polling processing status:", error);
      }
    }, 3000); // Poll every 3 seconds

    // Cleanup on unmount or when status changes
    return () => {
      console.log(`🛑 Stopped status polling for node ${id}`);
      clearInterval(pollInterval);
    };
  }, [id, data.processingStatus, setNodes]);

  const loadPDF = async (dataUrl: string) => {
    setIsLoadingPdf(true);
    try {
      const loadingTask = pdfjsLib.getDocument(dataUrl);
      const pdf = await loadingTask.promise;
      setPdfDoc(pdf);
      setTotalPages(pdf.numPages);
      setIsLoadingPdf(false);
    } catch (error) {
      console.error("Error loading PDF:", error);
      setIsLoadingPdf(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      processFile(files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };



  // CREATE CHILD CHAT NODE - From selected text
  const { createChildChat } = useChildNodeCreator({
    nodeId: id,
    canvasId,
    userId,
    sourceLabel: (data.fileName as string) || 'document',
    sourceHandle: 'connection-bottom'
  });

  // Listen for createChatFromSelection event
  useEffect(() => {
    const handleCreateChatEvent = (e: CustomEvent) => {
      const { nodeId, text } = e.detail;
      if (nodeId === id && text) {
        createChildChat(text);
      }
    };

    window.addEventListener('createChatFromSelection', handleCreateChatEvent as EventListener);
    return () => {
      window.removeEventListener('createChatFromSelection', handleCreateChatEvent as EventListener);
    };
  }, [id, createChildChat]);



  const processFile = async (file: File) => {
    setUploadedFile(file);
    setCurrentPage(1);

    try {
      // VALIDATION: Check file size before upload (50MB limit)
      // WHY: Provide immediate feedback instead of waiting for server error
      const maxSizeMB = 50;
      const fileSizeMB = file.size / (1024 * 1024);

      if (fileSizeMB > maxSizeMB) {
        alert(
          `File too large: ${fileSizeMB.toFixed(
            2
          )}MB\nMaximum size: ${maxSizeMB}MB\n\nPlease choose a smaller file.`
        );
        return;
      }

      // For PDF files: Create object URL immediately for instant preview (like the example)
      if (file.type === "application/pdf") {
        // Clean up previous object URL if exists
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
        }
        const objectUrl = URL.createObjectURL(file);
        objectUrlRef.current = objectUrl;
        setFileUrl(objectUrl);
      }

      // Show upload progress
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                processingStatus: "uploading",
                processingMessage: `Uploading ${file.name
                  } (${fileSizeMB.toFixed(2)}MB)...`,
              },
            }
            : node
        )
      );

      // Convert file to ArrayBuffer for upload
      const arrayBuffer = await file.arrayBuffer();

      // Get canvas ID and user ID from node data - CRITICAL for database save
      const canvasId = (data.canvasId as string) || "unknown";
      const userId = (data.userId as string) || undefined;

      // Validate canvasId before upload
      if (!canvasId || canvasId === "unknown") {
        console.error('FileNode: Missing canvasId, cannot upload file');
        setNodes((nodes) =>
          nodes.map((node) =>
            node.id === id
              ? {
                ...node,
                data: {
                  ...node.data,
                  processingStatus: "failed",
                  processingMessage: "Error: Canvas ID is missing. Please refresh the page.",
                },
              }
              : node
          )
        );
        alert('Unable to upload file: Canvas information is missing. Please refresh the page.');
        return;
      }

      // Upload to Supabase Storage
      console.log(`Starting upload: ${file.name} (${fileSizeMB.toFixed(2)}MB) to canvas ${canvasId}`);
      let publicUrl: string;
      try {
        const uploadResult = await uploadFile(
          arrayBuffer,
          file.name,
          file.type,
          canvasId,
          id
        );
        publicUrl = uploadResult.publicUrl;
        console.log(`✓ Upload complete: ${publicUrl}`);
      } catch (uploadError) {
        console.error('File upload failed:', uploadError);
        setNodes((nodes) =>
          nodes.map((node) =>
            node.id === id
              ? {
                ...node,
                data: {
                  ...node.data,
                  processingStatus: "failed",
                  processingMessage: `Upload failed: ${uploadError instanceof Error ? uploadError.message : 'Unknown error'}`,
                },
              }
              : node
          )
        );
        alert(`Failed to upload file: ${uploadError instanceof Error ? uploadError.message : 'Unknown error'}`);
        return;
      }

      // Switch to storage URL
      setFileUrl(publicUrl);

      // PERSISTENCE FIX: Save the permanent storage URL to node data
      // This ensures the PDF survives page refreshes and node duplication
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                fileUrl: publicUrl,
                fileName: file.name,
                fileType: file.type,
                processingStatus: "uploaded",
              },
            }
            : node
        )
      );

      // Force immediate save to database with a slight delay to allow React state to settle
      if (typeof window !== 'undefined') {
        setTimeout(() => {
          console.log('💾 Triggering save for persistent PDF URL...');
          window.dispatchEvent(new CustomEvent('flowsurf:request-save'));
        }, 500);
      }

      // GLOBAL MEMORY: Trigger extraction for Images
      if (file.type.startsWith('image/')) {
        console.log('🧠 Triggering Global Memory extraction for image...');
        fetch('/api/memory/document', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            className: 'image-memory',
            canvasId,
            documentId: id,
            fileName: file.name,
            imageUrl: publicUrl,
            content: `Image Upload: ${file.name}` // Fallback text
          })
        }).catch(err => console.error('❌ Global Memory trigger failed:', err));
      }

      // For image files, get dimensions and resize node
      let imageWidth: number | undefined;
      let imageHeight: number | undefined;

      if (file.type.startsWith('image/')) {
        try {
          const img = new window.Image();
          const objectUrl = URL.createObjectURL(file);

          await new Promise<void>((resolve, reject) => {
            img.onload = () => {
              imageWidth = img.naturalWidth;
              imageHeight = img.naturalHeight;
              URL.revokeObjectURL(objectUrl);
              resolve();
            };
            img.onerror = () => {
              URL.revokeObjectURL(objectUrl);
              reject(new Error('Failed to load image'));
            };
            img.src = objectUrl;
          });

          // Limit maximum dimensions to reasonable canvas size
          const maxWidth = 1200;
          const maxHeight = 800;

          if (imageWidth && imageHeight) {
            // Maintain aspect ratio while respecting max dimensions
            const aspectRatio = imageWidth / imageHeight;
            if (imageWidth > maxWidth) {
              imageWidth = maxWidth;
              imageHeight = maxWidth / aspectRatio;
            }
            if (imageHeight && imageHeight > maxHeight) {
              imageHeight = maxHeight;
              imageWidth = maxHeight * aspectRatio;
            }

            // Ensure minimum dimensions
            if (imageWidth) imageWidth = Math.max(imageWidth, 300);
            if (imageHeight) imageHeight = Math.max(imageHeight, 300);
          }
        } catch (error) {
          console.error('Failed to get image dimensions:', error);
          // Continue without resizing if we can't get dimensions
        }
      }

      // Update node data with file URL and metadata, and resize if image
      // Use functional update to ensure we have the latest state
      setNodes((nodes) => {
        const updatedNodes = nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              style: imageWidth && imageHeight ? {
                ...node.style,
                width: imageWidth,
                height: imageHeight,
              } : {
                // For non-image files, set default height to accommodate content
                ...node.style,
                height: node.style?.height || 700, // Default height when file is uploaded
              },
              data: {
                ...node.data,
                // Ensure canvasId and userId are set for database sync
                canvasId: canvasId,
                userId: userId || node.data.userId,
                fileUrl: publicUrl, // Store URL, not the file data!
                fileName: file.name,
                fileType: file.type,
                fileSize: file.size,
                processingStatus: "uploaded",
                processingMessage: "File uploaded successfully",
                ...(imageWidth && imageHeight && {
                  focusDimensions: { width: imageWidth, height: imageHeight },
                }),
              },
            }
            : node
        );

        // CRITICAL: Force immediate save to database AFTER state update
        // Use requestAnimationFrame to ensure React has processed the state update
        if (typeof window !== 'undefined') {
          requestAnimationFrame(() => {
            // Dispatch save event with updated nodes to avoid race condition
            window.dispatchEvent(new CustomEvent('flowsurf:request-save', {
              detail: { nodes: updatedNodes }
            }));
          });
        }

        return updatedNodes;
      });

      // Trigger document processing for supported file types
      const supportedTypes = [
        "application/pdf",
        "text/plain",
        "text/csv",
        "application/csv",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        // PowerPoint files - processed via Docling
        "application/vnd.openxmlformats-officedocument.presentationml.presentation", // PPTX
        "application/vnd.ms-powerpoint", // PPT (legacy)
        // Image types - processed with OCR via Docling
        "image/png",
        "image/jpeg",
        "image/jpg",
        "image/gif",
        "image/webp",
        "image/bmp",
        "image/tiff",
        "image/tif",
        "image/svg+xml",
      ];

      /* 
      // ===== TWO-PHASE PDF PROCESSING - DISABLED per user request =====
      if (isPDF) {
        try {
          // ... (existing code omitted for brevity but commented out in file)
        } catch (clientError) {
          console.warn('⚠️ Client-side PDF processing failed, falling back to server-only:', clientError);
        }
      }
      */

      console.log(`🔍 [FileNode] Checking support for type: "${file.type}"`);
      if (supportedTypes.includes(file.type)) {
        console.log(`📌 [FileNode] Type is supported, calling startDocumentProcessing...`);
        try {
          // Update status to processing BEFORE calling the synchronous action
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  data: {
                    ...node.data,
                    processingStatus: "processing",
                    processingMessage: "Processing document...",
                  },
                }
                : node
            )
          );

          // Standard full processing via server action (now synchronous)
          const result = await startDocumentProcessing(
            id,
            publicUrl,
            file.name,
            file.type,
            data.userId as string,
            data.canvasId as string
          );

          console.log(`📡 [FileNode] startDocumentProcessing result:`, result);

          if (result.success) {
            // Update status to completed immediately because processing is finished
            setNodes((nodes) =>
              nodes.map((node) =>
                node.id === id
                  ? {
                    ...node,
                    data: {
                      ...node.data,
                      processingStatus: "completed",
                      processingMessage: "Ready to Chat",
                    },
                  }
                  : node
              )
            );

            // CRITICAL: Force immediate save to database
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('flowsurf:request-save'));
            }

            console.log(`✓ Document processed successfully for ${file.name}`);
          } else {
            throw new Error(result.error || "Failed to start processing");
          }
        } catch (error) {
          console.error("Failed to trigger document processing:", error);

          // Update status to failed
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  data: {
                    ...node.data,
                    processingStatus: "failed",
                    processingMessage: "Failed to start processing",
                  },
                }
                : node
            )
          );
        }
      }

      // Read file content for text/code files
      const fileExtension = file.name.split(".").pop()?.toLowerCase();
      const codeExtensions = [
        "js",
        "jsx",
        "ts",
        "tsx",
        "py",
        "java",
        "cpp",
        "c",
        "css",
        "html",
        "json",
        "md",
        "csv",
        "txt",
      ];

      if (fileExtension === "pdf") {
        // Load PDF document for viewing
        await loadPDF(publicUrl);

        /* 
        // ===== PHASE 1: CLIENT-SIDE INSTANT INDEXING - DISABLED per user request =====
        try {
          // ... (existing code omitted for brevity but commented out in file)
        } catch (clientError) {
          console.warn('⚠️ Client-side PDF processing failed, falling back to server-only:', clientError);
        }
        */
      } else if (fileExtension === "csv") {
        // Parse CSV data
        const textReader = new FileReader();
        textReader.onload = (e) => {
          const csvText = (e.target?.result as string) || "";
          setFileContent(csvText);
          // Parse CSV into array
          const rows = csvText.split('\n').map(row => {
            // Simple CSV parser - handles basic cases
            const cells: string[] = [];
            let currentCell = '';
            let inQuotes = false;

            for (let i = 0; i < row.length; i++) {
              const char = row[i];

              if (char === '"') {
                inQuotes = !inQuotes;
              } else if (char === ',' && !inQuotes) {
                cells.push(currentCell.trim());
                currentCell = '';
              } else {
                currentCell += char;
              }
            }
            cells.push(currentCell.trim());
            return cells;
          });
          setCsvData(rows.filter(row => row.some(cell => cell.length > 0)));
        };
        textReader.readAsText(file);
      } else if (codeExtensions.includes(fileExtension || "")) {
        const textReader = new FileReader();
        textReader.onload = (e) => {
          setFileContent((e.target?.result as string) || "");
        };
        textReader.readAsText(file);
      }
    } catch (error) {
      console.error("Error uploading file:", error);

      // ENHANCED ERROR HANDLING: Show specific error messages
      let errorMessage = "Failed to upload file. Please try again.";

      if (error instanceof Error) {
        if (error.message.includes("too large")) {
          errorMessage = error.message;
        } else if (error.message.includes("timeout")) {
          errorMessage =
            "Upload timeout. Please check your internet connection and try again.";
        } else if (error.message.includes("not authenticated")) {
          errorMessage = "You must be logged in to upload files.";
        } else {
          errorMessage = `Upload failed: ${error.message}`;
        }
      }

      alert(errorMessage);

      // Update node status to show error
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                processingStatus: "failed",
                processingMessage: "Upload failed",
              },
            }
            : node
        )
      );
    }
  };

  // Manual PDF renderer removed in favor of BetterPDFViewer


  // Cleanup object URL when component unmounts
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      // Also clean up if fileUrl is a blob URL (legacy cleanup)
      if (fileUrl && fileUrl.startsWith('blob:')) {
        URL.revokeObjectURL(fileUrl);
      }
    };
  }, [fileUrl]);



  const handlePageChange = useCallback((page: number) => {
    // If PDF hasn't been initialized yet, check if this matches the saved page
    if (!pdfInitializedRef.current) {
      if (page === savedPageRef.current) {
        console.log('✅ [FileNode] PDF initialized with correct page:', { id, page });
        // Mark as initializing to block any page changes during the delay
        pdfInitializedRef.current = 'initializing' as any;
        // Wait 2 seconds before allowing new page changes to avoid PDF viewer's initial page flipping
        setTimeout(() => {
          pdfInitializedRef.current = true;
          console.log('🔓 [FileNode] PDF ready for page tracking:', { id });
        }, 2000);
        return; // Don't save, this is the initial load
      } else {
        console.log('⏭️ [FileNode] Ignoring wrong initial page, waiting for correct page:', {
          id,
          receivedPage: page,
          expectedPage: savedPageRef.current
        });
        return; // Ignore until we get the right page
      }
    }

    // Still initializing, block all changes
    if (pdfInitializedRef.current === 'initializing') {
      console.log('⏳ [FileNode] Still initializing, ignoring page change:', { id, page });
      return;
    }

    // Ignore rapid successive calls (debounce within the same page)
    if (page === savedPageRef.current) {
      return; // Already on this page, no need to save again
    }

    console.log('📄 [FileNode] Persisting page:', { id, page });
    setCurrentPage(page);
    savedPageRef.current = page;

    // Update node data directly - this will trigger CanvasEditor save
    setNodes((nodes) =>
      nodes.map((node) =>
        node.id === id
          ? {
            ...node,
            data: {
              ...node.data,
              currentPage: page,
            },
          }
          : node
      )
    );
  }, [id, setNodes]);

  // PDF selection detection is now handled by BetterPDFViewer callback
  const handleBetterPDFSelection = useCallback((text: string, page: number) => {
    console.log('✅ CustomNodes: PDF selection received from BetterPDFViewer:', text.substring(0, 50));

    // Create new selection object
    const newSelection = {
      text,
      page,
      // section could be added here if we want to try parsing it from text
    };

    setPdfSelection(newSelection);

    // Update node data with selection
    setNodes((nodes) =>
      nodes.map((node) =>
        node.id === id
          ? {
            ...node,
            data: {
              ...node.data,
              pdfSelection: newSelection,
            },
          }
          : node
      )
    );

    // Trigger context refresh for connected nodes
    if (typeof window !== 'undefined') {
      console.log('📢 Dispatching pdfSelectionChanged event for node:', id);
      window.dispatchEvent(new CustomEvent('pdfSelectionChanged', {
        detail: { nodeId: id, selection: newSelection }
      }));
    }
  }, [id, setNodes]);
  const _handleDownload = () => {
    if (uploadedFile) {
      const url = URL.createObjectURL(uploadedFile);
      const a = document.createElement("a");
      a.href = url;
      a.download = uploadedFile.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  // Helper to determine file type from extension
  const getFileType = (
    fileName: string
  ): "pdf" | "document" | "code" | "image" | "csv" | "unknown" => {
    if (!fileName) return "unknown";
    const extension = fileName.split(".").pop()?.toLowerCase();

    if (extension === "pdf") return "pdf";
    if (extension === "csv") return "csv";
    if (["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(extension || ""))
      return "document";
    if (
      [
        "js",
        "jsx",
        "ts",
        "tsx",
        "py",
        "java",
        "cpp",
        "c",
        "css",
        "html",
        "json",
        "md",
        "txt",
      ].includes(extension || "")
    )
      return "code";
    if (["jpg", "jpeg", "png", "gif", "svg", "webp"].includes(extension || ""))
      return "image";

    return "unknown";
  };

  // Render file viewer when file is uploaded or exists in data
  const effectiveFileName = uploadedFile?.name || (data.fileName as string) || "";
  const fileType = getFileType(effectiveFileName);

  // DEBUG: Monitor state changes (MOVED TO CORRECT SCOPE)
  useEffect(() => {
    console.log(`🔍 [FileNode ${id}] State Report:`, {
      current_fileUrl: fileUrl,
      data_fileUrl: data?.fileUrl,
      data_fileName: data?.fileName,
      derived_fileType: fileType,
      processingStatus: data?.processingStatus,
      hasUploadedFile: !!uploadedFile,
      effective_name: effectiveFileName
    });
  }, [fileUrl, data.fileUrl, data.fileName, fileType, data.processingStatus, uploadedFile, effectiveFileName, id]);

  // Cleanup object URL when component unmounts
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      // Also clean up if fileUrl is a blob URL (legacy cleanup)
      if (fileUrl && fileUrl.startsWith('blob:')) {
        URL.revokeObjectURL(fileUrl);
      }
    };
  }, [fileUrl]);

  // Render upload interface if no file uploaded AND no fileUrl in data
  if (!uploadedFile && !fileUrl) {
    return (
      <div className="relative">
        <NodeResizer
          isVisible={true}
          minWidth={300}
          minHeight={300}
          color="#D1D5DB"
          handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
          lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
          onResize={(_, params) => {
            const { width, height } = params;
            if (nodeContainerRef.current) {
              nodeContainerRef.current.style.width = `${width}px`;
              nodeContainerRef.current.style.height = `${height}px`;
            }
          }}
          onResizeEnd={(_, params) => {
            const { width, height } = params;
            setNodes((nodes) =>
              nodes.map((node) =>
                node.id === id
                  ? {
                    ...node,
                    style: {
                      ...node.style,
                      width,
                      height,
                    },
                    data: {
                      ...node.data,
                      focusDimensions: { width, height },
                    },
                  }
                  : node
              )
            );
          }}
        />

        {/* Header Bar - Outside Node */}
        <div
          className={`drag-handle bg-transparent border-transparent ${data._responsiveMode ? 'rounded-none' : 'rounded-t-xl'} px-3 py-2.5 flex items-center justify-between gap-2 z-[250] cursor-grab active:cursor-grabbing`}
          style={{
            width: `${nodeWidth}px`,
            zIndex: 1000 + ((data as CustomNodeData)?.zIndex as number || 1), // Base z-index + custom z-index to override React Flow
            ...(data._responsiveMode && { borderRadius: 0 }),
          }}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {/* Title */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {/* 3x3 Dot Grid Icon */}
            <svg className="w-4 h-4 text-gray-400 dark:text-gray-500 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
              <circle cx="3" cy="3" r="1.5" />
              <circle cx="8" cy="3" r="1.5" />
              <circle cx="13" cy="3" r="1.5" />
              <circle cx="3" cy="8" r="1.5" />
              <circle cx="8" cy="8" r="1.5" />
              <circle cx="13" cy="8" r="1.5" />
              <circle cx="3" cy="13" r="1.5" />
              <circle cx="8" cy="13" r="1.5" />
              <circle cx="13" cy="13" r="1.5" />
            </svg>

            {/* Use existing header system: show file name or processing message when upload begins */}
            <div className="flex flex-col min-w-0 flex-1">
              {data.processingStatus ? (
                <span
                  className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate"
                  title={(data.fileName as string) || data.processingMessage || nodeLabel}
                >
                  {(data.fileName as string) || data.processingMessage || nodeLabel}
                </span>
              ) : (
                <InlineRenameLabel
                  label={nodeLabel}
                  nodeId={id}
                  setNodes={setNodes}
                  className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate"
                />
              )}

              {data.processingStatus && (
                <div className="flex items-center gap-1.5 text-xs">
                  {data.processingStatus === "uploading" && (
                    <>
                      <div className="w-2 h-2 border border-orange-500 border-t-transparent rounded-full animate-spin"></div>
                      <span className="text-orange-600 dark:text-orange-400 truncate">Uploading...</span>
                    </>
                  )}
                  {data.processingStatus === "processing" && (
                    <>
                      <div className="w-2 h-2 border border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                      <span className="text-blue-600 dark:text-blue-400 truncate">Processing...</span>
                    </>
                  )}
                  {data.processingStatus === "completed" && (
                    <>
                      <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                      <span className="text-green-600 dark:text-green-400 truncate">Ready to Chat</span>
                    </>
                  )}
                  {data.processingStatus === "failed" && (
                    <>
                      <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                      <span className="text-red-600 dark:text-red-400 truncate">Processing failed</span>
                    </>
                  )}
                  {data.processingStatus === "uploaded" && (
                    <>
                      <div className="w-2 h-2 bg-yellow-500 rounded-full"></div>
                      <span className="text-yellow-600 dark:text-yellow-400 truncate">Uploaded</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Buttons Container - Visible only on hover */}
          <div className={`flex items-center gap-2 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
            {/* Split View Button */}
            <button
              onClick={handleSplitFocus}
              className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
              title="Split view - Node takes 50% canvas"
              aria-label="Split view focus"
            >
              <Columns className="w-3.5 h-3.5" strokeWidth={2} />
            </button>

            {/* Bookmark Button */}
            <button
              onClick={(e) => {
                e.stopPropagation()
                bookmarkNode()
              }}
              disabled={isBookmarking}
              className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              title="Bookmark node"
              aria-label="Bookmark node"
            >
              {isBookmarking ? (
                <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" strokeWidth={2} />
              )}
            </button>

            {/* Copy/Duplicate Button */}
            <button
              onClick={(e) => {
                e.stopPropagation()
                duplicateNode()
              }}
              disabled={isDuplicating}
              className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              title="Duplicate node"
              aria-label="Duplicate node"
            >
              {isDuplicating ? (
                <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={2} />
              )}
            </button>

            {/* Full Focus Button */}
            <button
              onClick={handleFullFocus}
              className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
              title="Full focus - Node takes entire viewport"
              aria-label="Full screen focus"
            >
              <Maximize2 className="w-3.5 h-3.5" strokeWidth={2} />
            </button>

            {/* Delete Button */}
            <button
              onClick={(e) => {
                e.stopPropagation()
                deleteNode()
              }}
              disabled={isDeleting}
              className={`w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm`}
              title="Delete node"
              aria-label="Delete node"
            >
              {isDeleting ? (
                <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
              )}
            </button>
          </div>
        </div>


        <div
          ref={nodeContainerRef}
          className={`
            group relative bg-white dark:bg-gray-800
            ${data._responsiveMode ? 'rounded-none shadow-none' : 'rounded-xl shadow-lg'}
            border-2
            transition-all duration-200
            ${data._responsiveMode ? '' : 'hover:shadow-xl'}
            flex flex-col
            overflow-visible
            ${selected && !data._responsiveMode
              ? "border-blue-500 dark:border-blue-400 shadow-2xl"
              : data._responsiveMode
                ? "border-gray-200 dark:border-gray-700"
                : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
            }
          `}
          style={{
            width: `${nodeWidth}px`,
            height: `${nodeHeight}px`,
            zIndex: 1000 + ((data as any)?.zIndex || 1),
            ...(data._responsiveMode && { borderRadius: 0 }),
          }}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          <div className="nodrag nopan px-4 py-4 flex-1 flex flex-col min-h-0">
            {/* Connection Handles */}
            <Handle
              type="source"
              position={Position.Left}
              id={`${id}-source-left`}
              style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
              isConnectable={isConnectable}
              className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
            />
            <Handle
              type="target"
              position={Position.Left}
              id={`${id}-target-left`}
              style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
              isConnectable={isConnectable}
              className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
            />
            <Handle
              type="source"
              position={Position.Right}
              id={`${id}-source-right`}
              style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
              isConnectable={isConnectable}
              className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
            />
            <Handle
              type="target"
              position={Position.Right}
              id={`${id}-target-right`}
              style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
              isConnectable={isConnectable}
              className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
            />
            <Handle
              type="target"
              position={Position.Top}
              id={`${id}-target-top`}
              style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
              isConnectable={isConnectable}
              className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
            />
            <Handle
              type="source"
              position={Position.Top}
              id={`${id}-source-top`}
              style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
              isConnectable={isConnectable}
              className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
            />
            <Handle
              type="source"
              position={Position.Bottom}
              id={`${id}-source-bottom`}
              style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
              isConnectable={isConnectable}
              className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
            />
            <Handle
              type="target"
              position={Position.Bottom}
              id={`${id}-target-bottom`}
              style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
              isConnectable={isConnectable}
              className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
            />

            <div className="flex-1 flex flex-col">
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => !isUrlInputMode && fileInputRef.current?.click()}
                className={`
                  flex-1 border-2 border-dashed rounded-xl
                  flex flex-col items-center justify-center
                  transition-all duration-300 relative
                  ${isDragging
                    ? "border-blue-500 bg-blue-50/50 dark:bg-blue-900/10 scale-[0.99]"
                    : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                  }
                `}
              >
                {!isUrlInputMode ? (
                  <>
                    <div className="w-16 h-16 bg-gray-100 dark:bg-gray-700/50 rounded-full flex items-center justify-center mb-6">
                      <CloudUpload className="w-8 h-8 text-gray-500 dark:text-gray-400" />
                    </div>

                    <div className="text-center space-y-2 mb-8">
                      <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                        Drag & drop your file here
                      </h3>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        or click anywhere to browse files
                      </p>
                    </div>

                    <p className="text-[11px] text-gray-400 dark:text-gray-500 mb-10 text-center max-w-[240px]">
                      Supports PDF, CSV, Word, Excel, PowerPoint, text files, images
                    </p>

                    <div className="flex items-center gap-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        className="flex items-center gap-2 px-5 py-2.5 bg-gray-900 dark:bg-gray-700 hover:bg-black dark:hover:bg-gray-600 text-white rounded-full text-sm font-medium transition-all shadow-sm active:scale-95"
                      >
                        <Upload className="w-4 h-4" />
                        Upload files
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsUrlInputMode(true);
                        }}
                        className="flex items-center gap-2 px-5 py-2.5 bg-gray-900 dark:bg-gray-700 hover:bg-black dark:hover:bg-gray-600 text-white rounded-full text-sm font-medium transition-all shadow-sm active:scale-95"
                      >
                        <Globe className="w-4 h-4" />
                        Websites
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="w-full max-w-[280px] space-y-4 p-4 animate-in fade-in zoom-in duration-200">
                    <div className="flex items-center gap-2 mb-2">
                      <Globe className="w-5 h-5 text-blue-500" />
                      <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 uppercase tracking-tight">Import from URL</h3>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        placeholder="Paste link here..."
                        autoFocus
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !isConverting) handleUrlToPdf();
                          if (e.key === 'Escape') setIsUrlInputMode(false);
                        }}
                        className="flex-1 px-3 py-2 text-sm text-gray-700 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        disabled={isConverting}
                      />
                      <button
                        onClick={handleUrlToPdf}
                        disabled={!urlInput || isConverting}
                        className="p-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50"
                      >
                        {isConverting ? <RotateCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      onClick={() => setIsUrlInputMode(false)}
                      className="text-xs text-center w-full text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                    >
                      Back to file upload
                    </button>
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </div>
            </div>
          </div>
        </div>
      </div >
    );
  }


  return (
    <div className="relative">
      <NodeResizer
        isVisible={true}
        minWidth={300}
        minHeight={300}
        color="#D1D5DB"
        handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
        lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
        onResize={(_, params) => {
          const { width, height } = params;
          // Update local styles immediately for smoothness
          if (nodeContainerRef.current) {
            nodeContainerRef.current.style.width = `${width}px`;
            nodeContainerRef.current.style.height = `${height}px`;
          }
        }}
        onResizeEnd={(_, params) => {
          const { width, height } = params;
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    height,
                  },
                  data: {
                    ...node.data,
                    focusDimensions: { width, height },
                  },
                }
                : node
            )
          );
        }}
      />

      {/* Resize Handle Indicator removed for a subtler UI */}

      {/* Header Bar - Outside Node */}
      <div
        className={`bg-transparent border-transparent ${data._responsiveMode ? 'rounded-none' : 'rounded-t-xl'} px-3 py-2.5 flex items-center justify-between gap-2 z-[250] cursor-grab active:cursor-grabbing`}
        style={{
          width: `${nodeWidth}px`,
          height: `${nodeHeight}px`,
          zIndex: 1000 + ((data as CustomNodeData)?.zIndex as number || 1), // Base z-index + custom z-index to override React Flow
          ...(data._responsiveMode && { borderRadius: 0 }),
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* 3x3 Dot Grid Icon */}
          <svg className="w-4 h-4 text-gray-400 dark:text-gray-500 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
            <circle cx="3" cy="3" r="1.5" />
            <circle cx="8" cy="3" r="1.5" />
            <circle cx="13" cy="3" r="1.5" />
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="13" cy="8" r="1.5" />
            <circle cx="3" cy="13" r="1.5" />
            <circle cx="8" cy="13" r="1.5" />
            <circle cx="13" cy="13" r="1.5" />
          </svg>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate" title={uploadedFile?.name || (data.fileName as string) || nodeLabel}>
              {uploadedFile?.name || (data.fileName as string) || nodeLabel}
            </span>
            {data.processingStatus && (
              <div className="flex items-center gap-1.5 text-xs">
                {data.processingStatus === "uploading" && (
                  <>
                    <div className="w-2 h-2 border border-orange-500 border-t-transparent rounded-full animate-spin"></div>
                    <span className="text-orange-600 dark:text-orange-400 truncate">Uploading...</span>
                  </>
                )}
                {data.processingStatus === "processing" && (
                  <>
                    <div className="w-2 h-2 border border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                    <span className="text-blue-600 dark:text-blue-400 truncate">Processing...</span>
                  </>
                )}
                {data.processingStatus === "completed" && (
                  <>
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-green-600 dark:text-green-400 truncate">Ready to Chat</span>
                  </>
                )}
                {data.processingStatus === "failed" && (
                  <>
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-red-600 dark:text-red-400 truncate">Processing failed</span>
                  </>
                )}
                {data.processingStatus === "uploaded" && (
                  <>
                    <div className="w-2 h-2 bg-yellow-500 rounded-full"></div>
                    <span className="text-yellow-600 dark:text-yellow-400 truncate">Uploaded</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Buttons Container - Visible only on hover */}
        <div className={`flex items-center gap-2 flex-shrink-0 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
          {/* Split View Button */}
          <button
            onClick={handleSplitFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Split view - Node takes 50% canvas"
            aria-label="Split view focus"
          >
            <Columns className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Bookmark Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              bookmarkNode()
            }}
            disabled={isBookmarking}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Bookmark node"
            aria-label="Bookmark node"
          >
            {isBookmarking ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : isBookmarked ? (
              <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={2} fill="currentColor" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Copy/Duplicate Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              duplicateNode()
            }}
            disabled={isDuplicating}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Duplicate node"
            aria-label="Duplicate node"
          >
            {isDuplicating ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Full Focus Button */}
          <button
            onClick={handleFullFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Full focus - Node takes entire viewport"
            aria-label="Full screen focus"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Delete Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              deleteNode()
            }}
            disabled={isDeleting}
            className={`w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm`}
            title="Delete node"
            aria-label="Delete node"
          >
            {isDeleting ? (
              <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>
        </div>
      </div>

      {/* Main Node Card - File Viewer */}
      <div
        ref={nodeContainerRef}
        data-node-id={id}
        data-node-type={semanticType}
        data-node-label={nodeLabel}
        data-canvas-id={canvasId ?? ''}
        data-bookmark-selectable="true"
        className={`
          group relative bg-white dark:bg-gray-800
          ${data._responsiveMode ? 'rounded-none shadow-none' : 'rounded-xl shadow-lg'}
          border-2
          transition-all duration-200
          ${data._responsiveMode ? '' : 'hover:shadow-xl'}
          flex flex-col
          overflow-visible
          ${selected && !data._responsiveMode
            ? "border-gray-300 dark:border-gray-600 shadow-2xl cursor-default"
            : data._responsiveMode
              ? "border-gray-200 dark:border-gray-700 cursor-default"
              : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 cursor-default"
          }
        `}
        style={{
          width: `${nodeWidth}px`,
          height: `${nodeHeight}px`,
          zIndex: 1000 + ((data as any)?.zIndex || 1), // Base z-index + custom z-index to override React Flow
          ...(data._responsiveMode && { borderRadius: 0 }),
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Inner content wrapper with overflow hidden (except for PDF) - Reserve space for selection indicator */}
        <div className={`w-full ${pdfSelection && pdfSelection.text ? 'h-[calc(100%-50px-68px)]' : 'h-[calc(100%-0px)]'} ${fileType === "pdf" ? 'overflow-visible' : 'overflow-hidden'} ${data._responsiveMode ? '' : ''}`}>

          {/* File Content Area */}
          <div
            className={`w-full h-full bg-gray-50 dark:bg-gray-900 flex flex-col items-start justify-start ${fileType === "pdf" ? 'overflow-visible p-0' : 'overflow-auto'} ${fileType === "image" ? "p-0" : "p-4"}`}
            onWheelCapture={(e) => {
              // Prevent canvas zoom when scrolling in file viewer
              e.stopPropagation();
            }}
          >
            {/* PDF Viewer - Uses browser's native PDF viewer with iframe */}
            {/* PDF Viewer - Uses BetterPDFViewer for superior text selection */}
            {fileType === "pdf" && (
              <>
                {/* Show Skeleton Loader during upload OR if URL is missing (initializing) to prevent errors and ensure consistent UX */}
                {(data.processingStatus === 'uploading' || (!fileUrl && data.processingStatus !== 'failed')) ? (
                  <div className="w-full h-full p-6 flex flex-col gap-6 animate-pulse bg-white dark:bg-gray-900">
                    {/* Header Skeleton */}
                    <div className="flex justify-between items-center border-b border-gray-100 dark:border-gray-800 pb-4">
                      <div className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-1/3"></div>
                      <div className="h-6 bg-gray-100 dark:bg-gray-800 rounded w-20"></div>
                    </div>

                    {/* Toolbar Skeleton */}
                    <div className="h-10 bg-gray-100 dark:bg-gray-800 rounded w-full"></div>

                    {/* Content Skeleton */}
                    <div className="flex-1 space-y-4">
                      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-full"></div>
                      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-full"></div>
                      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-5/6"></div>
                      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-4/6"></div>
                      <div className="h-32 bg-gray-100 dark:bg-gray-800 rounded w-full mt-6"></div>
                      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-full"></div>
                      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4"></div>
                    </div>

                    {/* Loading Status Text */}
                    <div className="flex items-center justify-center gap-2 text-sm text-gray-400 mt-4">
                      <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                      <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-75"></div>
                      <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-150"></div>
                    </div>
                  </div>
                ) : (
                  fileUrl && (
                    <BetterPDFViewer
                      fileUrl={fileUrl}
                      className={!data._responsiveMode ? 'rounded-b-xl' : ''}
                      onSelectionChange={handleBetterPDFSelection}
                      annotations={Array.isArray(data.annotations) ? data.annotations : (EMPTY_ANNOTATIONS as any[])}
                      onRemoveAnnotation={undefined}
                      initialPage={currentPage}
                      onPageChange={handlePageChange}
                      searchText={(data.searchText as string) || ''}
                      searchTimestamp={(data.searchTimestamp as number) || 0}
                    />
                  )
                )}
              </>
            )}

            {fileType === "document" && (
              <iframe
                src={`https://docs.google.com/viewer?url=${encodeURIComponent(
                  fileUrl
                )}&embedded=true`}
                className="w-full h-full border-0"
                title="Document Viewer"
              />
            )}

            {fileType === "image" && (
              <Image
                src={fileUrl}
                alt={effectiveFileName}
                width={800}
                height={600}
                className="w-full h-full object-contain cursor-pointer"
                unoptimized
                onClick={() => setIsImageFullscreen(true)}
              />
            )}

            {fileType === "code" && (
              <div className="w-full h-full overflow-auto bg-gray-900 text-white p-4 rounded">
                <pre className="text-sm font-mono">
                  <code>{fileContent}</code>
                </pre>
              </div>
            )}

            {fileType === "csv" && csvData.length > 0 && (
              <div className="w-full h-full overflow-auto p-4">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700">
                    <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
                      <tr>
                        {csvData[0].map((header, idx) => (
                          <th
                            key={idx}
                            className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider border-r border-gray-200 dark:border-gray-700"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
                      {csvData.slice(1).map((row, rowIdx) => (
                        <tr
                          key={rowIdx}
                          className="hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          {row.map((cell, cellIdx) => (
                            <td
                              key={cellIdx}
                              className="px-4 py-2 text-sm text-gray-900 dark:text-gray-100 border-r border-gray-200 dark:border-gray-700"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {fileType === "unknown" && (
              <div className="text-center">
                <div className="w-16 h-16 bg-gray-200 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg
                    className="w-8 h-8 text-gray-500 dark:text-gray-400"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                </div>
                <p className="text-gray-600 dark:text-gray-300">{effectiveFileName}</p>
                <p className="text-sm text-gray-400 dark:text-gray-500 mt-2">
                  Preview not available for this file type
                </p>
              </div>
            )}
          </div>
        </div>


        {/* Left side handles */}
        <Handle
          type="source"
          position={Position.Left}
          id={`${id}-source-left`}
          isConnectable={isConnectable}
          className={`!absolute !left-0 !top-1/2 !transform !-translate-x-1/2 !-translate-y-1/2 !z-[200] ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          style={{
            opacity: isHovered ? 1 : 0.8,
          }}
        />
        <Handle
          type="target"
          position={Position.Left}
          id={`${id}-target-left`}
          isConnectable={isConnectable}
          className={`!absolute !left-0 !top-1/2 !transform !-translate-x-1/2 !-translate-y-1/2 !opacity-0 !pointer-events-none ${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        {/* Right side handles - source and target */}
        <Handle
          type="source"
          position={Position.Right}
          id={`${id}-source-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Right}
          id={`${id}-target-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Top}
          id={`${id}-target-top`}
          style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Top}
          id={`${id}-source-top`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id={`${id}-source-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Bottom}
          id={`${id}-target-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
      </div>

      {/* Image Fullscreen Overlay */}
      {isImageFullscreen && fileType === "image" && typeof window !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 bg-black/90 dark:bg-black/95 flex items-center justify-center z-[999999]"
            style={{
              width: "100vw",
              height: "100vh",
              zIndex: 999999,
            }}
            onClick={() => setIsImageFullscreen(false)}
          >
            {/* Close button */}
            <button
              type="button"
              className="absolute top-4 right-4 bg-white/10 hover:bg-white/20 dark:bg-gray-800/50 dark:hover:bg-gray-700/50 backdrop-blur-sm text-white rounded-full p-3 transition-colors z-10"
              onClick={(e) => {
                e.stopPropagation();
                setIsImageFullscreen(false);
              }}
              title="Close fullscreen"
            >
              <svg
                className="w-6 h-6"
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

            {/* Fullscreen image */}
            <div
              className="max-w-[95vw] max-h-[95vh] flex items-center justify-center p-8"
              onClick={(e) => e.stopPropagation()}
            >
              <Image
                src={fileUrl}
                alt={effectiveFileName}
                width={1920}
                height={1080}
                className="max-w-full max-h-full object-contain"
                unoptimized
              />
            </div>
          </div>,
          document.body
        )}
    </div >
  );
}

export function ScreenshotNode({ data, isConnectable, id, selected }: NodeProps) {
  const { setNodes } = useReactFlow()
  const _responseContainerRef = useRef<HTMLDivElement>(null)
  const nodeContainerRef = useRef<HTMLDivElement>(null)
  const [isImageFullscreen, setIsImageFullscreen] = useState(false)
  const [isOcrExpanded, setIsOcrExpanded] = useState(false)
  const [ocrText, setOcrText] = useState<string>(() => {
    // Restore OCR text from node data if previously extracted
    return typeof data.ocrText === 'string' ? data.ocrText : ''
  })
  const [isOcrLoading, setIsOcrLoading] = useState(false)

  // Restore OCR text when node data changes (e.g., canvas reload)
  useEffect(() => {
    if (typeof data.ocrText === 'string' && data.ocrText !== ocrText) {
      setOcrText(data.ocrText)
      if (data.ocrText.trim()) {
        setIsOcrExpanded(true)
      }
    }
  }, [data.ocrText])

  const _handleDelete = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    event.preventDefault()
    setNodes((nodes) => nodes.filter((node) => node.id !== id))
  }

  // Simple context management
  const {
    contexts: _contexts,
    enabledContexts: _enabledContexts,
    totalContextLength: _totalContextLength,
    isLoading: _contextLoading,
    canReceiveContext: _canReceiveContext,
    summary: _contextSummary,
    toggleContext: _toggleContext,
    getFormattedEnabledContext: _getFormattedEnabledContext
  } = useSimpleNodeContext(id, 'prompt', selected)

  const _modes = PROMPT_MODE_CONFIGS

  const _markdownComponents = {
    code: ({ inline, className, children, ...props }: { inline?: boolean; className?: string; children?: ReactNode; node?: unknown }) => {
      const match = /language-(\w+)/.exec(className || '')
      if (!inline && match) {
        return (
          <SyntaxHighlighter
            style={vscDarkPlus}
            language={match[1]}
            PreTag="div"
            className="rounded-lg text-sm my-4"
            {...props}
          >
            {String(children ?? '').replace(/\n$/, '')}
          </SyntaxHighlighter>
        )
      }
      return (
        <code className={className} {...props}>
          {children}
        </code>
      )
    },
  } satisfies MarkdownComponents

  // Check if we're in responsive mode
  const isResponsiveMode = (data as CustomNodeData)._responsiveMode === 'fullscreen' ||
    (data as CustomNodeData)._responsiveMode === 'split-screen';
  const containerWidth = (data as CustomNodeData)._containerWidth as number | undefined;
  const containerHeight = (data as CustomNodeData)._containerHeight as number | undefined;

  const [dimensions, setDimensions] = useState<{ width: number; height: number }>(() => ({
    width: typeof data.width === 'number' ? data.width : 560,
    height: typeof data.height === 'number' ? data.height : 420,
  }))

  // Sync with external data changes
  useEffect(() => {
    let next = {
      width: typeof data.width === 'number' ? data.width : 560,
      height: typeof data.height === 'number' ? data.height : 420,
    };

    // Override with responsive dimensions if in responsive mode
    if (isResponsiveMode && containerWidth && containerHeight) {
      next = {
        width: Math.max(containerWidth - (data._responsiveMode === 'split-screen' ? 8 : 16), 300), // Split-screen: smaller padding, Fullscreen: minimal padding
        height: Math.max(containerHeight - (data._responsiveMode === 'split-screen' ? 8 : 16), 200),
      };
    }
    setDimensions((prev) =>
      prev.width === next.width && prev.height === next.height ? prev : next
    )
  }, [data.width, data.height, data._responsiveMode, containerWidth, containerHeight])

  const [isHovered, setIsHovered] = useState(false)
  const [isImageLoaded, setIsImageLoaded] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  // Removed fixed containerWidth/imageHeight calculations in favor of dimensions state
  const src = (data.fileUrl as string) || (data.previewUrl as string) || ''
  const previewUrl = (data.previewUrl as string) || ''
  const status = (data.uploadStatus as string) || (data.processingStatus as string) || 'idle'
  const label = (data.label as string) || 'Screenshot'
  const fileName = (data.fileName as string) || 'screenshot.png'
  const isUploaded = Boolean(data.fileUrl)
  const isUploading = status === 'uploading'
  const isFailed = status === 'failed'
  const isSavingNow = isSaving || isUploading
  const _statusLabel = isUploaded ? 'Saved' : isSavingNow ? 'Saving…' : isFailed ? 'Failed' : 'Unsaved'
  const helperMessage =
    (data.processingMessage as string) ??
    (isUploaded
      ? 'Screenshot saved'
      : isFailed
        ? 'Screenshot failed to save'
        : null)

  // Calculate image container height: node height - header - padding - gap
  // Header: ~50px, Padding: 40px (20px top + 20px bottom), Gap: 12px, Helper: ~20px
  const imageContainerHeight = useMemo(() => {
    const headerHeight = 50
    const paddingTop = 20
    const paddingBottom = 20
    const gap = 12
    const helperMessageHeight = helperMessage ? 20 : 0
    return dimensions.height - headerHeight - paddingTop - paddingBottom - gap - helperMessageHeight
  }, [dimensions.height, helperMessage])
  const {
    duplicateNode,
    deleteNode,
    bookmarkNode,
    isBookmarking,
    isDuplicating,
    isDeleting,
  } = useNodeActionsWithSplitModeSupport(id, data)
  const isBookmarked = useIsNodeBookmarked(id)

  const { enterFocusFull, enterFocusHalf } = useAdvancedFocusModeStore()

  const handleFullFocus = (e: React.MouseEvent) => {
    e.stopPropagation()
    // ScreenshotNode always contains an image, so show image fullscreen
    if (src) {
      setIsImageFullscreen(true)
      return
    }
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusFull(id, canvasState)
  }

  const handleSplitFocus = (e: React.MouseEvent) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusHalf(id, 'left', canvasState)
  }

  useEffect(() => {
    setIsImageLoaded(false)
  }, [src])

  const handleDownload = useCallback(() => {
    if (!src) return
    const a = document.createElement('a')
    a.href = src
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    a.remove()
  }, [fileName, src])

  const handleOpen = useCallback(() => {
    if (!src) return
    window.open(src, '_blank', 'noopener,noreferrer')
  }, [src])

  const handleExtractText = useCallback(async () => {
    if (!src) return

    setIsOcrLoading(true)
    try {
      // Dynamically import tesseract.js to avoid SSR issues
      const { createWorker } = await import('tesseract.js')
      const worker = await createWorker('eng')

      const { data: { text } } = await worker.recognize(src)
      await worker.terminate()

      const extractedText = text.trim()
      setOcrText(extractedText)
      setIsOcrExpanded(true)

      // Persist OCR text to node data for later retrieval
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                ocrText: extractedText,
                ocrExtractedAt: new Date().toISOString(),
              },
            }
            : node
        )
      )

      // OCR text is stored in node_data and retrieved directly for RAG
      // No embeddings needed for small content
    } catch (error) {
      console.error('OCR extraction failed:', error)
      alert('Failed to extract text from image. Please try again.')
    } finally {
      setIsOcrLoading(false)
    }
  }, [src, id, setNodes])

  const handleSave = useCallback(async () => {
    if (isUploaded || isSavingNow) return
    if (!previewUrl) {
      alert('Screenshot preview is missing. Please capture it again.')
      return
    }

    const canvasId = data.canvasId as string | undefined
    if (!canvasId) {
      console.error('Screenshot node missing canvasId; aborting save.')
      alert('Unable to save screenshot. Canvas information is missing.')
      return
    }

    setIsSaving(true)
    setNodes((nodes) =>
      nodes.map((node) =>
        node.id === id
          ? {
            ...node,
            data: {
              ...node.data,
              uploadStatus: 'uploading',
              processingStatus: 'uploading',
              processingMessage: 'Saving screenshot…',
            },
          }
          : node
      )
    )

    try {
      const response = await fetch(previewUrl)
      const arrayBuffer = await response.arrayBuffer()
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      const targetFileName =
        (data.fileName as string) || `canvas-screenshot-${timestamp}.png`

      const { publicUrl } = await uploadFile(arrayBuffer, targetFileName, 'image/png', canvasId, id)

      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                fileUrl: publicUrl,
                previewUrl: publicUrl,
                uploadStatus: 'uploaded',
                processingStatus: 'processing_ocr',
                processingMessage: 'Extracting text from image...',
                updatedAt: new Date().toISOString(),
              },
            }
            : node
        )
      )

      // Trigger Kreuzberg OCR to extract text from the screenshot
      // Wait briefly for canvas auto-save to sync node to database first
      setTimeout(() => {
        triggerImageOCR(id, publicUrl, 'screenshot').then((ocrResult) => {
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  data: {
                    ...node.data,
                    processingStatus: 'completed',
                    processingMessage: ocrResult.success
                      ? `Screenshot saved (${ocrResult.metadata?.wordCount || 0} words extracted)`
                      : 'Screenshot saved',
                    ocrText: ocrResult.extractedText || node.data.ocrText,
                  },
                }
                : node
            )
          )
        }).catch((err) => {
          console.warn('OCR processing failed (non-blocking):', err)
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  data: {
                    ...node.data,
                    processingStatus: 'completed',
                    processingMessage: 'Screenshot saved',
                  },
                }
                : node
            )
          )
        })
      }, 3000) // Wait 3 seconds for canvas sync before triggering OCR

      window.dispatchEvent(new Event('flowsurf:request-save'))

      void fetch(`/api/canvas-events/${canvasId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventType: 'screenshot_saved',
          eventData: { nodeId: id, fileName: targetFileName },
        }),
      }).catch((eventError) => {
        console.warn('Failed to record screenshot save event', eventError)
      })
    } catch (error) {
      console.error('Failed to save screenshot', error)
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                uploadStatus: 'failed',
                processingStatus: 'failed',
                processingMessage: 'Screenshot failed to save',
              },
            }
            : node
        )
      )
      alert('Failed to save screenshot. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }, [data.canvasId, data.fileName, id, isSavingNow, isUploaded, previewUrl, setNodes])

  return (
    <div className="relative">
      <NodeResizer
        isVisible={true}
        minWidth={300}
        minHeight={300}
        color="#D1D5DB"
        handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
        lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
        onResize={(_, params) => {
          const { width, height } = params;
          // Update local styles immediately for smoothness
          if (nodeContainerRef.current) {
            nodeContainerRef.current.style.width = `${width}px`;
            nodeContainerRef.current.style.height = `${height}px`;
          }
          setDimensions({ width, height });
        }}
        onResizeEnd={(_, params) => {
          const { width, height } = params;
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  data: {
                    ...node.data,
                    width,
                    height,
                  },
                }
                : node
            )
          );
        }}
      />

      {/* Resize Handle Indicator removed for a subtler UI */}

      {/* Header Bar - Outside Node (matches ChatNode style) */}
      <div
        className={`drag-handle bg-transparent border-transparent ${data._responsiveMode ? 'rounded-none' : 'rounded-t-xl'} px-3 py-2.5 flex items-center justify-between gap-2 z-[250] cursor-grab active:cursor-grabbing`}
        style={{
          width: `${dimensions.width}px`,
          marginBottom: '-1px', // Connect visually with the node below
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* 3x3 Dot Grid Icon */}
          <svg className="w-4 h-4 text-gray-400 dark:text-gray-500 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
            <circle cx="3" cy="3" r="1.5" />
            <circle cx="8" cy="3" r="1.5" />
            <circle cx="13" cy="3" r="1.5" />
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="13" cy="8" r="1.5" />
            <circle cx="3" cy="13" r="1.5" />
            <circle cx="8" cy="13" r="1.5" />
            <circle cx="13" cy="13" r="1.5" />
          </svg>
          <InlineRenameLabel
            label={label}
            nodeId={id}
            setNodes={setNodes}
            className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate"
          />
        </div>

        {/* Buttons Container - Visible only on hover */}
        <div className={`flex items-center gap-2 flex-shrink-0 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
          {/* Save Button - Only show when not uploaded */}
          {!isUploaded && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                handleSave()
              }}
              disabled={isSavingNow || !previewUrl}
              className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              title={isSavingNow ? 'Saving…' : 'Save'}
              aria-label="Save screenshot"
            >
              {isSavingNow ? (
                <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" strokeWidth={2} />
              )}
            </button>
          )}

          {/* Download Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleDownload()
            }}
            disabled={!previewUrl}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Download"
            aria-label="Download screenshot"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Open Button - Only show when uploaded */}
          {isUploaded && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                handleOpen()
              }}
              className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
              title="Open in new tab"
              aria-label="Open screenshot"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          )}

          {/* OCR/Extract Text Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              if (isOcrExpanded) {
                setIsOcrExpanded(false)
              } else if (ocrText) {
                setIsOcrExpanded(true)
              } else {
                handleExtractText()
              }
            }}
            disabled={!src || isOcrLoading}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title={isOcrExpanded ? "Hide extracted text" : isOcrLoading ? "Extracting text..." : "Extract text from image"}
            aria-label="Extract text"
          >
            {isOcrLoading ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Split View Button */}
          <button
            onClick={handleSplitFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Split view - Node takes 50% canvas"
            aria-label="Split view focus"
          >
            <Columns className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Bookmark Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              bookmarkNode()
            }}
            disabled={isBookmarking}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Bookmark node"
            aria-label="Bookmark node"
          >
            {isBookmarking ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : isBookmarked ? (
              <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={2} fill="currentColor" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Copy/Duplicate Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              duplicateNode()
            }}
            disabled={isDuplicating}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Duplicate node"
            aria-label="Duplicate node"
          >
            {isDuplicating ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Full Focus Button */}
          <button
            onClick={handleFullFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Full focus - Node takes entire viewport"
            aria-label="Full screen focus"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Delete Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              deleteNode()
            }}
            disabled={isDeleting}
            className={`w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm`}
            title="Delete node"
            aria-label="Delete node"
          >
            {isDeleting ? (
              <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>
        </div>
      </div>

      <div
        ref={nodeContainerRef}
        className={`
          relative group flex flex-col ${data._responsiveMode ? '' : 'rounded-2xl'} border bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-lg
          transition-all duration-200
          ${selected && !data._responsiveMode ? 'border-blue-500 shadow-2xl cursor-default' : 'border-gray-200 dark:border-gray-700 hover:shadow-xl cursor-default'}
        `}
        style={{
          width: dimensions.width,
          height: isOcrExpanded ? undefined : dimensions.height,
          minWidth: 300,
          minHeight: 300,
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Standard Handles - All 4 sides */}
        <Handle
          type="source"
          position={Position.Left}
          id={`${id}-source-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Left}
          id={`${id}-target-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Right}
          id={`${id}-source-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Right}
          id={`${id}-target-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Top}
          id={`${id}-target-top`}
          style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Top}
          id={`${id}-source-top`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id={`${id}-source-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Bottom}
          id={`${id}-target-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        <div className="nodrag nopan relative flex flex-col gap-3 px-5 py-4" style={{ flexShrink: 0 }}>
          <div
            className={`relative overflow-hidden ${data._responsiveMode ? 'rounded-none' : 'rounded-xl'} border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 flex flex-col`}
            style={{
              height: `${imageContainerHeight}px`,
              flexShrink: 0,
            }}
          >
            {!isImageLoaded && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70 dark:bg-gray-800/70 text-xs text-gray-500 dark:text-gray-400 z-10">
                Loading preview…
              </div>
            )}
            <div className="bg-gray-50 dark:bg-gray-800 flex-1 relative w-full h-full">
              <img
                src={src}
                alt={label}
                className="absolute inset-0 w-full h-full object-contain cursor-pointer"
                draggable={false}
                onLoad={() => setIsImageLoaded(true)}
                onClick={() => setIsImageFullscreen(true)}
              />
            </div>
          </div>

          {helperMessage ? (
            <div className="text-[11px] text-gray-500 dark:text-gray-400">{helperMessage}</div>
          ) : null}
        </div>

        {/* OCR Extracted Text Section - Expandable from bottom */}
        {isOcrExpanded && (
          <div className="border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
            <div className="px-4 py-3 flex items-center justify-between border-b border-gray-200 dark:border-gray-700">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Extracted Text
              </h3>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setIsOcrExpanded(false)
                }}
                className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                title="Collapse"
                aria-label="Collapse extracted text"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 py-3 max-h-64 overflow-y-auto">
              {ocrText ? (
                <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap break-words">
                  {ocrText}
                </p>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400 italic">
                  No text extracted from image.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Image Fullscreen Overlay */}
      {isImageFullscreen && typeof window !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 bg-black/90 dark:bg-black/95 flex items-center justify-center z-[999999]"
            style={{
              width: "100vw",
              height: "100vh",
              zIndex: 999999,
            }}
            onClick={() => setIsImageFullscreen(false)}
          >
            {/* Close button */}
            <button
              type="button"
              className="absolute top-4 right-4 bg-white/10 hover:bg-white/20 dark:bg-gray-800/50 dark:hover:bg-gray-700/50 backdrop-blur-sm text-white rounded-full p-3 transition-colors z-10"
              onClick={(e) => {
                e.stopPropagation();
                setIsImageFullscreen(false);
              }}
              title="Close fullscreen"
            >
              <svg
                className="w-6 h-6"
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

            {/* Fullscreen image */}
            <div
              className="max-w-[95vw] max-h-[95vh] flex items-center justify-center p-8"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={src}
                alt={label}
                className="max-w-full max-h-full object-contain"
                draggable={false}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}

// Custom Prompt Node Component - Single prompt execution with mode selection
export function PromptNode({ data, isConnectable, id, selected }: NodeProps) {
  const [inputValue, setInputValue] = useState("");
  const [selectedMode, setSelectedMode] = useState<PromptMode>("general");
  const [isLoading, setIsLoading] = useState(false);
  const [response, setResponse] = useState("");
  const [sources, setSources] = useState<WebSearchSource[]>([]);
  const [isHovered, setIsHovered] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { setNodes, setEdges, getNodes, getEdges } = useReactFlow();
  const nodeData = data as CustomNodeData;
  const canvasId =
    typeof nodeData.canvasId === 'string' ? nodeData.canvasId : undefined;
  const nodeLabel =
    typeof nodeData.label === 'string' ? nodeData.label : 'Prompt node';
  const semanticType =
    typeof nodeData.nodeType === 'string' ? nodeData.nodeType : 'prompt';

  // Check if node has custom dimensions from Focus Mode (stored in data like NoteNode)
  const focusDimensionsData = (data as CustomNodeData).focusDimensions as
    { width?: number; height?: number } | undefined;

  // Check if we're in responsive mode
  const isResponsiveMode = (data as CustomNodeData)._responsiveMode === 'fullscreen' ||
    (data as CustomNodeData)._responsiveMode === 'split-screen';
  const containerWidth = (data as CustomNodeData)._containerWidth as number | undefined;
  const containerHeight = (data as CustomNodeData)._containerHeight as number | undefined;

  const nodeWidth = isResponsiveMode && containerWidth
    ? Math.max(containerWidth - (data._responsiveMode === 'split-screen' ? 8 : 16), data._responsiveMode === 'split-screen' ? 300 : 500) // Split-screen: smaller min-width & padding
    : typeof focusDimensionsData?.width === "number"
      ? focusDimensionsData.width
      : 600;
  const nodeHeight = isResponsiveMode && containerHeight
    ? Math.max(containerHeight - (data._responsiveMode === 'split-screen' ? 8 : 16), data._responsiveMode === 'split-screen' ? 200 : 400) // Split-screen: smaller min-height & padding
    : typeof focusDimensionsData?.height === "number"
      ? focusDimensionsData.height
      : undefined; // PromptNode has variable height by default
  const [isExecuted, setIsExecuted] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedResponse, setEditedResponse] = useState("");
  const [isDownloadingPDF, setIsDownloadingPDF] = useState(false);
  const [isDownloadingDOC, setIsDownloadingDOC] = useState(false);
  const responseContainerRef = useRef<HTMLDivElement>(null);
  const nodeContainerRef = useRef<HTMLDivElement>(null);
  const {
    duplicateNode,
    deleteNode,
    bookmarkNode,
    isBookmarking,
    isDuplicating,
    isDeleting,
  } = useNodeActionsWithSplitModeSupport(id, data)
  const isBookmarked = useIsNodeBookmarked(id)

  // Simple context management
  const {
    contexts,
    enabledContexts,
    totalContextLength,
    isLoading: contextLoading,
    canReceiveContext,
    summary: contextSummary,
    toggleContext,
    getFormattedEnabledContext: _getFormattedEnabledContext,
    refreshContext: _refreshContext,
  } = useSimpleNodeContext(id, "prompt", selected);

  // Enable child node creation from selection
  const { createChildChat } = useChildNodeCreator({
    nodeId: id,
    canvasId,
    userId: data.userId as string,
    sourceLabel: nodeLabel
  });

  useEffect(() => {
    const handleCreateChatEvent = (e: CustomEvent) => {
      const { nodeId, text } = e.detail;
      if (nodeId === id && text) {
        createChildChat(text);
      }
    };

    window.addEventListener('createChatFromSelection', handleCreateChatEvent as EventListener);
    return () => {
      window.removeEventListener('createChatFromSelection', handleCreateChatEvent as EventListener);
    };
  }, [id, createChildChat]);

  const modes = PROMPT_MODE_CONFIGS;

  const markdownComponents = {
    // Code blocks with syntax highlighting
    code: ({
      inline,
      className,
      children,
      ...props
    }: {
      inline?: boolean;
      className?: string;
      children?: ReactNode;
      node?: unknown;
    }) => {
      const match = /language-(\w+)/.exec(className || "");
      if (!inline && match) {
        return (
          <SyntaxHighlighter
            style={vscDarkPlus}
            language={match[1]}
            PreTag="div"
            className="rounded-lg text-sm my-4 shadow-sm"
            {...props}
          >
            {String(children ?? "").replace(/\n$/, "")}
          </SyntaxHighlighter>
        );
      }
      return (
        <code
          className="bg-pink-50 text-pink-700 px-2 py-0.5 rounded text-sm font-mono border border-pink-200"
          {...props}
        >
          {children}
        </code>
      );
    },

    // Tables (ChatGPT/Claude style)
    table: ({ children }: { children?: ReactNode }) => (
      <div className="overflow-x-auto my-6 rounded-lg border border-gray-300 shadow-sm">
        <table className="min-w-full divide-y divide-gray-300">
          {children}
        </table>
      </div>
    ),
    thead: ({ children }: { children?: ReactNode }) => (
      <thead className="bg-gray-100">{children}</thead>
    ),
    tbody: ({ children }: { children?: ReactNode }) => (
      <tbody className="bg-white divide-y divide-gray-200">{children}</tbody>
    ),
    tr: ({ children }: { children?: ReactNode }) => (
      <tr className="hover:bg-gray-50 transition-colors duration-150">{children}</tr>
    ),
    th: ({ children }: { children?: ReactNode }) => (
      <th className="px-6 py-3 text-left text-xs font-bold text-gray-900 uppercase tracking-wider border-b-2 border-gray-300">
        {children}
      </th>
    ),
    td: ({ children }: { children?: ReactNode }) => (
      <td className="px-6 py-4 text-sm text-gray-800 whitespace-nowrap">{children}</td>
    ),

    // Headings with better hierarchy
    h1: ({ children }: { children?: ReactNode }) => (
      <h1 className="text-3xl font-bold text-gray-900 mt-8 mb-4 pb-2 border-b-2 border-gray-200">
        {children}
      </h1>
    ),
    h2: ({ children }: { children?: ReactNode }) => (
      <h2 className="text-2xl font-bold text-gray-900 mt-6 mb-3">
        {children}
      </h2>
    ),
    h3: ({ children }: { children?: ReactNode }) => (
      <h3 className="text-xl font-semibold text-gray-900 mt-5 mb-2">
        {children}
      </h3>
    ),
    h4: ({ children }: { children?: ReactNode }) => (
      <h4 className="text-lg font-semibold text-gray-900 mt-4 mb-2">
        {children}
      </h4>
    ),

    // Paragraphs with better spacing
    p: ({ children }: { children?: ReactNode }) => (
      <p className="text-[15px] text-gray-800 leading-7 mb-4 whitespace-pre-wrap">{children}</p>
    ),

    // Lists with better styling
    ul: ({ children }: { children?: ReactNode }) => (
      <ul className="list-disc list-outside space-y-2 mb-4 ml-6 pl-2">{children}</ul>
    ),
    ol: ({ children }: { children?: ReactNode }) => (
      <ol className="list-decimal list-outside space-y-2 mb-4 ml-6 pl-2">{children}</ol>
    ),
    li: ({ children }: { children?: ReactNode }) => (
      <li className="text-gray-800 leading-relaxed pl-2">{children}</li>
    ),

    // Blockquotes with accent
    blockquote: ({ children }: { children?: ReactNode }) => (
      <blockquote className="border-l-4 border-blue-500 pl-4 py-2 my-4 italic text-gray-700 bg-blue-50 rounded-r">
        {children}
      </blockquote>
    ),

    // Links with better visibility
    a: ({ href, children }: { href?: string; children?: ReactNode }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-blue-600 hover:text-blue-800 font-medium underline decoration-blue-300 hover:decoration-blue-600 transition-colors"
      >
        {children}
      </a>
    ),

    // Horizontal rule
    hr: () => <hr className="my-8 border-t-2 border-gray-300" />,

    // Strong/Bold with darker color
    strong: ({ children }: { children?: ReactNode }) => (
      <strong className="font-bold text-gray-900">{children}</strong>
    ),

    // Emphasis/Italic
    em: ({ children }: { children?: ReactNode }) => (
      <em className="italic text-gray-700">{children}</em>
    ),

    // Preformatted text
    pre: ({ children }: { children?: ReactNode }) => (
      <pre className="bg-gray-900 text-gray-100 rounded-lg p-4 overflow-x-auto my-4 text-sm">
        {children}
      </pre>
    ),
  } satisfies MarkdownComponents;

  // Sanitize/normalize model output before rendering as Markdown.
  // Models sometimes return escaped Markdown (e.g. "\*\*bold\*\*") or
  // HTML-encoded characters. This helper decodes common HTML entities and
  // removes Markdown escaping so ReactMarkdown can render the intended
  // formatting. Runs in the browser only (component is client-side).
  function sanitizeResponse(input?: string) {
    if (!input || typeof input !== 'string') return ''

    let s = input

    // Decode a few common HTML entities if present (safe in browser)
    try {
      if (typeof window !== 'undefined' && window.document) {
        const txt = document.createElement('textarea')
        txt.innerHTML = s
        s = txt.value
      }
    } catch (_e) {
      // ignore - fallback to raw string
    }

    // Unescape Markdown escapes like \* \_ \` so **bold** renders
    // Convert "\\*\\*text\\*\\*" -> "**text**"
    s = s.replace(/\\([*_`~\\])/g, '$1')

    // Some models wrap markdown in extra quotes or return JSON strings,
    // trim surrounding whitespace and stray quotes
    s = s.trim()
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      s = s.slice(1, -1).trim()
    }

    return s
  }

  const sanitizedResponse = useMemo(() => sanitizeResponse(response), [response])

  // Load saved data from node
  useEffect(() => {
    const nodeData = data as CustomNodeData;

    const promptValue = nodeData.prompt;
    if (typeof promptValue === "string") {
      setInputValue(promptValue);
    }

    const modeValue = nodeData.mode;
    if (
      typeof modeValue === "string" &&
      PROMPT_MODE_CONFIGS.some((mode) => mode.id === modeValue)
    ) {
      setSelectedMode(modeValue as PromptMode);
    }

    const responseValue = nodeData.response;
    if (typeof responseValue === "string") {
      setResponse(responseValue);
    }

    const sourcesValue = nodeData.sources;
    if (Array.isArray(sourcesValue)) {
      setSources(sanitizeSources(sourcesValue));
    }

    const executedValue = nodeData.isExecuted;
    if (typeof executedValue === "boolean") {
      setIsExecuted(executedValue);
    }
  }, [data]);

  // Context is now automatically managed by the enhanced context system

  const currentMode = modes.find((m) => m.id === selectedMode) || modes[0];

  const handleExecute = async () => {
    if (!inputValue.trim() || isLoading || isExecuted) return;

    setIsLoading(true);
    setResponse("");
    setSources([]);

    try {
      let contextString = "";

      // Get fresh context directly from React Flow instance
      // This bypasses cached state and gets the latest data from all connected nodes
      const reactFlowInstance = window.reactFlowInstance;
      if (reactFlowInstance) {
        const nodes = reactFlowInstance.getNodes();
        const edges = reactFlowInstance.getEdges();
        contextString = simpleContextManager.getFormattedContext(
          id,
          nodes,
          edges
        );

        if (contextString.trim()) {
          console.log("📚 Using context from connected nodes");
          console.log("📊 Total nodes:", nodes.length);
          console.log("📊 Total edges:", edges.length);
          console.log(
            "📄 Context string preview:",
            contextString.substring(0, 200) + "..."
          );
        } else {
          console.log("ℹ️ No context available from connected nodes");
        }
      } else {
        console.log("⚠️ React Flow instance not available");
      }

      const requestBody = {
        prompt: inputValue,
        mode: selectedMode,
        nodeId: id,
        userId: data.userId,
        canvasId: data.canvasId,
        context: contextString, // Include aggregated context
      };

      const res = await fetch("/api/prompt-execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error("No response stream available");
      }

      let accumulatedResponse = "";
      const accumulatedSources: WebSearchSource[] = [];

      // Read streaming response
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = new TextDecoder().decode(value);
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));

              console.log("📦 Received chunk:", data.type, data);

              if ((data.type === "content" || data.type === "text") && data.content) {
                accumulatedResponse += data.content;
                setResponse(accumulatedResponse);
                console.log(
                  "✍️ Updated response length:",
                  accumulatedResponse.length
                );
              } else if (data.type === "sources" && data.sources) {
                const newSources = sanitizeSources(data.sources);
                accumulatedSources.push(...newSources);
                setSources([...accumulatedSources]);
                console.log(
                  "🔗 Added sources:",
                  newSources.length,
                  "Total:",
                  accumulatedSources.length
                );
              } else if (data.type === "search" && data.search) {
                console.log("🔍 Web search action:", data.search);
              } else if (data.type === "error") {
                throw new Error(data.error || "Unknown error");
              } else if (data.type === "done") {
                console.log("✅ Stream completed");
              }
            } catch (parseError) {
              console.error(
                "Error parsing SSE data:",
                parseError,
                "Line:",
                line
              );
            }
          }
        }
      }

      // Mark as executed
      setIsExecuted(true);

      // Save to node data
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                prompt: inputValue,
                mode: selectedMode,
                response: accumulatedResponse,
                sources: accumulatedSources,
                isExecuted: true,
              },
            }
            : node
        )
      );

      // Prompt and response content is stored in node_data and retrieved directly for RAG
      // No embeddings needed for small content
    } catch (error) {
      console.error("Error executing prompt:", error);
      setResponse(
        `Error: ${error instanceof Error ? error.message : "Failed to get response"
        }`
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !isExecuted) {
      e.preventDefault();
      handleExecute();
    }
  };

  const handleEdit = () => {
    setIsEditing(true);
    setEditedResponse(response);
  };

  const handleSaveEdit = () => {
    setResponse(editedResponse);
    setIsEditing(false);

    // Update node data
    setNodes((nodes) =>
      nodes.map((node) =>
        node.id === id
          ? {
            ...node,
            data: {
              ...node.data,
              response: editedResponse,
            },
          }
          : node
      )
    );

    // Response content is stored in node_data and retrieved directly for RAG
    // No embeddings needed for small content
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setEditedResponse("");
  };

  const handleDownloadPDF = async () => {
    setIsDownloadingPDF(true);
    try {
      // Dynamic import jsPDF
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF();

      // Add title with bold font
      doc.setFontSize(18);
      doc.setFont("helvetica", "bold");
      doc.text(currentMode.label, 20, 20);

      // Add response content with better formatting
      doc.setFontSize(12);
      doc.setFont("helvetica", "normal");

      // Split text to fit page width and handle line breaks
      const splitText = doc.splitTextToSize(response, 170);
      doc.text(splitText, 20, 35);

      // Save PDF
      doc.save(`prompt-response-${Date.now()}.pdf`);
    } catch (error) {
      console.error("Error generating PDF:", error);
      alert("Failed to generate PDF. Please try again.");
    } finally {
      setIsDownloadingPDF(false);
    }
  };

  const handleDownloadDOC = async () => {
    setIsDownloadingDOC(true);
    try {
      // Create better formatted HTML with proper styling for crisp text
      const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${currentMode.label}</title>
  <style>
    body {
      font-family: Arial, Helvetica, sans-serif;
      line-height: 1.6;
      color: #000000;
      padding: 40px;
      -webkit-font-smoothing: subpixel-antialiased;
      -moz-osx-font-smoothing: auto;
      text-rendering: optimizeLegibility;
    }
    h1 {
      font-size: 24px;
      font-weight: bold;
      color: #000000;
      margin-bottom: 20px;
    }
    p {
      font-size: 14px;
      color: #000000;
      font-weight: 500;
      white-space: pre-wrap;
      word-wrap: break-word;
    }
  </style>
</head>
<body>
  <h1>${currentMode.label}</h1>
  <p>${response.replace(/\n/g, "<br>")}</p>
</body>
</html>`;

      // Create a Blob with the response content
      const blob = new Blob([htmlContent], { type: "application/msword" });

      // Create download link
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `prompt-response-${Date.now()}.doc`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Error generating DOC:", error);
      alert("Failed to generate DOC file. Please try again.");
    } finally {
      setIsDownloadingDOC(false);
    }
  };

  const { enterFocusFull, enterFocusHalf } = useAdvancedFocusModeStore()

  const handleFullFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusFull(id, canvasState)
  }

  const handleSplitFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusHalf(id, 'left', canvasState)
  }

  return (
    <div className="relative">
      <NodeResizer
        isVisible={true}
        minWidth={280}
        minHeight={220}
        color="#D1D5DB"
        handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
        lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
        onResize={(_, params) => {
          const { width, height } = params;
          // Update local styles immediately for smoothness
          if (nodeContainerRef.current) {
            nodeContainerRef.current.style.width = `${width}px`;
            if (height) {
              nodeContainerRef.current.style.height = `${height}px`;
            }
          }
        }}
        onResizeEnd={(_, params) => {
          const { width, height } = params;
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    ...(height && { height }),
                  },
                  data: {
                    ...node.data,
                    focusDimensions: { width, ...(height && { height }) },
                  },
                }
                : node
            )
          );
        }}
      />

      {/* Resize Handle Indicator removed for a subtler UI */}

      {/* Header Bar - Outside Node */}
      <div
        className={`drag-handle bg-transparent border-transparent ${data._responsiveMode ? 'rounded-none' : 'rounded-t-xl'} px-3 py-2.5 flex items-center justify-between gap-2 z-[250] cursor-grab active:cursor-grabbing`}
        style={{
          width: `${nodeWidth}px`,
          ...(nodeHeight && { height: `${nodeHeight}px` }),
          zIndex: 1000 + ((data as CustomNodeData)?.zIndex as number || 1), // Base z-index + custom z-index to override React Flow
          ...(data._responsiveMode && {
            borderRadius: '0 !important',
            borderTopLeftRadius: '0 !important',
            borderTopRightRadius: '0 !important',
            borderBottomLeftRadius: '0 !important',
            borderBottomRightRadius: '0 !important'
          }),
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* 3x3 Dot Grid Icon */}
          <svg className="w-4 h-4 text-gray-400 dark:text-gray-500 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
            <circle cx="3" cy="3" r="1.5" />
            <circle cx="8" cy="3" r="1.5" />
            <circle cx="13" cy="3" r="1.5" />
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="13" cy="8" r="1.5" />
            <circle cx="3" cy="13" r="1.5" />
            <circle cx="8" cy="13" r="1.5" />
            <circle cx="13" cy="13" r="1.5" />
          </svg>
          <InlineRenameLabel
            label={nodeLabel}
            nodeId={id}
            setNodes={setNodes}
            className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate"
          />
        </div>

        {/* Buttons Container - Visible only on hover */}
        <div className={`flex items-center gap-2 flex-shrink-0 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
          {/* Split View Button */}
          <button
            onClick={handleSplitFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Split view - Node takes 50% canvas"
            aria-label="Split view focus"
          >
            <Columns className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Bookmark Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              bookmarkNode()
            }}
            disabled={isBookmarking}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Bookmark node"
            aria-label="Bookmark node"
          >
            {isBookmarking ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : isBookmarked ? (
              <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={2} fill="currentColor" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Copy/Duplicate Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              duplicateNode()
            }}
            disabled={isDuplicating}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Duplicate node"
            aria-label="Duplicate node"
          >
            {isDuplicating ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Full Focus Button */}
          <button
            onClick={handleFullFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Full focus - Node takes entire viewport"
            aria-label="Full screen focus"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Delete Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              deleteNode()
            }}
            disabled={isDeleting}
            className={`w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm`}
            title="Delete node"
            aria-label="Delete node"
          >
            {isDeleting ? (
              <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>
        </div>
      </div>

      {/* Main Prompt Card */}
      <div
        ref={nodeContainerRef}
        data-node-id={id}
        data-node-type={semanticType}
        data-node-label={nodeLabel}
        data-canvas-id={canvasId ?? ''}
        data-bookmark-selectable="true"
        className={`
         group relative bg-white dark:bg-gray-800
          ${data._responsiveMode ? 'rounded-none shadow-none' : 'rounded-xl shadow-lg'}
          border-2
          transition-all duration-200
          ${data._responsiveMode ? '' : 'hover:shadow-xl'}
          flex flex-col
          overflow-visible
          ${selected && !data._responsiveMode
            ? 'border-blue-500 shadow-2xl cursor-default'
            : data._responsiveMode
              ? 'border-gray-200 dark:border-gray-700 cursor-default'
              : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 cursor-default'
          }
        `}
        style={{
          width: `${nodeWidth}px`,
          ...(nodeHeight && { height: `${nodeHeight}px` }),
          zIndex: 1000 + ((data as any)?.zIndex || 1), // Base z-index + custom z-index to override React Flow
          ...(data._responsiveMode && {
            borderRadius: '0 !important',
            borderTopLeftRadius: '0 !important',
            borderTopRightRadius: '0 !important',
            borderBottomLeftRadius: '0 !important',
            borderBottomRightRadius: '0 !important'
          }),
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Inner content wrapper */}
        <div className="nodrag nopan flex-1 flex flex-col overflow-hidden rounded-xl">

          {/* INPUT HANDLE - Left side (receives context from other nodes) */}
          <Handle
            type="source"
            position={Position.Left}
            id={`${id}-source-left`}
            style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
            isConnectable={isConnectable}
            className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          />
          <Handle
            type="target"
            position={Position.Left}
            id={`${id}-target-left`}
            style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
            isConnectable={isConnectable}
            className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          />

          {/* Right side handles - source and target */}
          <Handle
            type="source"
            position={Position.Right}
            id={`${id}-source-right`}
            style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
            isConnectable={isConnectable}
            className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          />
          <Handle
            type="target"
            position={Position.Right}
            id={`${id}-target-right`}
            style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
            isConnectable={isConnectable}
            className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          />
          <Handle
            type="target"
            position={Position.Top}
            id={`${id}-target-top`}
            style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
            isConnectable={isConnectable}
            className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          />
          <Handle
            type="source"
            position={Position.Top}
            id={`${id}-source-top`}
            style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
            isConnectable={isConnectable}
            className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          />
          <Handle
            type="source"
            position={Position.Bottom}
            id={`${id}-source-bottom`}
            style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
            isConnectable={isConnectable}
            className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          />
          <Handle
            type="target"
            position={Position.Bottom}
            id={`${id}-target-bottom`}
            style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
            isConnectable={isConnectable}
            className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
          />

          {/* Expansion Menu Overlay - REMOVED - Now using NodeHeaderWithFocusIcons */}

          {/* Focus Mode Expand Button - REMOVED - Now using NodeHeaderWithFocusIcons */}

          {/* Response Area - Visible when executed OR when response exists */}
          {response ? (
            <div className="flex flex-col h-[600px] bg-white dark:bg-gray-800 rounded-xl overflow-hidden">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                    Response
                  </span>
                  <span className="text-xs bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1 rounded-full font-medium">
                    {currentMode.label}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  {/* Edit/Save/Cancel Buttons */}
                  {isEditing ? (
                    <>
                      {/* Save Button */}
                      <button
                        onClick={handleSaveEdit}
                        className="px-4 py-2 bg-black dark:bg-gray-700 text-white rounded-lg hover:bg-gray-800 dark:hover:bg-gray-600 transition-colors font-medium text-sm flex items-center gap-2"
                        title="Save changes"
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
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                        Save
                      </button>

                      {/* Cancel Button */}
                      <button
                        onClick={handleCancelEdit}
                        className="px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors font-medium text-sm flex items-center gap-2"
                        title="Cancel editing"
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
                        Cancel
                      </button>
                    </>
                  ) : (
                    /* Edit Button */
                    <button
                      onClick={handleEdit}
                      className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors group"
                      title="Edit response"
                    >
                      <svg
                        className="w-5 h-5 text-gray-600 dark:text-gray-400 group-hover:text-black dark:group-hover:text-white"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                        />
                      </svg>
                    </button>
                  )}

                  {/* Download Dropdown - Only visible when not editing */}
                  {!isEditing && (
                    <div className="relative group/download">
                      <button
                        className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors group"
                        title="Download response"
                      >
                        <svg
                          className="w-5 h-5 text-gray-600 dark:text-gray-400 group-hover:text-black dark:group-hover:text-white"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                          />
                        </svg>
                      </button>

                      {/* Download Options */}
                      <div
                        className="absolute right-0 top-full mt-1 
                    bg-white dark:bg-gray-800 
                    border border-gray-200 dark:border-gray-700 
                    rounded-lg shadow-lg opacity-0 invisible 
                    group-hover/download:opacity-100 group-hover/download:visible 
                    transition-all duration-200 z-50 min-w-[120px]"
                      >
                        <button
                          onClick={handleDownloadPDF}
                          disabled={isDownloadingPDF || isDownloadingDOC}
                          className="w-full px-4 py-2 text-left text-sm 
                        text-gray-800 dark:text-gray-100 
                        hover:bg-gray-100 dark:hover:bg-gray-700 
                        transition-colors flex items-center gap-2 rounded-t-lg disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isDownloadingPDF ? (
                            <>
                              <div className="w-4 h-4 border-2 border-red-600 border-t-transparent rounded-full animate-spin" />
                              <span className="font-medium">Generating...</span>
                            </>
                          ) : (
                            <>
                              <svg
                                className="w-4 h-4 text-red-600"
                                fill="currentColor"
                                viewBox="0 0 20 20"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z"
                                  clipRule="evenodd"
                                />
                              </svg>
                              <span className="font-medium">PDF</span>
                            </>
                          )}
                        </button>

                        <button
                          onClick={handleDownloadDOC}
                          disabled={isDownloadingPDF || isDownloadingDOC}
                          className="w-full px-4 py-2 text-left text-sm 
                        text-gray-800 dark:text-gray-100 
                        hover:bg-gray-100 dark:hover:bg-gray-700 
                        transition-colors flex items-center gap-2 rounded-b-lg disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isDownloadingDOC ? (
                            <>
                              <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                              <span className="font-medium">Generating...</span>
                            </>
                          ) : (
                            <>
                              <svg
                                className="w-4 h-4 text-blue-600"
                                fill="currentColor"
                                viewBox="0 0 20 20"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z"
                                  clipRule="evenodd"
                                />
                              </svg>
                              <span className="font-medium">DOC</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Completed Badge - Only visible when not editing */}
                  {isExecuted && !isEditing && (
                    <div className="flex items-center gap-1 text-xs text-green-600">
                      <svg
                        className="w-4 h-4"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          fillRule="evenodd"
                          d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                          clipRule="evenodd"
                        />
                      </svg>
                      <span className="font-medium">Completed</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Scrollable Response Content */}
              <div
                ref={responseContainerRef}
                className="flex-1 overflow-y-auto px-6 py-4"
                style={{
                  overscrollBehavior: "contain",
                }}
                onMouseDownCapture={(event) => {
                  event.stopPropagation();
                }}
                onWheelCapture={(e) => {
                  if (!responseContainerRef.current) return;
                  e.stopPropagation();
                  e.preventDefault();
                  if (e.ctrlKey || e.metaKey) return false;
                  const container = responseContainerRef.current;
                  container.scrollTop += e.deltaY;
                  return false;
                }}
              >
                {/* Edit Mode */}
                {isEditing ? (
                  <div className="flex flex-col h-full">
                    <textarea
                      value={editedResponse}
                      onChange={(e) => setEditedResponse(e.target.value)}
                      className="flex-1 w-full p-4 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 resize-none nodrag nowheel nopan"
                      onWheelCapture={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        if (e.ctrlKey || e.metaKey) return false;
                        const target = e.currentTarget as HTMLTextAreaElement;
                        target.scrollTop += e.deltaY;
                        return false;
                      }}
                      style={{
                        WebkitFontSmoothing: "subpixel-antialiased",
                        MozOsxFontSmoothing: "auto",
                        textRendering: "optimizeLegibility",
                        minHeight: "500px",
                        color: "#000000",
                        fontWeight: 500,
                        fontSize: "16px",
                      }}
                    />
                  </div>
                ) : (
                  /* Markdown Rendered Response */
                  <div
                    className="max-w-none text-[15px] select-text prose-custom"
                    style={{
                      WebkitFontSmoothing: "subpixel-antialiased",
                      MozOsxFontSmoothing: "auto",
                      textRendering: "optimizeLegibility",
                      userSelect: "text",
                      WebkitUserSelect: "text",
                      lineHeight: "1.7",
                    }}
                  >
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm, remarkMath]}
                      rehypePlugins={[rehypeKatex]}
                      components={markdownComponents}
                    >
                      {sanitizedResponse}
                    </ReactMarkdown>
                    {isLoading && !isExecuted && (
                      <span className="inline-block w-2 h-4 bg-gray-400 animate-pulse ml-1"></span>
                    )}
                  </div>
                )}

                {/* Sources */}
                {sources.length > 0 && !isEditing && (
                  <div className="mt-6 pt-4 border-t border-gray-200 dark:border-gray-700">
                    <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-3">
                      Sources:
                    </p>
                    <div className="space-y-2">
                      {sources.map((source, idx) => (
                        <a
                          key={idx}
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-start gap-2 text-xs text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 bg-gray-50 dark:bg-gray-700 rounded-lg px-3 py-2 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
                        >
                          <svg
                            className="w-4 h-4 shrink-0 mt-0.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                            />
                          </svg>
                          <span className="flex-1 wrap-break-word">
                            {source.title}
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Input Area - Only visible when NOT executed */
            <div className="p-6 bg-white dark:bg-gray-800">
              {/* Mode Selector */}
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Select function:
                </label>
                <select
                  value={selectedMode}
                  onChange={(e) => setSelectedMode(e.target.value as PromptMode)}
                  disabled={isExecuted}
                  className="w-full px-4 py-2.5 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-gray-50 dark:disabled:bg-gray-800"
                >
                  {modes.map((mode) => (
                    <option key={mode.id} value={mode.id}>
                      {mode.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                  {currentMode.description}
                </p>
              </div>

              {/* Text Input */}
              <div className="relative mb-4">
                <textarea
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder={
                    isExecuted
                      ? "Prompt already executed"
                      : currentMode.placeholder
                  }
                  disabled={!selected || isExecuted}
                  className={`w-full px-4 py-3 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 focus:border-transparent resize-none ${selected && !isExecuted ? "nopan" : "cursor-grab"
                    } disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-gray-50 dark:disabled:bg-gray-800`}
                  rows={4}
                />
              </div>

              {/* Enhanced Context Preview - Show when contexts are available */}
              {canReceiveContext && contexts.length > 0 && !isExecuted && (
                <div className="mb-4">
                  <ContextPreview
                    contexts={contexts}
                    totalLength={totalContextLength}
                    maxLength={10000}
                    onToggleContext={toggleContext}
                    enabledContexts={enabledContexts}
                    isLoading={contextLoading}
                    summary={contextSummary}
                  />
                </div>
              )}

              {/* Execute Button */}
              <div className="flex justify-end">
                <button
                  onClick={handleExecute}
                  disabled={
                    isLoading || !inputValue.trim() || !selected || isExecuted
                  }
                  className="px-6 py-2.5 bg-black dark:bg-gray-700 text-white rounded-lg hover:bg-gray-800 dark:hover:bg-gray-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 font-medium"
                  title={isExecuted ? "Already executed" : "Execute prompt"}
                >
                  {isLoading ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Executing...</span>
                    </>
                  ) : (
                    <>
                      <svg
                        className="w-5 h-5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M5 10l7-7m0 0l7 7m-7-7v18"
                        />
                      </svg>
                      <span>Execute</span>
                    </>
                  )}
                </button>
              </div>

              {/* Loading status during execution */}
              {isLoading && response && (
                <div className="mt-4 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-4 h-4 border-2 border-gray-400 dark:border-gray-500 border-t-transparent rounded-full animate-spin"></div>
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      Generating response...
                    </span>
                  </div>
                  <div className="text-sm text-gray-900 dark:text-gray-100 leading-relaxed whitespace-pre-wrap break-words max-h-[300px] overflow-y-auto">
                    {response}
                    <span className="inline-block w-2 h-4 bg-gray-400 animate-pulse ml-1"></span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Custom Note Node Component Helpers

// Parse note content - handles both HTML and legacy Slate format

const parseNoteContent = (content: unknown): string => {
  // If already HTML string, return it
  if (typeof content === "string") {
    // Check if it's HTML
    if (content.trim().startsWith('<') || content.includes('<p>') || content.includes('<div>')) {
      return content;
    }
    // Plain text - wrap in paragraph
    const trimmed = content.trim();
    return trimmed ? `<p>${trimmed}</p>` : '';
  }

  // Handle legacy Slate format (array of Descendant objects)
  if (Array.isArray(content)) {
    // Convert Slate format to HTML
    return convertSlateToHtml(content);
  }

  // Handle object with value property
  if (typeof content === "object" && content !== null) {
    const maybeValue = (content as { value?: unknown }).value;
    if (maybeValue) {
      return parseNoteContent(maybeValue);
    }
  }

  return '';
};

// Convert legacy Slate format to HTML
const convertSlateToHtml = (slateContent: any[]): string => {
  try {
    const htmlParts: string[] = [];

    for (const node of slateContent) {
      if (!node || typeof node !== 'object') continue;

      const nodeType = node.type || 'paragraph';
      const children = node.children || [];

      let textContent = '';
      for (const child of children) {
        if (typeof child === 'object' && 'text' in child) {
          let text = child.text || '';
          if (child.bold) text = `<strong>${text}</strong>`;
          if (child.italic) text = `<em>${text}</em>`;
          if (child.underline) text = `<u>${text}</u>`;
          if (child.highlight) text = `<mark>${text}</mark>`;
          textContent += text;
        }
      }

      // Map Slate node types to HTML tags
      switch (nodeType) {
        case 'heading-one':
          htmlParts.push(`<h1>${textContent || '<br>'}</h1>`);
          break;
        case 'heading-two':
          htmlParts.push(`<h2>${textContent || '<br>'}</h2>`);
          break;
        case 'heading-three':
          htmlParts.push(`<h3>${textContent || '<br>'}</h3>`);
          break;
        case 'block-quote':
          htmlParts.push(`<blockquote>${textContent || '<br>'}</blockquote>`);
          break;
        case 'bulleted-list':
          htmlParts.push(`<ul>${textContent}</ul>`);
          break;
        case 'numbered-list':
          htmlParts.push(`<ol>${textContent}</ol>`);
          break;
        case 'list-item':
          htmlParts.push(`<li>${textContent || '<br>'}</li>`);
          break;
        default:
          htmlParts.push(`<p>${textContent || '<br>'}</p>`);
      }
    }

    return htmlParts.join('') || '<p><br></p>';
  } catch (error) {
    console.error('Error converting Slate to HTML:', error);
    return '<p><br></p>';
  }
};

// Extract plain text from HTML
const extractPlainText = (html: string): string => {
  if (typeof window === 'undefined') return '';
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.textContent || div.innerText || '';
};

// Extract highlighted/important text from HTML
const extractHighlightSnippets = (html: string): string[] => {
  if (typeof window === 'undefined') return [];
  const snippets = new Set<string>();
  const div = document.createElement('div');
  div.innerHTML = html;

  // Find marked/highlighted text
  const marks = div.querySelectorAll('mark, strong, b, em, i, u');
  marks.forEach((mark) => {
    const text = mark.textContent?.trim();
    if (text && text.length > 0) {
      const normalized = text.length > 280 ? `${text.slice(0, 277)}…` : text;
      snippets.add(normalized);
    }
  });

  return Array.from(snippets);
};

// Custom Note Node Component
export function NoteNode({ data, isConnectable, id, selected }: NodeProps) {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const { setNodes } = useReactFlow()
  const { enterFocusFull, enterFocusHalf } = useAdvancedFocusModeStore()

  const handleFullFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusFull(id, canvasState)
  }

  const handleSplitFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const canvasState = { zoom: 1, panX: 0, panY: 0 }
    enterFocusHalf(id, 'left', canvasState)
  }

  const nodeData = data as CustomNodeData
  const canvasId =
    typeof nodeData.canvasId === 'string' ? nodeData.canvasId : undefined
  const nodeLabel =
    typeof nodeData.label === 'string' ? nodeData.label : 'Note node'
  const semanticType =
    typeof nodeData.nodeType === 'string' ? nodeData.nodeType : 'note'

  // Simple context management - NoteNode can receive context from connected nodes
  const { summary: _contextSummary } = useSimpleNodeContext(
    id,
    'note',
    selected
  )

  // Enable child node creation from selection
  const { createChildChat } = useChildNodeCreator({
    nodeId: id,
    canvasId,
    userId: data.userId as string,
    sourceLabel: nodeLabel
  });

  useEffect(() => {
    const handleCreateChatEvent = (e: CustomEvent) => {
      const { nodeId, text } = e.detail;
      if (nodeId === id && text) {
        createChildChat(text);
      }
    };

    window.addEventListener('createChatFromSelection', handleCreateChatEvent as EventListener);
    return () => {
      window.removeEventListener('createChatFromSelection', handleCreateChatEvent as EventListener);
    };
  }, [id, createChildChat]);

  // Initialize from data prop
  const noteContentData = (data as CustomNodeData).noteContent;
  const [content, setContent] = useState<string>(() => parseNoteContent(noteContentData));

  // Use a ref to track the latest content to avoid re-rendering on every keystroke
  // and to prevent update loops when syncing back from node data
  const contentRef = useRef(content);
  const debounceTimerRef = useRef<NodeJS.Timeout | undefined>(undefined);

  const [isNotionModalOpen, setIsNotionModalOpen] = useState(false)
  const [isSavingFile, setIsSavingFile] = useState(false)
  const [isOpeningFile, setIsOpeningFile] = useState(false)
  const [showSaveMenu, setShowSaveMenu] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const saveMenuRef = useRef<HTMLDivElement>(null)

  const handleNotionImport = (importedContent: string) => {
    const currentContent = contentRef.current;
    const newContent = currentContent && currentContent !== '<p><br></p>'
      ? `${currentContent}<br/><hr/><br/>${importedContent}`
      : importedContent

    setContent(newContent);
    contentRef.current = newContent;

    // Update node data directly
    setNodes((nodes) =>
      nodes.map((node) =>
        node.id === id
          ? {
            ...node,
            data: {
              ...node.data,
              noteContent: newContent,
            },
          }
          : node
      )
    );
  }

  // Handle save to file with format selection
  const handleSaveToFile = async (format: 'html' | 'doc' | 'txt' | 'rtf' | 'pdf' = 'html') => {
    setIsSavingFile(true)
    setShowSaveMenu(false)
    try {
      const currentContent = contentRef.current || content
      if (!currentContent || currentContent === '<p><br></p>') {
        alert('No content to save')
        return
      }

      const timestamp = Date.now()
      const fileName = `${nodeLabel || 'note'}-${timestamp}`

      if (format === 'html') {
        // HTML format
        const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Note</title>
  <style>
    body {
      font-family: Arial, Helvetica, sans-serif;
      line-height: 1.6;
      color: #000000;
      padding: 40px;
      max-width: 800px;
      margin: 0 auto;
      background: #ffffff;
    }
  </style>
</head>
<body>
  ${currentContent}
</body>
</html>`
        const blob = new Blob([htmlContent], { type: 'text/html' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${fileName}.html`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
      } else if (format === 'doc') {
        // MS Word DOC format (HTML-based)
        const docContent = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8">
  <title>Note</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>90</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page {
      size: 8.5in 11in;
      margin: 1in;
    }
    body {
      font-family: "Times New Roman", Times, serif;
      font-size: 12pt;
      line-height: 1.6;
      color: #000000;
    }
  </style>
</head>
<body>
  ${currentContent}
</body>
</html>`
        const blob = new Blob([docContent], { type: 'application/msword' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${fileName}.doc`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
      } else if (format === 'txt') {
        // Plain text format
        const plainText = extractPlainText(currentContent)
        const textContent = plainText
        const blob = new Blob([textContent], { type: 'text/plain' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${fileName}.txt`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
      } else if (format === 'rtf') {
        // RTF format
        const plainText = extractPlainText(currentContent)
        const rtfContent = `{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 Times New Roman;}}
{\\colortbl ;\\red0\\green0\\blue0;}
\\f0\\fs24
${plainText.split('\n').map(line => line.replace(/[\\{}]/g, (char) => {
          if (char === '\\') return '\\\\'
          if (char === '{') return '\\{'
          if (char === '}') return '\\}'
          return char
        })).join('\\par ')}
}`
        const blob = new Blob([rtfContent], { type: 'application/rtf' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${fileName}.rtf`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
      } else if (format === 'pdf') {
        // PDF format using jsPDF
        const { jsPDF } = await import('jspdf')
        const doc = new jsPDF()

        // Extract plain text from HTML content
        const plainText = extractPlainText(currentContent)

        // Add content with proper formatting
        doc.setFontSize(12)
        doc.setFont('helvetica', 'normal')

        // Split text to fit page width and handle line breaks
        const splitText = doc.splitTextToSize(plainText, 170)
        doc.text(splitText, 20, 20)

        // Save PDF
        doc.save(`${fileName}.pdf`)
      }
    } catch (error) {
      console.error('Error saving file:', error)
      alert('Failed to save file. Please try again.')
    } finally {
      setIsSavingFile(false)
    }
  }

  // Handle open file
  const handleOpenFile = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    setIsOpeningFile(true)
    try {
      const fileExtension = file.name.split('.').pop()?.toLowerCase()
      const fileType = file.type
      let extractedContent = ''

      // Handle different file formats
      if (fileType === 'text/html' || fileExtension === 'html' || fileExtension === 'htm') {
        // HTML file
        const text = await file.text()
        const bodyMatch = text.match(/<body[^>]*>([\s\S]*)<\/body>/i)
        if (bodyMatch && bodyMatch[1]) {
          extractedContent = bodyMatch[1].trim()
        } else {
          const headEndMatch = text.match(/<\/head>([\s\S]*)/i)
          if (headEndMatch && headEndMatch[1]) {
            extractedContent = headEndMatch[1].trim()
          } else {
            extractedContent = text
          }
        }
      } else if (fileExtension === 'doc' || fileType === 'application/msword') {
        // DOC file (HTML-based Word document)
        const text = await file.text()
        const bodyMatch = text.match(/<body[^>]*>([\s\S]*)<\/body>/i)
        if (bodyMatch && bodyMatch[1]) {
          extractedContent = bodyMatch[1].trim()
        } else {
          extractedContent = text
        }
      } else if (fileExtension === 'rtf' || fileType === 'application/rtf') {
        // RTF file - convert to HTML
        const text = await file.text()
        // Simple RTF to HTML conversion (basic)
        extractedContent = text
          .replace(/\\par\s*/g, '<br>')
          .replace(/\\b\s*/g, '<strong>')
          .replace(/\\b0\s*/g, '</strong>')
          .replace(/\\i\s*/g, '<em>')
          .replace(/\\i0\s*/g, '</em>')
          .replace(/\\u(\d+)\s*/g, (match, code) => String.fromCharCode(parseInt(code)))
          .replace(/[{}]/g, '')
          .replace(/\\[a-z]+\d*\s*/gi, '')
          .trim()
      } else if (fileExtension === 'txt' || fileType === 'text/plain') {
        // Plain text file - convert to HTML
        const text = await file.text()
        extractedContent = text.split('\n').map(line => {
          const trimmed = line.trim()
          if (!trimmed) return '<p><br></p>'
          return `<p>${trimmed.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`
        }).join('')
      } else if (fileExtension === 'md' || fileType === 'text/markdown') {
        // Markdown file - basic conversion to HTML
        const text = await file.text()
        extractedContent = text
          .replace(/^# (.*$)/gim, '<h1>$1</h1>')
          .replace(/^## (.*$)/gim, '<h2>$1</h2>')
          .replace(/^### (.*$)/gim, '<h3>$1</h3>')
          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
          .replace(/\*(.*?)\*/g, '<em>$1</em>')
          .replace(/\n/g, '<br>')
      } else {
        // Try as text
        const text = await file.text()
        extractedContent = text.split('\n').map(line => {
          const trimmed = line.trim()
          if (!trimmed) return '<p><br></p>'
          return `<p>${trimmed.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`
        }).join('')
      }

      // If content is empty, show error
      if (!extractedContent || extractedContent.trim() === '') {
        alert('The file appears to be empty or could not be read.')
        return
      }

      // Merge with existing content or replace
      const currentContent = contentRef.current
      const newContent = currentContent && currentContent !== '<p><br></p>'
        ? `${currentContent}<br/><hr/><br/>${extractedContent}`
        : extractedContent

      setContent(newContent)
      contentRef.current = newContent

      // Update node data directly
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                noteContent: newContent,
              },
            }
            : node
        )
      )
    } catch (error) {
      console.error('Error opening file:', error)
      alert('Failed to open file. Please make sure it is a valid document file.')
    } finally {
      setIsOpeningFile(false)
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  // Close save menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (saveMenuRef.current && !saveMenuRef.current.contains(event.target as globalThis.Node)) {
        setShowSaveMenu(false)
      }
    }

    if (showSaveMenu) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showSaveMenu])

  // Sync content when database data changes
  useEffect(() => {
    const parsed = parseNoteContent(noteContentData);
    if (parsed && parsed !== contentRef.current) {
      console.log('📥 [NoteNode] Restoring from database:', { id, contentLen: parsed.length });
      setContent(parsed);
      contentRef.current = parsed;
    }
  }, [noteContentData]);


  const noteDimensionsData = (data as CustomNodeData).noteDimensions as
    | { width?: number; height?: number }
    | undefined

  // Check if we're in responsive mode
  const isResponsiveMode = (data as CustomNodeData)._responsiveMode === 'fullscreen' ||
    (data as CustomNodeData)._responsiveMode === 'split-screen';
  const containerWidth = (data as CustomNodeData)._containerWidth as number | undefined;
  const containerHeight = (data as CustomNodeData)._containerHeight as number | undefined;

  const [dimensions, setDimensions] = useState<{ width: number; height: number }>(() => {
    if (isResponsiveMode && containerWidth && containerHeight) {
      return {
        width: Math.max(containerWidth - (data._responsiveMode === 'split-screen' ? 8 : 16), 400), // Split-screen: smaller padding, Fullscreen: minimal padding
        height: Math.max(containerHeight - (data._responsiveMode === 'split-screen' ? 8 : 16), 300),
      };
    }
    return {
      width: typeof noteDimensionsData?.width === 'number' ? noteDimensionsData.width : 600,
      height: typeof noteDimensionsData?.height === 'number' ? noteDimensionsData.height : 700,
    };
  })

  const nodeContainerRef = useRef<HTMLDivElement>(null);
  const {
    duplicateNode,
    deleteNode,
    bookmarkNode,
    isBookmarking,
    isDuplicating,
    isDeleting,
  } = useNodeActionsWithSplitModeSupport(id, data)
  const isBookmarked = useIsNodeBookmarked(id)

  useEffect(() => {
    let next = {
      width: typeof noteDimensionsData?.width === 'number' ? noteDimensionsData.width : 600,
      height: typeof noteDimensionsData?.height === 'number' ? noteDimensionsData.height : 700,
    };

    // Override with responsive dimensions if in responsive mode
    if (isResponsiveMode && containerWidth && containerHeight) {
      next = {
        width: Math.max(containerWidth - (data._responsiveMode === 'split-screen' ? 8 : 16), 400), // Split-screen: smaller padding, Fullscreen: minimal padding
        height: Math.max(containerHeight - (data._responsiveMode === 'split-screen' ? 8 : 16), 300),
      };
    }

    setDimensions((prev) =>
      prev.width === next.width && prev.height === next.height ? prev : next
    )
  }, [noteDimensionsData?.width, noteDimensionsData?.height, data._responsiveMode, containerWidth, containerHeight])

  // TipTap handles its own popup positioning via tippy.js


  // Handle content changes from Editor (Debounced)
  const handleEditorChange = useCallback((newContent: string) => {
    // Update ref immediately so we have the latest content
    contentRef.current = newContent;

    // Clear existing timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Set new debounce timer
    debounceTimerRef.current = setTimeout(() => {
      handleContentChange(newContent);
    }, 1000); // 1 second debounce
  }, []);


  // Final save handler (for blur and debounce execution)
  const handleContentChange = useCallback(
    (newContent: string) => {
      // Clear timer if this was triggered manually (e.g. blur)
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      contentRef.current = newContent;

      // Extract metadata from HTML content
      const plainText = extractPlainText(newContent);
      const highlights = extractHighlightSnippets(newContent);

      // GLOBAL MEMORY: Extract facts from Notes
      // Trigger only if substantial content (>10 chars) to avoid noise
      if (plainText.length > 10) {
        // Debounce logic is handled by the callback usage, but API call is fire-and-forget
        const noteCanvasId = (data.canvasId as string) || "unknown";
        fetch('/api/memory/document', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            canvasId: noteCanvasId,
            documentId: id,
            fileName: `Note: ${data.label || 'Untitled Note'}`,
            content: plainText,
          })
        }).catch(err => console.error('❌ Note Memory trigger failed:', err));

        // Note content is stored in node_data and retrieved directly for RAG
        // No embeddings needed for small content
      }

      console.log('📝 [NoteNode] Persisting content:', { id, contentLen: newContent.length });

      // Update node data directly - this will trigger CanvasEditor save
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                noteContent: newContent,
                notePlainText: plainText,
                noteHighlights: highlights,
                updatedAt: Date.now(),
              },
            }
            : node
        )
      );
    },
    [id, setNodes]
  );

  const selectNode = useCallback(() => {
    setNodes((nodes) =>
      nodes.map((node) =>
        node.id === id
          ? { ...node, selected: true }
          : { ...node, selected: false }
      )
    );
  }, [id, setNodes]);

  const handleEditorMouseDown = useCallback((event: ReactMouseEvent) => {
    event.stopPropagation();
    if (!selected) {
      selectNode();
    }
  }, [selected, selectNode]);

  const _handleDelete = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    event.preventDefault()
    setNodes((nodes) => nodes.filter((node) => node.id !== id))
  }, [id, setNodes]);

  const _isResizeEnabled = Boolean(selected);

  return (
    <div className="relative h-full">
      <NodeResizer
        isVisible={true}
        minWidth={280}
        minHeight={220}
        color="#D1D5DB"
        handleStyle={{ width: 8, height: 8, borderRadius: 4, background: 'transparent', border: '1.5px solid #9CA3AF' }}
        lineStyle={{ borderColor: '#D1D5DB', borderWidth: 1 }}
        onResize={(_, params) => {
          const { width, height } = params;
          if (nodeContainerRef.current) {
            nodeContainerRef.current.style.width = `${width}px`;
            nodeContainerRef.current.style.height = `${height}px`;
          }
          setDimensions({ width, height });
        }}
        onResizeEnd={(_, params) => {
          const { width, height } = params;
          setNodes((nodes) =>
            nodes.map((node) =>
              node.id === id
                ? {
                  ...node,
                  style: {
                    ...node.style,
                    width,
                    height,
                  },
                  data: {
                    ...node.data,
                    noteDimensions: { width, height },
                  },
                }
                : node
            )
          );
        }}
      />

      {/* Resize Handle Indicator removed for a subtler UI */}

      {/* Header Bar - Outside Node */}
      <div
        className={`drag-handle bg-transparent border-transparent ${data._responsiveMode ? 'rounded-none' : 'rounded-t-xl'} px-3 py-2.5 flex items-center justify-between gap-2 z-[250] cursor-grab active:cursor-grabbing`}
        style={{
          width: dimensions.width,
          zIndex: 1000 + ((data as CustomNodeData)?.zIndex as number || 1), // Base z-index + custom z-index to override React Flow
          ...(data._responsiveMode && { borderRadius: 0 }),
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* 3x3 Dot Grid Icon */}
          <svg className="w-4 h-4 text-gray-400 dark:text-gray-500 flex-shrink-0" viewBox="0 0 16 16" fill="currentColor">
            <circle cx="3" cy="3" r="1.5" />
            <circle cx="8" cy="3" r="1.5" />
            <circle cx="13" cy="3" r="1.5" />
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="13" cy="8" r="1.5" />
            <circle cx="3" cy="13" r="1.5" />
            <circle cx="8" cy="13" r="1.5" />
            <circle cx="13" cy="13" r="1.5" />
          </svg>
          <InlineRenameLabel
            label={nodeLabel}
            nodeId={id}
            setNodes={setNodes}
            className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate"
          />
        </div>

        {/* Buttons Container - Visible only on hover */}
        <div className={`flex items-center gap-2 flex-shrink-0 transition-opacity duration-200 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
          {/* Hidden file input for opening files */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".html,.htm,.doc,.docx,.txt,.rtf,.md"
            className="hidden"
          />

          {/* Save to File Button with Dropdown */}
          <div className="relative" ref={saveMenuRef}>
            <button
              onClick={(e) => {
                e.stopPropagation()
                setShowSaveMenu(!showSaveMenu)
              }}
              disabled={isSavingFile || isOpeningFile}
              className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              title="Save to file"
              aria-label="Save to file"
            >
              {isSavingFile ? (
                <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" strokeWidth={2} />
              )}
            </button>

            {/* Save Format Dropdown Menu */}
            {showSaveMenu && (
              <div className="absolute right-0 top-full mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-1 min-w-[140px] z-50">
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    handleSaveToFile('html')
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center gap-2"
                >
                  <FileText className="w-4 h-4 text-blue-600" />
                  <span>HTML</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    handleSaveToFile('doc')
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center gap-2"
                >
                  <FileText className="w-4 h-4 text-blue-700" />
                  <span>Word (.doc)</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    handleSaveToFile('rtf')
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center gap-2"
                >
                  <FileText className="w-4 h-4 text-purple-600" />
                  <span>RTF</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    handleSaveToFile('txt')
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center gap-2"
                >
                  <FileText className="w-4 h-4 text-gray-600" />
                  <span>Plain Text</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    handleSaveToFile('pdf')
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center gap-2 rounded-b-lg"
                >
                  <FileText className="w-4 h-4 text-red-600" />
                  <span>PDF</span>
                </button>
              </div>
            )}
          </div>

          {/* Open File Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleOpenFile()
            }}
            disabled={isSavingFile || isOpeningFile}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Open file (HTML, DOC, RTF, TXT, MD)"
            aria-label="Open file"
          >
            {isOpeningFile ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Import Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              setIsNotionModalOpen(true)
            }}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Import from Notion"
            aria-label="Import from Notion"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Split View Button */}
          <button
            onClick={handleSplitFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Split view - Node takes 50% canvas"
            aria-label="Split view focus"
          >
            <Columns className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Bookmark Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              bookmarkNode()
            }}
            disabled={isBookmarking}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Bookmark node"
            aria-label="Bookmark node"
          >
            {isBookmarking ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : isBookmarked ? (
              <BookmarkCheck className="w-3.5 h-3.5" strokeWidth={2} fill="currentColor" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Copy/Duplicate Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              duplicateNode()
            }}
            disabled={isDuplicating}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            title="Duplicate node"
            aria-label="Duplicate node"
          >
            {isDuplicating ? (
              <div className="w-3 h-3 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Full Focus Button */}
          <button
            onClick={handleFullFocus}
            className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
            title="Full focus - Node takes entire viewport"
            aria-label="Full screen focus"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={2} />
          </button>

          {/* Delete Button */}
          <button
            onClick={(e) => {
              e.stopPropagation()
              deleteNode()
            }}
            disabled={isDeleting}
            className={`w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm`}
            title="Delete node"
            aria-label="Delete node"
          >
            {isDeleting ? (
              <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
            )}
          </button>
        </div>
      </div>

      <div
        ref={nodeContainerRef}
        data-node-id={id}
        data-node-type={semanticType}
        data-node-label={nodeLabel}
        data-canvas-id={canvasId ?? ''}
        className={`
          group relative bg-white dark:bg-gray-800
          ${data._responsiveMode ? 'rounded-none shadow-none' : 'rounded-xl shadow-lg'}
          border-2
          transition-all duration-200
          ${data._responsiveMode ? '' : 'hover:shadow-xl'}
          flex flex-col
          overflow-visible
          ${selected && !data._responsiveMode
            ? 'border-blue-500 shadow-2xl cursor-default'
            : data._responsiveMode
              ? 'border-gray-200 dark:border-gray-700 cursor-default'
              : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 cursor-default'
          }
        `}
        style={{
          width: dimensions.width,
          height: dimensions.height,
          minWidth: 280,
          minHeight: 220,
          zIndex: 1000 + ((data as any)?.zIndex || 1), // Base z-index + custom z-index to override React Flow
          ...(data._responsiveMode && { borderRadius: 0 }),
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Connection handles - All sides */}
        <Handle
          type="source"
          position={Position.Left}
          id={`${id}-source-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Left}
          id={`${id}-target-left`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Right}
          id={`${id}-source-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Right}
          id={`${id}-target-right`}
          style={{ top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        <Handle
          type="target"
          position={Position.Top}
          id="connection-top"
          style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="source"
          position={Position.Top}
          id={`${id}-source-top`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />

        <Handle
          type="source"
          position={Position.Bottom}
          id="connection-bottom"
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />
        <Handle
          type="target"
          position={Position.Bottom}
          id={`${id}-target-bottom`}
          style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1 }}
          isConnectable={isConnectable}
          className={`${data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}`}
        />




        <NotionImportModal
          isOpen={isNotionModalOpen}
          onClose={() => setIsNotionModalOpen(false)}
          onImport={handleNotionImport}
        />

        <div
          className={`flex-1 nopan nodrag nowheel ${data._responsiveMode ? '' : 'rounded-b-xl'} overflow-hidden min-h-[300px]`}
          onMouseDown={handleEditorMouseDown}
          onWheelCapture={(e) => {
            // Allow scrolling within the editor, prevent canvas zoom
            e.stopPropagation()
          }}
        >
          <NotionEditor
            value={content}
            onChange={handleEditorChange}
            placeholder="Write your note here... Type '/' for blocks"
          />
        </div>


        {/* Fullscreen overlay */}
        {isFullscreen && typeof window !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 bg-white dark:bg-gray-900 flex flex-col"
              style={{
                width: "100vw",
                height: "100vh",
                zIndex: 999999,
                margin: 0,
                padding: 0,
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header with back button */}
              <div className="flex items-center gap-4 px-6 py-4 bg-yellow-50 dark:bg-yellow-900/20 border-b-2 border-yellow-200 dark:border-yellow-700">
                <button
                  type="button"
                  className="flex items-center gap-2 bg-yellow-100 dark:bg-yellow-800 hover:bg-yellow-200 dark:hover:bg-yellow-700
                  border-2 border-yellow-300 dark:border-yellow-600 rounded-lg px-4 py-2 shadow-md 
                  transition-all duration-200 hover:shadow-lg"
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsFullscreen(false)
                  }}
                >
                  <HiArrowLeft className="w-5 h-5 text-yellow-800 dark:text-yellow-200" />
                  <span className="text-sm font-medium text-yellow-800 dark:text-yellow-200">Back</span>
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">📝</span>
                  <span className="font-semibold text-gray-800 dark:text-gray-200 text-lg">
                    {data.label}
                  </span>
                </div>
              </div>

              {/* Fullscreen editor */}
              <div className="flex-1 overflow-hidden p-8">
                <div className="h-full bg-white dark:bg-gray-800 border-2 border-yellow-200 dark:border-yellow-700 rounded-lg overflow-hidden shadow-lg p-4">
                  <NotionEditor
                    value={content}
                    onChange={handleEditorChange}
                    placeholder="Write your note here..."
                  />
                </div>
              </div>

            </div>,
            document.body
          )}
      </div>
    </div>
  )
}

// Node types configuration
export function ImportPlaceholderNode({ data }: NodeProps<{ width?: number; height?: number; title?: string }>) {
  const width = data?.width ?? 360;
  const height = data?.height ?? 240;
  const title = data?.title;

  return (
    <div
      className="rounded-2xl border-2 border-dashed border-purple-300 dark:border-purple-600 bg-purple-50/80 dark:bg-purple-900/20 shadow-inner flex flex-col items-center justify-center gap-3 text-center animate-pulse"
      style={{ width, height }}
    >
      <div className="w-12 h-12 rounded-full bg-white/80 dark:bg-purple-950/60 flex items-center justify-center">
        <svg className="w-6 h-6 text-purple-500 dark:text-purple-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10a2 2 0 002 2h12a2 2 0 002-2V7M8 11l4 4m0 0l4-4m-4 4V5" />
        </svg>
      </div>
      <div className="flex flex-col items-center gap-1">
        {title ? (
          <p className="text-sm font-medium text-purple-700 dark:text-purple-100">Importing “{title}”</p>
        ) : (
          <p className="text-sm font-medium text-purple-700 dark:text-purple-100">Importing canvas…</p>
        )}
        <p className="text-xs text-purple-500/80 dark:text-purple-200/80">Syncing live content</p>
      </div>
      <div className="w-3/4 max-w-xs space-y-2">
        <div className="h-3 rounded-full bg-purple-200/70 dark:bg-purple-800/60" />
        <div className="h-3 rounded-full w-5/6 bg-purple-200/60 dark:bg-purple-800/50" />
        <div className="h-3 rounded-full w-2/3 bg-purple-200/50 dark:bg-purple-800/40" />
      </div>
    </div>
  );
}

// Simple Text Node Component - Adobe Illustrator style text tool
function TextNode({ data, isConnectable, id, selected }: NodeProps) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { setNodes, setEdges } = useReactFlow();
  const [isEditing, setIsEditing] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const {
    deleteNode,
    isDeleting,
  } = useNodeActions({ nodeId: id });

  // Dimensions state for resizing
  const textDimensionsData = (data as CustomNodeData).textDimensions as
    | { width?: number; height?: number }
    | undefined;

  const [dimensions, setDimensions] = useState<{ width: number; height: number }>(() => ({
    width: typeof textDimensionsData?.width === 'number' ? textDimensionsData.width : 200,
    height: typeof textDimensionsData?.height === 'number' ? textDimensionsData.height : 100,
  }));

  const latestSizeRef = useRef(dimensions);

  useEffect(() => {
    const next = {
      width: typeof textDimensionsData?.width === 'number' ? textDimensionsData.width : 200,
      height: typeof textDimensionsData?.height === 'number' ? textDimensionsData.height : 100,
    };
    setDimensions((prev) =>
      prev.width === next.width && prev.height === next.height ? prev : next
    );
  }, [textDimensionsData?.width, textDimensionsData?.height]);

  useEffect(() => {
    latestSizeRef.current = dimensions;
  }, [dimensions]);

  // Persist dimensions to node data
  const persistDimensions = useCallback(
    (width: number, height: number) => {
      setNodes((nodes) =>
        nodes.map((node) =>
          node.id === id
            ? {
              ...node,
              data: {
                ...node.data,
                textDimensions: { width, height },
              },
            }
            : node
        )
      );
    },
    [id, setNodes]
  );

  // Handle resize from corners
  const handleResizeStart = useCallback(
    (event: ReactMouseEvent, corner: "nw" | "ne" | "sw" | "se") => {
      event.preventDefault();
      event.stopPropagation();

      const startX = event.clientX;
      const startY = event.clientY;
      const startWidth = dimensions.width;
      const startHeight = dimensions.height;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        moveEvent.preventDefault();

        const deltaX = moveEvent.clientX - startX;
        const deltaY = moveEvent.clientY - startY;

        let newWidth = startWidth;
        let newHeight = startHeight;

        // Calculate new dimensions based on corner
        switch (corner) {
          case "se": // bottom-right
            newWidth = startWidth + deltaX;
            newHeight = startHeight + deltaY;
            break;
          case "sw": // bottom-left
            newWidth = startWidth - deltaX;
            newHeight = startHeight + deltaY;
            break;
          case "ne": // top-right
            newWidth = startWidth + deltaX;
            newHeight = startHeight - deltaY;
            break;
          case "nw": // top-left
            newWidth = startWidth - deltaX;
            newHeight = startHeight - deltaY;
            break;
        }

        // Apply constraints
        newWidth = Math.max(100, newWidth);
        newHeight = Math.max(50, newHeight);

        setDimensions({ width: newWidth, height: newHeight });
        latestSizeRef.current = { width: newWidth, height: newHeight };
      };

      const handleMouseUp = () => {
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("mouseup", handleMouseUp);
        persistDimensions(
          latestSizeRef.current.width,
          latestSizeRef.current.height
        );
      };

      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    },
    [dimensions.height, dimensions.width, persistDimensions]
  );

  const isResizeEnabled = Boolean(selected);

  // Determine if text is placeholder (empty or default text)
  const isPlaceholder = !data.text || data.text === 'Click to edit';
  const displayText = isPlaceholder ? 'Double-click to edit' : data.text;

  // Get current theme for automatic text color
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);

  // Get current theme using multiple methods
  const getCurrentTheme = () => {
    let currentTheme = resolvedTheme;

    // Fallback 1: Check DOM dark class
    if (!currentTheme && typeof window !== 'undefined') {
      currentTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }

    // Fallback 2: Check system preference
    if (!currentTheme && typeof window !== 'undefined') {
      currentTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    // Final fallback to light mode
    if (!currentTheme) {
      currentTheme = 'light';
    }

    return currentTheme;
  };

  // Auto-detect text color based on theme
  const getAutoTextColor = () => {
    const currentTheme = getCurrentTheme();
    const themeColor = currentTheme === 'dark' ? '#ffffff' : '#000000';

    // Use manual color if set, otherwise use theme color
    // For placeholder text, use dimmed color
    if (data.color) {
      return data.color;
    }

    if (isPlaceholder) {
      return currentTheme === 'dark' ? '#9ca3af' : '#6b7280'; // Gray for placeholder
    }

    return themeColor;
  };

  // Get border color (always dimmed for better visibility)
  const getBorderColor = () => {
    const currentTheme = getCurrentTheme();
    return currentTheme === 'dark' ? '#9ca3af' : '#6b7280'; // Gray for border
  };

  const handleDoubleClick = () => {
    setIsEditing(true);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newText = e.target.value;

    // Update node data by dispatching a custom event
    // This will be handled by the CanvasEditor to update the actual node data
    window.dispatchEvent(new CustomEvent('update-node-data', {
      detail: {
        nodeId: id,
        data: { text: newText }
      }
    }));

    // Text content is stored in node_data and retrieved directly for RAG
    // No embeddings needed for small content
  };

  const handleTextBlur = () => {
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      setIsEditing(false);
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      setIsEditing(false);
    }
  };

  return (
    <div
      className={`relative ${isResizeEnabled ? 'nodrag cursor-default' : 'cursor-grab'}`}
      onDoubleClick={handleDoubleClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        width: `${dimensions.width}px`,
        height: `${dimensions.height}px`,
        background: 'transparent',
        border: isHovered || selected ? `1px dashed ${getBorderColor()}` : '1px solid transparent',
        borderRadius: '4px',
        padding: '8px',
      }}
    >
      <div className="w-full h-full overflow-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none']">
        {isEditing ? (
          <textarea
            defaultValue={isPlaceholder ? '' : (data.text || '')}
            onChange={handleTextChange}
            onBlur={handleTextBlur}
            onKeyDown={handleKeyDown}
            className="bg-transparent outline-none resize-none w-full h-full font-mono nodrag nopan"
            style={{
              fontFamily: data.fontFamily || 'Arial, sans-serif',
              fontSize: data.fontSize || '16px',
              color: getAutoTextColor(),
              fontWeight: data.fontWeight || 'normal',
              fontStyle: data.fontStyle || 'normal',
              textDecoration: data.textDecoration || 'none',
            }}
            autoFocus
            placeholder="Type your text..."
          />
        ) : (
          <div
            className="whitespace-pre-wrap w-full h-full"
            style={{
              fontFamily: data.fontFamily || 'Arial, sans-serif',
              fontSize: data.fontSize || '16px',
              color: getAutoTextColor(),
              fontWeight: data.fontWeight || 'normal',
              fontStyle: data.fontStyle || 'normal',
              textDecoration: data.textDecoration || 'none',
            }}
          >
            {displayText}
          </div>
        )}
      </div>

      {/* Delete Button - Visible on hover */}
      {isHovered && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            deleteNode()
          }}
          disabled={isDeleting}
          className="absolute top-2 right-2 w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm z-50"
          title="Delete node"
          aria-label="Delete node"
        >
          {isDeleting ? (
            <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
          )}
        </button>
      )}

      {/* Resize handles - all four corners */}
      {isResizeEnabled && (
        <>
          <div
            className="absolute top-0 left-0 w-3 h-3 bg-blue-400 border border-blue-600 cursor-nw-resize z-50"
            onMouseDown={(e) => handleResizeStart(e, 'nw')}
          />
          <div
            className="absolute top-0 right-0 w-3 h-3 bg-blue-400 border border-blue-600 cursor-ne-resize z-50"
            onMouseDown={(e) => handleResizeStart(e, 'ne')}
          />
          <div
            className="absolute bottom-0 left-0 w-3 h-3 bg-blue-400 border border-blue-600 cursor-sw-resize z-50"
            onMouseDown={(e) => handleResizeStart(e, 'sw')}
          />
          <div
            className="absolute bottom-0 right-0 w-3 h-3 bg-blue-400 border border-blue-600 cursor-se-resize z-50"
            onMouseDown={(e) => handleResizeStart(e, 'se')}
          />
        </>
      )}

      {/* Top handles - source and target with green connection points */}
      <Handle
        type="source"
        position={Position.Top}
        id="connection-top"
        isConnectable={isConnectable}
        className={data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}
        style={{
          opacity: isHovered || selected ? 1 : 0,
          width: '15px',
          height: '15px',
          minWidth: '15px',
          minHeight: '15px',
        }}
      />

      <Handle
        type="target"
        position={Position.Top}
        id="connection-top"
        isConnectable={isConnectable}
        className="!opacity-0 !pointer-events-none"
        style={{ left: 'calc(50%)', transform: 'translateX(-50%)', zIndex: 2, width: '17px', height: '17px', minWidth: '17px', minHeight: '17px', backgroundColor: '#ef4444', borderColor: '#dc2626' }}
      />
      <Handle
        type="source"
        position={Position.Top}
        id={`${id}-source-top`}
        isConnectable={isConnectable}
        className="!opacity-0 !pointer-events-none"
        style={{ left: '50%', transform: 'translateX(-50%)', zIndex: 1, width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
      />

      {/* Bottom handles - source and target with green connection points */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="connection-bottom"
        isConnectable={isConnectable}
        className={data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}
        style={{
          opacity: isHovered || selected ? 1 : 0,
        }}
      />

      <Handle
        type="target"
        position={Position.Bottom}
        id="connection-bottom"
        isConnectable={isConnectable}
        className="!opacity-0 !pointer-events-none"
      />

      {/* Left side handles - source and target with green connection points */}
      <Handle
        type="source"
        position={Position.Left}
        id="connection-left"
        isConnectable={isConnectable}
        className={data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}
        style={{
          opacity: isHovered || selected ? 1 : 0,
        }}
      />

      <Handle
        type="target"
        position={Position.Left}
        id="connection-left"
        isConnectable={isConnectable}
        className="!opacity-0 !pointer-events-none"
      />

      {/* Right side handles - source and target with green connection points */}
      <Handle
        type="source"
        position={Position.Right}
        id="connection-right"
        isConnectable={isConnectable}
        className={data._responsiveMode ? '!opacity-0 !pointer-events-none' : ''}
        style={{
          opacity: isHovered || selected ? 1 : 0,
        }}
      />

      <Handle
        type="target"
        position={Position.Right}
        id="connection-right"
        isConnectable={isConnectable}
        className="!opacity-0 !pointer-events-none"
      />
    </div>
  );
}

export const nodeTypes = {
  input: InputNode,
  default: DefaultNode,
  output: OutputNode,
  chat: ChatNode,
  file: FileNode,
  prompt: PromptNode,
  screenshot: ScreenshotNode,
  upload: ScreenshotNode,
  note: NoteNode,
  text: TextNode,
  importPlaceholder: ImportPlaceholderNode,
  canvas: CanvasNode,
};
