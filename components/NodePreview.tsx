'use client'

import type { BookmarkMetadata } from '@/lib/types/bookmarks'
import { isNodeBookmarkMetadata } from '@/lib/types/bookmarks'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/cjs/styles/prism'
import 'katex/dist/katex.min.css'
import { sanitizeHTML, isHTML } from '@/lib/utils/html-sanitizer'
import { ASSISTANT_MARKDOWN_CLASS, ASSISTANT_HTML_CLASS } from '@/lib/utils/chat-markdown'

interface NodePreviewProps {
  metadata: BookmarkMetadata | null
  scale?: number // Scale factor for preview (default 0.25 = 25% size)
  baseWidth?: number
  baseHeight?: number
}

const safeString = (value: unknown): string =>
  typeof value === 'string' ? value : ''

export default function NodePreview({ metadata, scale = 0.25, baseWidth = 600, baseHeight = 500 }: NodePreviewProps) {
  if (!metadata || !isNodeBookmarkMetadata(metadata)) {
    return (
      <div className="w-full h-32 bg-gray-100 dark:bg-gray-800 rounded-lg flex items-center justify-center text-xs text-gray-400 dark:text-gray-500">
        No preview available
      </div>
    )
  }

  const snapshot = metadata.nodeSnapshot
  const nodeData = snapshot.data || {}
  const nodeType = snapshot.nodeType?.toLowerCase() || 'default'
  const nodeLabel = safeString(metadata.nodeLabel) || safeString(nodeData.label) || 'Node'

  // Render different node types
  const renderPreview = () => {
    switch (nodeType) {
      case 'chat': {
        const messages = Array.isArray(nodeData.messages)
          ? (nodeData.messages as Array<{ role?: string; content?: unknown }>)
          : []

        return (
          <div className="w-full h-full bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 flex flex-col overflow-visible">
            {/* Top Header Bar with All Buttons - Side by Side */}
            <div className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-3 py-2.5 rounded-t-xl flex items-center justify-between gap-2 z-[250]">
              {/* Title */}
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide">
                {nodeLabel}
              </span>

              {/* Buttons Container - Preview mode (non-interactive) */}
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 shadow-sm" />
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 shadow-sm" />
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 shadow-sm" />
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 shadow-sm" />
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 shadow-sm" />
              </div>
            </div>

            {/* Inner content wrapper */}
            <div className="flex-1 flex flex-col overflow-hidden rounded-xl">
              {/* Chat Messages Area */}
              <div className="flex-1 overflow-x-hidden overflow-y-auto p-6 space-y-4 min-h-0">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4 pointer-events-none">
                      <svg className="w-8 h-8 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                      </svg>
                    </div>
                    <p className="text-gray-400 dark:text-gray-500 text-sm">Start a conversation</p>
                  </div>
                ) : (
                  messages.slice(-3).map((message, index) => (
                    <div
                      key={index}
                      className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`
                          max-w-[80%] rounded-2xl px-4 py-3 break-words
                          ${message.role === "user"
                            ? "bg-black dark:bg-gray-700 text-white"
                            : "bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                          }
                        `}
                      >
                        {message.role === "assistant" ? (
                          <>
                            {(() => {
                              const content = safeString(message.content || "")
                              const isHTMLContent = isHTML(content)

                              if (isHTMLContent) {
                                const sanitized = sanitizeHTML(content)
                                return (
                                  <div
                                    className={ASSISTANT_HTML_CLASS}
                                    dangerouslySetInnerHTML={{ __html: sanitized }}
                                  />
                                )
                              } else {
                                return (
                                  <div className={ASSISTANT_MARKDOWN_CLASS}>
                                    <ReactMarkdown
                                      remarkPlugins={[remarkGfm, remarkMath]}
                                      rehypePlugins={[rehypeKatex]}
                                      components={{
                                        code({ inline, className, children, ...props }: any) {
                                          const match = /language-(\w+)/.exec(className || '')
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
                                          )
                                        }
                                      }}
                                    >
                                      {content.substring(0, 300) + (content.length > 300 ? '...' : '')}
                                    </ReactMarkdown>
                                  </div>
                                )
                              }
                            })()}
                          </>
                        ) : (
                          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words overflow-wrap-anywhere">
                            {safeString(message.content).substring(0, 200)}
                            {safeString(message.content).length > 200 ? '...' : ''}
                          </p>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Input Area */}
              <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-900">
                <div className="flex items-center gap-3 mb-3">
                  <button className="flex items-center gap-2 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-600 dark:text-gray-300">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                    </svg>
                    Web
                  </button>
                  <button className="flex items-center gap-2 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-600 dark:text-gray-300">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Docs
                  </button>
                </div>
                <div className="relative">
                  <textarea
                    value=""
                    placeholder="Type your message..."
                    disabled
                    className="w-full pl-4 pr-12 py-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 resize-none"
                    rows={3}
                  />
                  <button
                    disabled
                    className="absolute bottom-3 right-3 p-2 bg-black dark:bg-gray-700 text-white rounded-lg opacity-50"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      }

      case 'prompt': {
        const response = safeString(nodeData.response)
        const prompt = safeString(nodeData.prompt || nodeData.promptText)

        return (
          <div className="w-full h-full bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 flex flex-col overflow-visible">
            {/* Top Header Bar */}
            <div className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-3 py-2.5 rounded-t-xl flex items-center justify-between gap-2 z-[250]">
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide">
                {nodeLabel}
              </span>
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 shadow-sm" />
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 shadow-sm" />
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 shadow-sm" />
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 shadow-sm" />
                <div className="w-7 h-7 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-red-500 shadow-sm" />
              </div>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-hidden p-6">
              {response ? (
                <div className="prose prose-sm max-w-none">
                  <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
                    {response.substring(0, 500) + (response.length > 500 ? '...' : '')}
                  </ReactMarkdown>
                </div>
              ) : prompt ? (
                <div className="text-sm text-gray-700 dark:text-gray-300 italic">
                  {prompt.substring(0, 300)}
                  {prompt.length > 300 ? '...' : ''}
                </div>
              ) : (
                <div className="text-sm text-gray-400 dark:text-gray-500">
                  Empty prompt
                </div>
              )}
            </div>
          </div>
        )
      }

      case 'note': {
        const noteContent = safeString(nodeData.notePlainText || nodeData.noteContent || nodeData.content)

        return (
          <div className="w-full h-full bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 flex flex-col overflow-visible">
            {/* Header Bar */}
            <div className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-3 py-2.5 rounded-t-xl flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide">
                {nodeLabel}
              </span>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-hidden p-4">
              <div className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap line-clamp-10">
                {noteContent.substring(0, 500)}
                {noteContent.length > 500 ? '...' : ''}
              </div>
            </div>
          </div>
        )
      }

      case 'file':
      case 'pdf': {
        const fileName = safeString(nodeData.fileName || 'File')
        const fileUrl = safeString(nodeData.fileUrl)

        return (
          <div className="w-full h-full bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 flex flex-col overflow-visible">
            {/* Header Bar */}
            <div className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-3 py-2.5 rounded-t-xl flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate">
                {nodeLabel}
              </span>
            </div>
            {/* Content */}
            <div className="flex-1 overflow-hidden p-4 flex items-center justify-center bg-gray-50 dark:bg-gray-900">
              {fileUrl && nodeType === 'pdf' ? (
                <div className="text-sm text-gray-500 dark:text-gray-400 text-center">
                  📄 PDF Document
                  <div className="mt-2 text-xs">{fileName}</div>
                </div>
              ) : (
                <div className="text-sm text-gray-500 dark:text-gray-400 text-center">
                  📁 {fileName}
                </div>
              )}
            </div>
          </div>
        )
      }

      case 'screenshot':
      case 'image': {
        const imageUrl = safeString(nodeData.fileUrl || nodeData.previewUrl)
        const label = safeString(nodeData.label || 'Screenshot')

        return (
          <div className="w-full h-full bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 flex flex-col overflow-visible">
            {/* Header Bar */}
            <div className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-3 py-2.5 rounded-t-xl flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide truncate">
                {label}
              </span>
            </div>
            {/* Image Preview */}
            <div className="flex-1 overflow-hidden relative bg-gray-50 dark:bg-gray-900 rounded-b-xl">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={label}
                  className="absolute inset-0 w-full h-full object-contain"
                  draggable={false}
                  onError={(e) => {
                    // Fallback if image fails to load
                    const target = e.target as HTMLImageElement
                    target.style.display = 'none'
                    const fallback = target.parentElement?.querySelector('.image-fallback')
                    if (fallback) {
                      (fallback as HTMLElement).style.display = 'flex'
                    }
                  }}
                />
              ) : null}
              {!imageUrl && (
                <div className="w-full h-full flex items-center justify-center text-sm text-gray-400 dark:text-gray-500 image-fallback">
                  🖼️ Image
                </div>
              )}
              {imageUrl && (
                <div className="w-full h-full flex items-center justify-center text-sm text-gray-400 dark:text-gray-500 image-fallback" style={{ display: 'none' }}>
                  🖼️ Image failed to load
                </div>
              )}
            </div>
          </div>
        )
      }

      default:
        return (
          <div className="w-full h-full bg-white dark:bg-gray-800 rounded-xl shadow-lg border-2 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 flex flex-col overflow-visible">
            <div className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-3 py-2.5 rounded-t-xl">
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wide">
                {nodeLabel}
              </span>
            </div>
            <div className="flex-1 p-4 flex items-center justify-center">
              <div className="text-sm text-gray-400 dark:text-gray-500">
                {safeString(nodeData.content || '')}
              </div>
            </div>
          </div>
        )
    }
  }

  // Calculate base dimensions for the preview
  
  return (
    <div
      className="relative"
      style={{
        width: `${baseWidth * scale}px`,
        height: `${baseHeight * scale}px`,
        overflow: 'hidden'
      }}
    >
      <div
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          width: `${baseWidth}px`,
          height: `${baseHeight}px`
        }}
      >
        {renderPreview()}
      </div>
    </div>
  )
}

