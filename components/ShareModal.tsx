'use client'

import React, { useState } from 'react'
import { Copy, Check, Settings, ChevronRight, ChevronDown, Link as LinkIcon, Loader2, Lock, Clock, Eye } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import type { CanvasExport, ShareConfig } from '@/lib/types/canvas-sharing'
import { createShareLink, deleteShareLink } from '@/lib/actions/canvas-sharing'

interface ShareModalProps {
  isOpen: boolean
  onClose: () => void
  canvasId: string
  canvasData: CanvasExport
}

export default function ShareModal({ isOpen, onClose, canvasId, canvasData }: ShareModalProps) {
  const [includeFileContent] = useState(false)
  const [expiresIn, setExpiresIn] = useState<number | null>(null)
  const [permissions, setPermissions] = useState<'view' | 'clone'>('view')
  const [password, setPassword] = useState('')
  
  const [isGenerating, setIsGenerating] = useState(false)
  const [shareToken, setShareToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showOptions, setShowOptions] = useState(false)

  // Handle "Share to web" toggle
  const handleTogglePublish = async () => {
    if (shareToken) {
      // Unpublish
      setIsGenerating(true)
      try {
        await deleteShareLink(shareToken)
        setShareToken(null)
      } catch (e) {
        console.error(e)
        setError('Failed to unpublish')
      } finally {
        setIsGenerating(false)
      }
    } else {
      // Publish
      setIsGenerating(true)
      setError(null)
      try {
        const config: ShareConfig = {
          includeFileContent,
          expiresIn: expiresIn || undefined,
          permissions,
          password: password || undefined,
        }
        const result = await createShareLink(canvasId, canvasData, config)
        if (result.success && result.shareToken) {
          setShareToken(result.shareToken)
          // Keep options open if password was set, otherwise close/keep user preference
        } else {
          setError(result.error || 'Failed to publish')
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error')
      } finally {
        setIsGenerating(false)
      }
    }
  }

  const handleCopyLink = () => {
    if (!shareToken) return
    const shareUrl = `${window.location.origin}/canvas/shared/${shareToken}`
    navigator.clipboard.writeText(shareUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[100] flex justify-end items-start pt-16 pr-4 pointer-events-none">
        {/* Transparent backdrop for click-outside */}
        <div className="fixed inset-0 pointer-events-auto bg-transparent" onClick={onClose} />

        <AnimatePresence>
            {isOpen && (
                <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="relative z-50 pointer-events-auto w-[400px] bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header Section */}
                    <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between bg-gray-50/50 dark:bg-gray-800/50">
                        <div className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-200">
                            <LinkIcon className="w-4 h-4 text-gray-500" />
                            Create shareable link
                        </div>
                        <button 
                            onClick={handleTogglePublish}
                            disabled={isGenerating}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 ${
                                shareToken 
                                    ? 'bg-red-50 text-red-600 hover:bg-red-100 focus:ring-red-500 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/30' 
                                    : 'bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-500 dark:bg-blue-600 dark:hover:bg-blue-700'
                            }`}
                        >
                            {shareToken ? 'Unpublish' : 'Create'}
                        </button>
                    </div>

                    {/* Content Body */}
                    <div className="p-4 space-y-4">
                        {error && (
                            <div className="p-2 bg-red-50 text-red-600 text-xs rounded">
                                {error}
                            </div>
                        )}

                        {isGenerating ? (
                            <div className="flex items-center justify-center py-4 text-gray-500 text-sm">
                                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                                {shareToken ? 'Unpublishing...' : 'Publishing...'}
                            </div>
                        ) : !shareToken ? (
                            <div className="text-center py-4">
                                <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                                    Enable public access to generate a shareable link.
                                </p>
                                <button 
                                    onClick={() => setShowOptions(!showOptions)}
                                    className="text-xs text-blue-600 hover:text-blue-700 flex items-center justify-center gap-1 mx-auto"
                                >
                                    <Settings className="w-3 h-3" />
                                    Configure share settings
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {/* Link Input */}
                                <div className="flex gap-2">
                                    <div className="flex-1 flex items-center px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md overflow-hidden">
                                        <LinkIcon className="w-3.5 h-3.5 text-gray-400 mr-2 flex-shrink-0" />
                                        <input 
                                            readOnly
                                            value={`${window.location.origin}/canvas/shared/${shareToken}`}
                                            className="bg-transparent border-none text-sm text-gray-600 dark:text-gray-300 w-full focus:ring-0 p-0 truncate font-mono"
                                        />
                                    </div>
                                    <button
                                        onClick={handleCopyLink}
                                        className="px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                                    >
                                        {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                                        {copied ? 'Copied' : 'Copy'}
                                    </button>
                                </div>
                                
                                <button 
                                    onClick={() => setShowOptions(!showOptions)}
                                    className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-900 dark:hover:text-gray-300 transition-colors"
                                >
                                    {showOptions ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                    Link settings
                                </button>
                            </div>
                        )}

                        {/* Settings Panel */}
                        <AnimatePresence>
                            {showOptions && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    className="overflow-hidden"
                                >
                                    <div className="pt-2 pb-1 space-y-3 border-t border-gray-100 dark:border-gray-800 mt-2">
                                        {/* Permissions */}
                                        <div className="flex items-center justify-between text-sm">
                                            <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>Permissions</span>
                                            </div>
                                            <select 
                                                value={permissions}
                                                onChange={(e) => setPermissions(e.target.value as any)}
                                                disabled={!!shareToken} // Disable editing while live for now (simplicity)
                                                className="bg-transparent border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-gray-900 dark:text-gray-100 text-xs disabled:opacity-50"
                                            >
                                                <option value="view">Can view</option>
                                                <option value="clone">Can duplicate</option>
                                            </select>
                                        </div>

                                        {/* Expiry */}
                                        <div className="flex items-center justify-between text-sm">
                                            <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                                                <Clock className="w-3.5 h-3.5" />
                                                <span>Expires</span>
                                            </div>
                                            <select 
                                                value={expiresIn === null ? 'never' : expiresIn}
                                                onChange={(e) => setExpiresIn(e.target.value === 'never' ? null : Number(e.target.value))}
                                                disabled={!!shareToken}
                                                className="bg-transparent border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-gray-900 dark:text-gray-100 text-xs disabled:opacity-50"
                                            >
                                                <option value="never">Never</option>
                                                <option value={24}>24 hours</option>
                                                <option value={168}>7 days</option>
                                            </select>
                                        </div>

                                        {/* Password */}
                                        <div className="space-y-1">
                                            <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                                                <Lock className="w-3.5 h-3.5" />
                                                <span>Password protection</span>
                                            </div>
                                            <input
                                                type="password"
                                                value={password}
                                                onChange={(e) => setPassword(e.target.value)}
                                                disabled={!!shareToken}
                                                placeholder="Optional password"
                                                className="w-full px-2 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-xs disabled:opacity-50 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                                            />
                                        </div>

                                        {shareToken && (
                                            <p className="text-[10px] text-amber-600 italic">
                                                Unpublish and republish to change settings.
                                            </p>
                                        )}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    </div>
  )
}
