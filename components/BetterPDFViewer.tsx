import { Viewer, Worker, RenderPageProps, SpecialZoomLevel } from '@react-pdf-viewer/core';
import { defaultLayoutPlugin } from '@react-pdf-viewer/default-layout';
import { searchPlugin } from '@react-pdf-viewer/search';
import { zoomPlugin } from '@react-pdf-viewer/zoom';
import '@react-pdf-viewer/core/lib/styles/index.css';
import '@react-pdf-viewer/default-layout/lib/styles/index.css';
import '@react-pdf-viewer/search/lib/styles/index.css';
import '@react-pdf-viewer/zoom/lib/styles/index.css';
import { useEffect, useRef, memo, Component, ErrorInfo, ReactNode, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Error Boundary Component
interface ErrorBoundaryProps {
    children: ReactNode;
    fallback?: ReactNode;
}

interface ErrorBoundaryState {
    hasError: boolean;
    error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    constructor(props: ErrorBoundaryProps) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error("PDF Viewer Error:", error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return this.props.fallback;
            }
            return (
                <div className="flex flex-col items-center justify-center h-full w-full p-6 text-center text-red-500 bg-red-50 dark:bg-red-900/10 rounded-lg border border-red-200 dark:border-red-800">
                    <svg className="w-12 h-12 mb-3 opacity-80" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <h3 className="text-lg font-semibold mb-1">Failed to load PDF Viewer</h3>
                    <p className="text-sm opacity-80 max-w-xs">{this.state.error?.message || "An unexpected error occurred."}</p>
                    <button
                        onClick={() => this.setState({ hasError: false })}
                        className="mt-4 px-4 py-2 text-sm font-medium text-red-700 bg-red-100 rounded hover:bg-red-200 dark:text-red-300 dark:bg-red-900/30 dark:hover:bg-red-900/50 transition-colors"
                    >
                        Try Again
                    </button>
                </div>
            );
        }

        return this.props.children;
    }
}

interface Annotation {
    id: string;
    content: string;
    timestamp: string;
    page: number;
    fromChatNode?: string;
    messageId?: number;
}

interface BetterPDFViewerProps {
    fileUrl: string;
    onSelectionChange?: (text: string, page: number) => void;
    annotations?: Annotation[];
    onRemoveAnnotation?: (annotationId: string) => void;
    initialPage?: number;
    onPageChange?: (page: number) => void;
    searchText?: string; // New prop for programmatic highlighting
    searchTimestamp?: number; // Force re-trigger of effects when timestamp updates
    className?: string; // Allow passing custom classes (e.g. for rounded corners)
}

const BetterPDFViewerInternal = ({
    fileUrl,
    onSelectionChange,
    annotations = [],
    onRemoveAnnotation,
    initialPage = 1,
    onPageChange,
    searchText,
    searchTimestamp,
    className = ""
}: BetterPDFViewerProps) => {
    const defaultLayoutPluginInstance = defaultLayoutPlugin({
        sidebarTabs: () => [], // Hide sidebar tabs
    });

    // Create plugin instance once, control highlighting via effect
    const searchPluginInstance = searchPlugin({
        keyword: searchText ? [searchText] : [],
        enableShortcuts: true,
    });

    // Zoom plugin
    const zoomPluginInstance = zoomPlugin();
    const { zoomTo } = zoomPluginInstance;

    // Destructure properties from the search plugin to programmatically control it
    const { highlight } = searchPluginInstance;

    const containerRef = useRef<HTMLDivElement>(null);
    const [isHovered, setIsHovered] = useState(false);
    const [currentPage, setCurrentPage] = useState(initialPage || 1);
    const [totalPages, setTotalPages] = useState(0);
    const [currentZoom, setCurrentZoom] = useState(1);

    // Group annotations by page
    const annotationsByPage: Record<number, Annotation[]> = {};
    annotations.forEach((ann) => {
        const page = ann.page || 1;
        if (!annotationsByPage[page]) {
            annotationsByPage[page] = [];
        }
        annotationsByPage[page].push(ann);
    });

    // Handle Page Navigation when initialPage changes (programmatic jump)
    useEffect(() => {
        if (initialPage && defaultLayoutPluginInstance) {
            // Access internal plugin to perform jump
            const { toolbarPluginInstance } = defaultLayoutPluginInstance;
            if (toolbarPluginInstance && toolbarPluginInstance.pageNavigationPluginInstance) {
                toolbarPluginInstance.pageNavigationPluginInstance.jumpToPage(initialPage - 1);
            }
        }
    }, [initialPage, defaultLayoutPluginInstance]);

    // Handle page navigation
    const handlePreviousPage = () => {
        if (currentPage > 1) {
            const newPage = currentPage - 1;
            setCurrentPage(newPage);
            onPageChange?.(newPage);
            if (defaultLayoutPluginInstance) {
                const { toolbarPluginInstance } = defaultLayoutPluginInstance;
                if (toolbarPluginInstance && toolbarPluginInstance.pageNavigationPluginInstance) {
                    toolbarPluginInstance.pageNavigationPluginInstance.jumpToPage(newPage - 1);
                }
            }
        }
    };

    const handleNextPage = () => {
        if (currentPage < totalPages) {
            const newPage = currentPage + 1;
            setCurrentPage(newPage);
            onPageChange?.(newPage);
            if (defaultLayoutPluginInstance) {
                const { toolbarPluginInstance } = defaultLayoutPluginInstance;
                if (toolbarPluginInstance && toolbarPluginInstance.pageNavigationPluginInstance) {
                    toolbarPluginInstance.pageNavigationPluginInstance.jumpToPage(newPage - 1);
                }
            }
        }
    };

    // Handle zoom changes
    const handleZoomIn = () => {
        const newScale = Math.min(currentZoom + 0.25, 3); // Max zoom 300%
        zoomTo(newScale);
        setCurrentZoom(newScale);
    };

    const handleZoomOut = () => {
        const newScale = Math.max(currentZoom - 0.25, 0.5); // Min zoom 50%
        zoomTo(newScale);
        setCurrentZoom(newScale);
    };

    // Trigger highlight when searchText or searchTimestamp changes
    useEffect(() => {
        console.log('🔦 BetterPDFViewer Effect Triggered:', { searchText, hasCallback: !!onSelectionChange, timestamp: searchTimestamp });
        if (searchText && searchText.trim().length > 0) {
            highlight(searchText);

            // Programmatically trigger selection to support citation clicks
            // This ensures the Follow Up/Bookmark menu appears for the cited text
            if (onSelectionChange) {
                // We use initialPage because citation clicks typically update the page prop
                console.log('📞 Calling onSelectionChange from Effect');
                onSelectionChange(searchText, initialPage || 1);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchText, searchTimestamp]);


    // Apply white background to PDF viewer frame
    useEffect(() => {
        const styleId = 'pdf-viewer-white-background';
        let styleElement = document.getElementById(styleId) as HTMLStyleElement;

        if (!styleElement) {
            styleElement = document.createElement('style');
            styleElement.id = styleId;
            document.head.appendChild(styleElement);
        }

        styleElement.textContent = `
            /* Override PDF viewer background to white */
            .rpv-core__viewer {
                background-color: white !important;
            }
            .rpv-core__inner-pages {
                background-color: white !important;
            }
            .rpv-core__page-layer {
                background-color: white !important;
            }
            /* DO NOT target * globally as it hides the canvas behind text layers */
            
            /* Ensure the main viewer container has white background */
            [data-testid="core__viewer"] {
                background-color: white !important;
            }
            /* Target any scrollable container */
            .rpv-core__inner-pages > div {
                background-color: white !important;
            }

            /* FIX TEXT SELECTION PRECISION */
            /* Force text spans to have tight bounding boxes to prevent overlap */
            .rpv-core__text-layer-text {
                line-height: 1.0 !important;
                margin: 0 !important;
                padding: 0 !important;
                transform-origin: 0% 0% !important;
                white-space: pre !important;
                cursor: text;
                /* Ensure text itself doesn't have background blocking things */
                background-color: transparent !important; 
            }
            
            /* Ensure text layer sits precisely on top */
            .rpv-core__text-layer {
                opacity: 0.2 !important; /* Keep slight opacity to verify hit testing, standard is usually 0.2-0.3 */
                mix-blend-mode: multiply;
                background-color: transparent !important; /* CRITICAL: Must be transparent */
            }
            
            /* Custom Search Highlight Style */
            .rpv-search__highlight {
                background-color: rgba(255, 255, 0, 0.4) !important;
                outline: 2px solid orange !important;
            }
            .rpv-search__highlight--current {
                background-color: rgba(255, 165, 0, 0.6) !important;
                outline: 2px solid red !important;
            }
        `;

        return () => {
            const element = document.getElementById(styleId);
            if (element) {
                element.remove();
            }
        };
    }, []);

    // Listen for text selection in the PDF viewer
    // Must be before any early returns to comply with React hooks rules
    useEffect(() => {
        // Skip if no valid fileUrl or no callback
        if (!fileUrl || fileUrl.trim() === '' || !onSelectionChange || !containerRef.current) return;

        const handleSelection = () => {
            const selection = window.getSelection();
            if (!selection || selection.isCollapsed) return;

            const selectedText = selection.toString().trim();
            if (selectedText.length < 3) return;

            // Check if selection is within this viewer
            const range = selection.getRangeAt(0);
            const container = range.commonAncestorContainer;
            const viewerContainer = containerRef.current;

            if (!viewerContainer) return;

            // Check if selection is within the viewer
            let containerElement: Element | null = null;
            if (container.nodeType === Node.TEXT_NODE) {
                containerElement = container.parentElement;
            } else {
                const element = container as unknown as Element;
                containerElement = element.parentElement || element;
            }

            const isWithinViewer = containerElement && viewerContainer.contains(containerElement);

            if (isWithinViewer && containerElement) {
                // Try to get page number from the viewer
                // The react-pdf-viewer renders pages, we can try to find the page number
                // by looking at the DOM structure or use a default
                let page = 1;

                // Try to find page number from DOM
                const pageElement = containerElement?.closest('[data-page-number]');
                if (pageElement) {
                    const pageNum = pageElement.getAttribute('data-page-number');
                    if (pageNum) {
                        page = parseInt(pageNum, 10) || 1;
                    }
                }

                console.log('📄 BetterPDFViewer: Selection detected', { text: selectedText.substring(0, 50), page });
                onSelectionChange(selectedText, page);
            }
        };

        // Listen for selection changes
        document.addEventListener('selectionchange', handleSelection);

        // Also listen for mouse up
        const handleMouseUp = () => {
            setTimeout(handleSelection, 100);
        };
        document.addEventListener('mouseup', handleMouseUp);

        return () => {
            document.removeEventListener('selectionchange', handleSelection);
            document.removeEventListener('mouseup', handleMouseUp);
        };
    }, [fileUrl, onSelectionChange]);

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

    // Custom render function to add annotations before each page
    const renderPage = (props: RenderPageProps) => {
        const pageNumber = props.pageIndex + 1;
        const pageAnnotations = annotationsByPage[pageNumber] || [];

        return (
            <>
                {/* Annotations for this page */}
                {pageAnnotations.length > 0 && (
                    <div className="w-full px-4 py-3 bg-amber-50 dark:bg-amber-900/20 border-b-2 border-amber-300 dark:border-amber-700">
                        <div className="flex items-center gap-2 mb-2">
                            <svg className="w-4 h-4 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                            </svg>
                            <span className="text-sm font-bold text-amber-800 dark:text-amber-200">
                                Page {pageNumber} Annotations ({pageAnnotations.length})
                            </span>
                        </div>
                        <div className="space-y-2">
                            {pageAnnotations.map((annotation) => (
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

                {/* Render the actual page */}
                {/* 
                    IMPORTANT: We must wrap the layer children in a div that passes through the original layer attributes.
                    The attributes (style, class, etc.) contain critical positioning and sizing information.
                    Without this, the layers will not render correctly (e.g. canvas might be hidden or size 0).
                */}
                <div {...props.canvasLayer.attrs}>
                    {props.canvasLayer.children}
                </div>
                <div {...props.annotationLayer.attrs}>
                    {props.annotationLayer.children}
                </div>
                {/* 
                    Text layer typically needs specific styles for overlay.
                    Extract style from attrs first to avoid overriding critical layout properties.
                    Without this, spreading attrs and then adding style would override the original positioning/sizing.
                */}
                {(() => {
                    const attrs = props.textLayer.attrs || {};
                    const { style: attrsStyle, ...restAttrs } = attrs;
                    return (
                        <div
                            {...restAttrs}
                            style={{ ...attrsStyle, zIndex: 10 /* Force text layer on top for selection */ }}
                        >
                            {props.textLayer.children}
                        </div>
                    );
                })()}
            </>
        );
    };

    return (
        <div
            ref={containerRef}
            className={`relative h-full w-full overflow-auto cursor-text select-text bg-[#faf9f6] nodrag ${className}`}
            style={{
                // We need to ensure the viewer has a height to render
                height: '100%',
                width: '100%',
                userSelect: 'text',
                WebkitUserSelect: 'text',
                backgroundColor: '#faf9f6', // Off-white background like textbook pages
            }}
            onMouseDown={(e) => e.stopPropagation()} // Prevent node dragging when interacting with PDF
            onPointerDown={(e) => e.stopPropagation()}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
        >
            <style dangerouslySetInnerHTML={{ __html: `
                /* Hide default PDF viewer toolbar and controls */
                .rpv-core__viewer {
                    background-color: #faf9f6 !important;
                }
                .rpv-core__inner-pages {
                    background-color: #faf9f6 !important;
                    padding: 20px 20px 0 20px !important;
                }
                .rpv-core__page-layer {
                    background-color: white !important;
                    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1) !important;
                    margin: 0 auto 10px auto !important;
                }
                .rpv-core__page-layer:last-child {
                    margin-bottom: 0 !important;
                }
                .rpv-core__canvas {
                    background-color: white !important;
                }
                /* Hide toolbar */
                .rpv-default-layout__toolbar {
                    display: none !important;
                }
                /* Hide sidebar */
                .rpv-default-layout__sidebar {
                    display: none !important;
                }
                /* Ensure pages are centered and have proper spacing */
                .rpv-core__page {
                    margin: 0 auto !important;
                }
            `}} />
            <Worker workerUrl="/pdf.worker.min.js">
                <Viewer
                    fileUrl={fileUrl}
                    plugins={[defaultLayoutPluginInstance, searchPluginInstance, zoomPluginInstance]}
                    defaultScale={SpecialZoomLevel.PageFit}
                    initialPage={initialPage ? initialPage - 1 : 0} // Viewer uses 0-based index
                    onPageChange={(e) => {
                        const page = e.currentPage + 1;
                        setCurrentPage(page);
                        onPageChange?.(page);
                    }}
                    onDocumentLoad={(e: any) => {
                        setTotalPages(e.doc.numPages);
                        setCurrentZoom(1); // Initialize zoom to 100%
                        console.log('✅ PDF Loaded Successfully:', e);
                    }}
                    theme={{
                        theme: 'auto',
                    }}
                    renderPage={renderPage}
                />
            </Worker>

            {/* Bottom Panel - Shows on hover */}
            {isHovered && (
                <div className="absolute bottom-0 left-0 right-0 px-4 py-2 flex items-center justify-between z-50 pointer-events-none">
                    {/* Page Number - Left with navigation */}
                    <div className="flex items-center gap-2 pointer-events-auto">
                        <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-700 rounded-lg px-2 py-1">
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handlePreviousPage();
                                }}
                                disabled={currentPage <= 1}
                                className="p-0.5 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                title="Previous page"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className="text-sm font-medium text-gray-700 dark:text-gray-300 px-1">
                                {currentPage}/{totalPages > 0 ? totalPages : '?'}
                            </span>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleNextPage();
                                }}
                                disabled={currentPage >= totalPages}
                                className="p-0.5 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                title="Next page"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {/* Zoom Controls - Right */}
                    <div className="flex items-center gap-2 pointer-events-auto">
                        <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-700 rounded-lg px-2 py-1">
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleZoomOut();
                                }}
                                disabled={currentZoom <= 0.5}
                                className="p-0.5 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                title="Zoom Out"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className="text-sm font-medium text-gray-700 dark:text-gray-300 px-1">
                                {Math.round(currentZoom * 100)}%
                            </span>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleZoomIn();
                                }}
                                disabled={currentZoom >= 3}
                                className="p-0.5 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                title="Zoom In"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

// Memoize the internal component
const MemoizedBetterPDFViewerInternal = memo(BetterPDFViewerInternal);

// Wrap with Error Boundary
export const BetterPDFViewer = (props: BetterPDFViewerProps) => (
    <ErrorBoundary>
        <MemoizedBetterPDFViewerInternal {...props} />
    </ErrorBoundary>
);
