'use client'

import React, { useMemo, useState } from 'react'
import { X, Search, Loader2, XCircle } from 'lucide-react'
import { useFlowsStore } from '@/lib/stores/flows-store'
import { motion, AnimatePresence } from 'framer-motion'

interface CanvasSelectionModalProps {
    isOpen: boolean
    onClose: () => void
    onSelect: (canvasId: string, title: string) => void
    currentCanvasId: string
}

export default function CanvasSelectionModal({
    isOpen,
    onClose,
    onSelect,
    currentCanvasId
}: CanvasSelectionModalProps) {
    const flows = useFlowsStore((state) => state.flows)
    const isLoading = useFlowsStore((state) => state.isLoading)
    const [searchQuery, setSearchQuery] = useState('')

    // Grab the canvas list that's already loaded in the sidebar - super fast!
    const canvases = useMemo(() => {
        // Don't show the current canvas in the import list (can't import yourself!)
        return flows.filter((flow) => flow.id !== currentCanvasId)
    }, [flows, currentCanvasId])
    const filteredCanvases = canvases.filter(canvas =>
        canvas.title.toLowerCase().includes(searchQuery.toLowerCase())
    )

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    initial={{ opacity: 0, y: 20, x: "-46%", scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, x: "-46%", scale: 1 }}
                    exit={{ opacity: 0, y: 20, x: "-46%", scale: 0.95 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="fixed bottom-24 left-1/2 z-50 pointer-events-none w-[360px]"
                >
                    <div className="pointer-events-auto bg-[#F2F2F2] dark:bg-gray-900 rounded-2xl shadow-2xl w-full h-[280px] flex flex-col relative overflow-hidden border border-white/20">
                        {/* Close Button - Top Right */}
                        <button
                            onClick={onClose}
                            className="absolute top-4 right-4 text-red-500 hover:text-red-600 z-10 transition-colors"
                        >
                            <XCircle className="w-5 h-5" />
                        </button>

                        {/* Content Container */}
                        <div className="p-4 flex flex-col h-full">
                            {/* Header Title */}
                            <h2 className="text-base font-bold text-black dark:text-white mb-3">Import Canvas</h2>

                            {/* Search Bar */}
                            <div className="relative mb-3 flex-shrink-0">
                                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-black dark:text-white font-bold" strokeWidth={2.5} />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full pl-9 pr-8 py-2 text-sm bg-white dark:bg-gray-800 rounded-xl border border-transparent focus:border-gray-300 dark:focus:border-gray-600 text-black dark:text-white placeholder-gray-400 focus:outline-none transition-colors shadow-sm"
                                />
                                {searchQuery && (
                                    <button
                                        onClick={() => setSearchQuery('')}
                                        className="absolute right-3 top-1/2 transform -translate-y-1/2 p-0.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full transition-colors"
                                    >
                                        <X className="w-3 h-3 text-gray-500" />
                                    </button>
                                )}
                            </div>

                            {/* Canvas List */}
                            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                                {isLoading ? (
                                    <div className="flex flex-col items-center justify-center py-8 text-gray-500">
                                        <Loader2 className="w-6 h-6 animate-spin mb-2" />
                                        <p className="text-xs">Loading canvases...</p>
                                    </div>
                                ) : filteredCanvases.length === 0 ? (
                                    <div className="text-center py-8 text-gray-500 text-sm">
                                        <p>{searchQuery ? 'No matching canvases found' : (flows.length === 0 ? 'No canvases created yet' : 'No other canvases available')}</p>
                                    </div>
                                ) : (
                                    filteredCanvases.map(canvas => (
                                        <button
                                            key={canvas.id}
                                            onClick={() => onSelect(canvas.id, canvas.title)}
                                            className="w-full bg-white dark:bg-gray-800 rounded-lg p-3 min-h-[48px] flex flex-col justify-center text-left hover:shadow-md transition-all border border-transparent hover:border-gray-200 dark:hover:border-gray-700 group"
                                        >
                                            <span className="font-semibold text-gray-900 dark:text-gray-100 text-xs truncate w-full block">
                                                {canvas.title || 'Untitled Canvas'}
                                            </span>
                                        </button>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
