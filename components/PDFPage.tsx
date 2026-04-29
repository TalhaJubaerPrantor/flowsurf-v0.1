import { useState, useEffect, useRef } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'

interface PDFPageProps {
    pdfDoc: PDFDocumentProxy
    pageNumber: number
    scale?: number
}

export const PDFPage = ({ pdfDoc, pageNumber, scale = 1.5 }: PDFPageProps) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const textLayerRef = useRef<HTMLDivElement>(null)
    const [isRendering, setIsRendering] = useState(false)
    const [containerWidth, setContainerWidth] = useState<number | null>(null)

    // Use ref for selection state to avoid triggering re-renders
    const isSelectingRef = useRef(false)

    const selectionTimeoutRef = useRef<any>(null)
    const viewportRef = useRef<any>(null)
    const lastRenderedWidthRef = useRef<number | null>(null)

    // Handle global mouse up to prevent stuck selection state
    useEffect(() => {
        const handleGlobalMouseUp = () => {
            if (isSelectingRef.current) {
                clearTimeout(selectionTimeoutRef.current)
                selectionTimeoutRef.current = setTimeout(() => {
                    isSelectingRef.current = false
                }, 100)
            }
        }

        window.addEventListener('mouseup', handleGlobalMouseUp)
        window.addEventListener('touchend', handleGlobalMouseUp)

        return () => {
            window.removeEventListener('mouseup', handleGlobalMouseUp)
            window.removeEventListener('touchend', handleGlobalMouseUp)
            clearTimeout(selectionTimeoutRef.current)
        }
    }, [])

    useEffect(() => {
        let isCancelled = false
        let renderTask: any = null

        const renderPage = async () => {
            if (!canvasRef.current || !pdfDoc) return

            // Prevent concurrent renders or renders during selection
            if (isRendering || isSelectingRef.current) return
            setIsRendering(true)

            try {
                const page = await pdfDoc.getPage(pageNumber)
                if (isCancelled) {
                    setIsRendering(false)
                    return
                }

                const unscaledViewport = page.getViewport({ scale: 1 })
                const finalScale = containerWidth ? containerWidth / unscaledViewport.width : scale
                const viewport = page.getViewport({ scale: finalScale })

                // Skip re-render if width hasn't changed significantly
                if (lastRenderedWidthRef.current && Math.abs(lastRenderedWidthRef.current - viewport.width) < 1) {
                    setIsRendering(false)
                    return
                }

                lastRenderedWidthRef.current = viewport.width

                viewportRef.current = viewport
                const canvas = canvasRef.current
                const context = canvas.getContext('2d')

                if (!context) return

                canvas.width = viewport.width
                canvas.height = viewport.height

                if (textLayerRef.current) {
                    textLayerRef.current.style.width = `${viewport.width}px`
                    textLayerRef.current.style.height = `${viewport.height}px`
                    textLayerRef.current.innerHTML = '' // Clear previous text layer

                    // Set CSS variables for PDF.js text layer scaling
                    textLayerRef.current.style.setProperty('--scale-factor', String(finalScale));
                }

                const renderContext = {
                    canvasContext: context,
                    viewport: viewport,
                }

                renderTask = page.render(renderContext)
                await renderTask.promise

                if (isCancelled) return

                // Render text layer
                if (textLayerRef.current) {
                    const textContent = await page.getTextContent()
                    if (isCancelled) return

                    // CRITICAL: Set --scale-factor CSS variable required by PDF.js 4.x+
                    textLayerRef.current.style.setProperty('--scale-factor', finalScale.toString())

                    await pdfjsLib.renderTextLayer({
                        textContentSource: textContent,
                        container: textLayerRef.current,
                        viewport: viewport,
                    }).promise
                }
            } catch (error) {
                if (!isCancelled) {
                    console.error(`Error rendering page ${pageNumber}:`, error)
                }
            } finally {
                if (!isCancelled) {
                    setIsRendering(false)
                }
            }
        }

        renderPage()

        return () => {
            isCancelled = true
            if (renderTask) {
                renderTask.cancel()
            }
            setIsRendering(false)
        }
    }, [pdfDoc, pageNumber, scale, containerWidth])

    // Add ResizeObserver to handle responsive scaling with debounce
    useEffect(() => {
        const container = containerRef.current
        if (!container) return

        let timeoutId: any

        const observer = new ResizeObserver(() => {
            clearTimeout(timeoutId)
            timeoutId = setTimeout(() => {
                if (container) {
                    const width = container.getBoundingClientRect().width
                    if (width > 0) {
                        setContainerWidth(width)
                    }
                }
            }, 200) // Debounce 200ms
        })

        observer.observe(container)
        return () => {
            observer.disconnect()
            clearTimeout(timeoutId)
        }
    }, [])

    return (
        <div ref={containerRef} className="relative block w-full mb-4 shadow-lg bg-white">
            <canvas ref={canvasRef} className="w-full h-auto block" />
            <div
                ref={textLayerRef}
                className="textLayer absolute inset-0"
                onMouseDown={(e) => {
                    e.stopPropagation()
                    clearTimeout(selectionTimeoutRef.current)
                    isSelectingRef.current = true
                }}
                onTouchStart={(e) => {
                    e.stopPropagation()
                    clearTimeout(selectionTimeoutRef.current)
                    isSelectingRef.current = true
                }}
            >
                <style jsx global>{`
                    .textLayer {
                        position: absolute;
                        left: 0;
                        top: 0;
                        right: 0;
                        bottom: 0;
                        overflow: hidden;
                        opacity: 1;
                        line-height: 1.0;
                        text-align: initial;
                        z-index: 2;
                    }
                    .textLayer br {
                        display: none;
                    }
                    .textLayer span {
                        color: transparent;
                        position: absolute;
                        white-space: pre;
                        cursor: text;
                        transform-origin: 0% 0%;
                        line-height: 1.0;
                        margin: 0;
                        padding: 0;
                        vertical-align: baseline;
                    }
                    .textLayer ::selection {
                        background: rgba(0, 89, 255, 0.3);
                        color: transparent;
                    }
                `}</style>
            </div>
        </div>
    )
}
