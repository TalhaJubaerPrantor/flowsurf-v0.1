'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { listNotionPages, getNotionPageContent, type NotionPage } from '@/lib/actions/notion-actions'

interface NotionImportModalProps {
  isOpen: boolean
  onClose: () => void
  onImport: (content: string) => void
}

export function NotionImportModal({ isOpen, onClose, onImport }: NotionImportModalProps) {
  const [pages, setPages] = useState<NotionPage[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [isImporting, setIsImporting] = useState(false)

  useEffect(() => {
    if (isOpen) {
      fetchPages()
    }
  }, [isOpen])

  const fetchPages = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const result = await listNotionPages()
      if (result.success && result.pages) {
        setPages(result.pages)
      } else {
        setError(result.error || 'Failed to fetch pages')
      }
    } catch {
      setError('An unexpected error occurred')
    } finally {
      setIsLoading(false)
    }
  }

  const handleImport = async (pageId: string) => {
    setIsImporting(true)
    try {
      const result = await getNotionPageContent(pageId)
      if (result.success && result.content) {
        onImport(result.content)
        onClose()
      } else {
        setError(result.error || 'Failed to fetch page content')
      }
    } catch {
      setError('Failed to import page content')
    } finally {
      setIsImporting(false)
    }
  }

  const filteredPages = pages.filter(page => 
    page.title.toLowerCase().includes(searchQuery.toLowerCase())
  )

  if (!isOpen) return null
  
  // Use createPortal to render outside the React Flow DOM hierarchy
  // This prevents event bubbling issues (scrolling moving the canvas)
  if (typeof document === 'undefined') return null

  return createPortal(
    <div 
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden border border-gray-200 dark:border-gray-700">
        {/* Header */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between bg-gray-50 dark:bg-gray-900">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 flex items-center justify-center">
              <svg className="w-5 h-5 text-gray-900 dark:text-gray-100" viewBox="0 0 24 24" fill="currentColor">
                <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28.047-.606L20.103.208c0-.42-.374-.14-.654-.14l-14.569.887c-.98.047-.793-.42-1.26-.42-.514 0-1.354.466-1.354 1.213v20.44c0 .7.793.607 1.353.607.467 0 .654-.467 1.26-.42l14.57.793c.28 0 .653.28.653-.14l.047-3.08c0-.327.233-.607-.047-.607l-13.215-.886c-1.402-.094-1.682-.14-2.428.466v-14.7z"/>
              </svg>
            </div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Import from Notion</h2>
          </div>
          <div className="flex items-center gap-2">
            <a 
              href="/api/auth/notion/login"
              className="text-xs text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200 underline decoration-dotted underline-offset-2"
              title="Connect more pages"
            >
              Add Pages
            </a>
            <button 
              onClick={onClose}
              className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
            >
              <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search pages..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-100 dark:bg-gray-900 border-none rounded-lg text-sm focus:ring-2 focus:ring-black dark:focus:ring-gray-500"
            />
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-2">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-500">
              <div className="w-8 h-8 border-2 border-gray-300 border-t-black rounded-full animate-spin mb-2"></div>
              <span className="text-sm">Loading pages...</span>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-12 text-center px-4">
              <div className="w-12 h-12 bg-red-50 dark:bg-red-900/20 rounded-full flex items-center justify-center mb-3">
                <svg className="w-6 h-6 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <p className="text-sm font-medium text-red-600 dark:text-red-400 mb-1">Error loading pages</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">{error}</p>
              
              {/* Show Connect Button if unauthorized or specific error */}
              {(() => {
                const showConnect = error && (
                  error.toLowerCase().includes('notion') || 
                  error.toLowerCase().includes('unauthorized') || 
                  error.toLowerCase().includes('token')
                );
                console.log('NotionImportModal Error:', error, 'Show Connect:', showConnect);
                return showConnect;
              })() && (
                <a 
                  href="/api/auth/notion/login"
                  className="mb-3 px-4 py-2 bg-black dark:bg-white text-white dark:text-black rounded-lg text-sm font-medium hover:opacity-90 transition-opacity flex items-center gap-2"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28.047-.606L20.103.208c0-.42-.374-.14-.654-.14l-14.569.887c-.98.047-.793-.42-1.26-.42-.514 0-1.354.466-1.354 1.213v20.44c0 .7.793.607 1.353.607.467 0 .654-.467 1.26-.42l14.57.793c.28 0 .653.28.653-.14l.047-3.08c0-.327.233-.607-.047-.607l-13.215-.886c-1.402-.094-1.682-.14-2.428.466v-14.7z"/>
                  </svg>
                  Connect Notion
                </a>
              )}

              <button 
                onClick={fetchPages}
                className="px-3 py-1.5 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg text-xs font-medium transition-colors"
              >
                Try Again
              </button>
            </div>
          ) : filteredPages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-500">
              <p className="text-sm">No pages found</p>
            </div>
          ) : (
            <div className="space-y-1">
              {filteredPages.map((page) => (
                <button
                  key={page.id}
                  onClick={() => handleImport(page.id)}
                  disabled={isImporting}
                  className="w-full flex items-center gap-3 p-3 hover:bg-gray-100 dark:hover:bg-gray-700/50 rounded-lg transition-colors text-left group disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div className="w-8 h-8 bg-gray-100 dark:bg-gray-700 rounded-lg flex items-center justify-center text-gray-500 group-hover:bg-white dark:group-hover:bg-gray-600 transition-colors shadow-sm">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                      {page.title}
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      Last edited: {new Date(page.lastEditedTime).toLocaleDateString()}
                    </p>
                  </div>
                  {isImporting && (
                    <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"></div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
        
        {/* Footer */}
        <div className="p-3 bg-gray-50 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-500 text-center">
          Select a page to import its content
        </div>
      </div>
    </div>,
    document.body
  )
}
