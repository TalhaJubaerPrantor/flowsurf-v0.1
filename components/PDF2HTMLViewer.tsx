/**
 * PDF2HTML Viewer Component
 * 
 * Renders PDF content converted to HTML using pdf2html.
 * Maintains compatibility with BetterPDFViewer interface.
 */

'use client';

import { useEffect, useRef, useState, memo } from 'react';
import DOMPurify from 'dompurify';

interface Annotation {
    id: string;
    content: string;
    timestamp: string;
    page: number;
    fromChatNode?: string;
    messageId?: number;
}

interface PDF2HTMLViewerProps {
    fileUrl: string;
    onSelectionChange?: (text: string, page: number) => void;
    annotations?: Annotation[];
    onRemoveAnnotation?: (annotationId: string) => void;
    initialPage?: number;
    onPageChange?: (page: number) => void;
    searchText?: string;
    searchTimestamp?: number;
}

const PDF2HTMLViewerComponent = ({
    fileUrl,
    onSelectionChange,
    annotations = [],
    onRemoveAnnotation,
    initialPage = 1,
    onPageChange,
    searchText,
    searchTimestamp
}: PDF2HTMLViewerProps) => {
    const [htmlContent, setHtmlContent] = useState<string>('');
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [currentPage, setCurrentPage] = useState(initialPage);
    const containerRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);

    // Group annotations by page
    const annotationsByPage: Record<number, Annotation[]> = {};
    annotations.forEach((ann) => {
        const page = ann.page || 1;
        if (!annotationsByPage[page]) {
            annotationsByPage[page] = [];
        }
        annotationsByPage[page].push(ann);
    });

    // Convert PDF to HTML when fileUrl changes
    useEffect(() => {
        if (!fileUrl || fileUrl.trim() === '') {
            setIsLoading(false);
            return;
        }

        const convertPDFToHTML = async () => {
            setIsLoading(true);
            setError(null);

            try {
                // Create FormData to send to API
                const formData = new FormData();
                
                // Check if fileUrl is a blob URL (local file) or remote URL
                if (fileUrl.startsWith('blob:') || fileUrl.startsWith('data:')) {
                    // For blob URLs, we need to fetch and convert to File
                    const response = await fetch(fileUrl);
                    const blob = await response.blob();
                    const file = new File([blob], 'document.pdf', { type: 'application/pdf' });
                    formData.append('file', file);
                } else {
                    // For remote URLs, send the URL
                    formData.append('fileUrl', fileUrl);
                }

                const apiResponse = await fetch('/api/pdf-to-html', {
                    method: 'POST',
                    body: formData,
                });

                if (!apiResponse.ok) {
                    const errorData = await apiResponse.json();
                    throw new Error(errorData.error || 'Failed to convert PDF to HTML');
                }

                const data = await apiResponse.json();
                
                if (data.success && data.html) {
                    // Sanitize HTML content
                    const sanitizedHtml = DOMPurify.sanitize(data.html, {
                        ADD_TAGS: ['style', 'link'],
                        ADD_ATTR: ['class', 'id', 'style'],
                    });
                    setHtmlContent(sanitizedHtml);
                } else {
                    throw new Error('Invalid response from server');
                }
            } catch (err) {
                console.error('Error converting PDF to HTML:', err);
                setError(err instanceof Error ? err.message : 'Failed to load PDF');
            } finally {
                setIsLoading(false);
            }
        };

        convertPDFToHTML();
    }, [fileUrl]);

    // Handle page navigation when initialPage changes
    useEffect(() => {
        if (initialPage && initialPage !== currentPage) {
            setCurrentPage(initialPage);
            // Scroll to page if possible
            if (contentRef.current) {
                const pageElement = contentRef.current.querySelector(`[data-page="${initialPage}"]`);
                if (pageElement) {
                    pageElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            }
        }
    }, [initialPage, currentPage]);

    // Handle search text highlighting
    useEffect(() => {
        if (!searchText || !contentRef.current) return;

        // Remove previous highlights
        const highlights = contentRef.current.querySelectorAll('.pdf-search-highlight');
        highlights.forEach(el => {
            const parent = el.parentNode;
            if (parent) {
                parent.replaceChild(document.createTextNode(el.textContent || ''), el);
                parent.normalize();
            }
        });

        // Highlight search text
        if (searchText.trim().length > 0) {
            const walker = document.createTreeWalker(
                contentRef.current,
                NodeFilter.SHOW_TEXT,
                null
            );

            const textNodes: Text[] = [];
            let node;
            while (node = walker.nextNode()) {
                if (node.textContent && node.textContent.toLowerCase().includes(searchText.toLowerCase())) {
                    textNodes.push(node as Text);
                }
            }

            textNodes.forEach(textNode => {
                const parent = textNode.parentNode;
                if (!parent) return;

                const text = textNode.textContent || '';
                const regex = new RegExp(`(${searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
                const highlightedText = text.replace(regex, '<mark class="pdf-search-highlight bg-yellow-300 dark:bg-yellow-600">$1</mark>');
                
                if (highlightedText !== text) {
                    const wrapper = document.createElement('span');
                    wrapper.innerHTML = highlightedText;
                    parent.replaceChild(wrapper, textNode);
                }
            });
        }
    }, [searchText, searchTimestamp, htmlContent]);

    // Listen for text selection
    useEffect(() => {
        if (!onSelectionChange || !containerRef.current) return;

        const handleSelection = () => {
            const selection = window.getSelection();
            if (!selection || selection.isCollapsed) return;

            const selectedText = selection.toString().trim();
            if (selectedText.length < 3) return;

            // Check if selection is within this viewer
            const range = selection.getRangeAt(0);
            const container = range.commonAncestorContainer;
            const viewerContainer = containerRef.current;

            if (!viewerContainer || !viewerContainer.contains(container.nodeType === Node.TEXT_NODE ? container.parentElement : container as Element)) {
                return;
            }

            // Try to determine page number from selection context
            let page = currentPage;
            const pageElement = (container.nodeType === Node.TEXT_NODE ? container.parentElement : container as Element)?.closest('[data-page]');
            if (pageElement) {
                const pageNum = pageElement.getAttribute('data-page');
                if (pageNum) {
                    page = parseInt(pageNum, 10) || currentPage;
                }
            }

            console.log('📄 PDF2HTMLViewer: Selection detected', { text: selectedText.substring(0, 50), page });
            onSelectionChange(selectedText, page);
        };

        document.addEventListener('selectionchange', handleSelection);
        const handleMouseUp = () => {
            setTimeout(handleSelection, 100);
        };
        document.addEventListener('mouseup', handleMouseUp);

        return () => {
            document.removeEventListener('selectionchange', handleSelection);
            document.removeEventListener('mouseup', handleMouseUp);
        };
    }, [onSelectionChange, currentPage, containerRef]);

    // Handle scroll to detect page changes (if HTML has page markers)
    useEffect(() => {
        if (!onPageChange || !contentRef.current) return;

        const handleScroll = () => {
            // Try to detect current page from scroll position
            // This is a simplified implementation - you may need to adjust based on HTML structure
            // Estimate page based on scroll position (this is approximate)
            // You may need to add data-page attributes to the HTML during conversion
        };

        const scrollElement = contentRef.current;
        if (scrollElement) {
            scrollElement.addEventListener('scroll', handleScroll);
            return () => scrollElement.removeEventListener('scroll', handleScroll);
        }
    }, [onPageChange]);

    // Add global styles for PDF HTML content
    useEffect(() => {
        const styleId = 'pdf2html-viewer-styles';
        let styleElement = document.getElementById(styleId) as HTMLStyleElement;

        if (!styleElement) {
            styleElement = document.createElement('style');
            styleElement.id = styleId;
            document.head.appendChild(styleElement);
        }

        styleElement.textContent = `
            .pdf-html-content img {
                max-width: 100%;
                height: auto;
            }
            .pdf-html-content table {
                border-collapse: collapse;
                width: 100%;
                margin: 1rem 0;
            }
            .pdf-html-content table td,
            .pdf-html-content table th {
                border: 1px solid #ddd;
                padding: 8px;
            }
            .pdf-html-content .pdf-search-highlight {
                background-color: rgba(255, 255, 0, 0.4);
                padding: 2px 0;
            }
            .dark .pdf-html-content {
                background-color: #1f2937;
                color: #f9fafb;
            }
            .dark .pdf-html-content table td,
            .dark .pdf-html-content table th {
                border-color: #4b5563;
            }
            .dark .pdf-html-content .pdf-search-highlight {
                background-color: rgba(255, 255, 0, 0.6);
            }
        `;

        return () => {
            const element = document.getElementById(styleId);
            if (element) {
                element.remove();
            }
        };
    }, []);

    // Don't render if fileUrl is empty or invalid
    if (!fileUrl || fileUrl.trim() === '') {
        return (
            <div className="h-full w-full flex items-center justify-center text-gray-500 dark:text-gray-400">
                <div className="text-center">
                    <p>Loading PDF...</p>
                </div>
            </div>
        );
    }

    if (isLoading) {
        return (
            <div className="h-full w-full flex items-center justify-center text-gray-500 dark:text-gray-400">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-3"></div>
                    <p>Converting PDF to HTML...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="h-full w-full flex items-center justify-center text-red-500 dark:text-red-400">
                <div className="text-center">
                    <p className="font-semibold">Error loading PDF</p>
                    <p className="text-sm mt-2">{error}</p>
                </div>
            </div>
        );
    }

    return (
        <div
            ref={containerRef}
            className="h-full w-full overflow-auto cursor-text select-text bg-white dark:bg-gray-900 nodrag"
            style={{
                height: '100%',
                width: '100%',
                userSelect: 'text',
                WebkitUserSelect: 'text',
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
        >
            {/* Annotations */}
            {annotationsByPage[currentPage] && annotationsByPage[currentPage].length > 0 && (
                <div className="w-full px-4 py-3 bg-amber-50 dark:bg-amber-900/20 border-b-2 border-amber-300 dark:border-amber-700">
                    <div className="flex items-center gap-2 mb-2">
                        <svg className="w-4 h-4 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                        </svg>
                        <span className="text-sm font-bold text-amber-800 dark:text-amber-200">
                            Page {currentPage} Annotations ({annotationsByPage[currentPage].length})
                        </span>
                    </div>
                    <div className="space-y-2">
                        {annotationsByPage[currentPage].map((annotation) => (
                            <div
                                key={annotation.id}
                                className="bg-amber-100 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700 rounded-lg p-3 shadow-sm"
                            >
                                <div className="flex items-center justify-between mb-1">
                                    <div className="flex items-center gap-2">
                                        <svg className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" fill="currentColor" viewBox="0 0 24 24">
                                            <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
                                        </svg>
                                        <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                                            {annotation.timestamp}
                                        </span>
                                    </div>
                                    {onRemoveAnnotation && (
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onRemoveAnnotation(annotation.id);
                                            }}
                                            className="text-amber-600 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-200 transition-colors"
                                            title="Remove annotation"
                                        >
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                            </svg>
                                        </button>
                                    )}
                                </div>
                                <p className="text-sm text-amber-900 dark:text-amber-100 leading-relaxed whitespace-pre-wrap">
                                    {annotation.content}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* HTML Content */}
            <div
                ref={contentRef}
                className="pdf-html-content p-4"
                dangerouslySetInnerHTML={{ __html: htmlContent }}
                style={{
                    backgroundColor: 'white',
                    color: 'black',
                    minHeight: '100%',
                    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                    lineHeight: '1.6',
                }}
            />
        </div>
    );
};

export const PDF2HTMLViewer = memo(PDF2HTMLViewerComponent);

