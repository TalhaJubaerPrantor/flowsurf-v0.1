/**
 * Sources Panel Component
 * 
 * Displays citation sources for a chat message.
 * Highlights the corresponding source when a citation is clicked.
 */

"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FileText, ChevronDown, ChevronUp } from 'lucide-react';

export interface SourceItem {
    citationNumber: number;
    title?: string;
    file?: string;
    page?: number;
    content?: string;
    relevance?: number;
}

interface SourcesPanelProps {
    sources: SourceItem[];
    highlightedCitation?: number | null;
    onSourceClick?: (citationNumber: number) => void;
    className?: string;
}

export function SourcesPanel({
    sources,
    highlightedCitation,
    onSourceClick,
    className = ""
}: SourcesPanelProps) {
    const [isExpanded, setIsExpanded] = useState(false);
    const sourceRefs = useRef<Map<number, HTMLDivElement>>(new Map());

    // Auto-expand and scroll to highlighted source
    useEffect(() => {
        if (highlightedCitation && sources.length > 0) {
            setIsExpanded(true);

            // Small delay to ensure panel is expanded before scrolling
            setTimeout(() => {
                const ref = sourceRefs.current.get(highlightedCitation);
                if (ref) {
                    ref.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            }, 100);
        }
    }, [highlightedCitation, sources.length]);

    const setSourceRef = useCallback((citationNumber: number, el: HTMLDivElement | null) => {
        if (el) {
            sourceRefs.current.set(citationNumber, el);
        } else {
            sourceRefs.current.delete(citationNumber);
        }
    }, []);

    if (sources.length === 0) {
        return null;
    }

    return (
        <div className={`mt-3 border-t border-gray-200 dark:border-gray-700 pt-3 ${className}`}>
            {/* Header with expand/collapse */}
            <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors w-full"
            >
                <FileText className="w-4 h-4" />
                <span>Sources ({sources.length})</span>
                {isExpanded ? (
                    <ChevronUp className="w-4 h-4 ml-auto" />
                ) : (
                    <ChevronDown className="w-4 h-4 ml-auto" />
                )}
            </button>

            {/* Source list */}
            {isExpanded && (
                <div className="mt-2 space-y-2 max-h-48 overflow-y-auto pr-2">
                    {sources.map((source) => (
                        <div
                            key={source.citationNumber}
                            ref={(el) => setSourceRef(source.citationNumber, el)}
                            onClick={() => onSourceClick?.(source.citationNumber)}
                            className={`
                p-3 rounded-lg border cursor-pointer transition-all duration-200
                ${highlightedCitation === source.citationNumber
                                    ? 'bg-yellow-50 dark:bg-yellow-900/30 border-yellow-300 dark:border-yellow-700 shadow-sm'
                                    : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-750'
                                }
              `}
                        >
                            <div className="flex items-start gap-2">
                                {/* Citation number badge */}
                                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-500 text-white text-xs font-semibold flex-shrink-0">
                                    {source.citationNumber}
                                </span>

                                <div className="flex-1 min-w-0">
                                    {/* Source title/file */}
                                    <div className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                                        {source.title || source.file || `Source ${source.citationNumber}`}
                                    </div>

                                    {/* Page number if available */}
                                    {source.page && (
                                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                            Page {source.page}
                                        </div>
                                    )}

                                    {/* Content preview if available */}
                                    {source.content && (
                                        <div className="text-xs text-gray-600 dark:text-gray-300 mt-1 line-clamp-2">
                                            {source.content.substring(0, 150)}...
                                        </div>
                                    )}
                                </div>

                                {/* Relevance score if available */}
                                {source.relevance !== undefined && (
                                    <span className="text-xs text-gray-400 dark:text-gray-500 flex-shrink-0">
                                        {Math.round(source.relevance * 100)}%
                                    </span>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

/**
 * Hook to manage citation highlighting state
 */
export function useCitationHighlight() {
    const [highlightedCitation, setHighlightedCitation] = useState<number | null>(null);
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);

    const highlightCitation = useCallback((citationNumber: number) => {
        // Clear any existing timeout
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
        }

        // Set the highlighted citation
        setHighlightedCitation(citationNumber);

        // Auto-clear after 3 seconds
        timeoutRef.current = setTimeout(() => {
            setHighlightedCitation(null);
        }, 3000);
    }, []);

    const clearHighlight = useCallback(() => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
        }
        setHighlightedCitation(null);
    }, []);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, []);

    return {
        highlightedCitation,
        highlightCitation,
        clearHighlight
    };
}

export default SourcesPanel;
