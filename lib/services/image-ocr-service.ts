/**
 * Client-side service for triggering image processing via GPT Vision
 * 
 * This service sends images to GPT-5 Nano (or GPT-4o-mini) Vision API
 * to extract text and context for RAG retrieval.
 * 
 * Much simpler and more accurate than traditional OCR.
 * NO EMBEDDINGS NEEDED - The text is retrieved directly during
 * context retrieval for chat nodes.
 */

/**
 * Trigger Vision processing for an image node (screenshot or upload)
 * Uses GPT-5 Nano Vision for text extraction and context analysis
 * 
 * @param nodeId - The node ID containing the image
 * @param imageUrl - The URL of the image to process
 * @param nodeType - Type of node ('screenshot' or 'upload')
 * @returns Promise with vision analysis result
 */
export async function triggerImageOCR(
    nodeId: string,
    imageUrl: string,
    nodeType: 'screenshot' | 'upload' = 'upload'
): Promise<{
    success: boolean;
    extractedText?: string;
    metadata?: {
        charCount: number;
        wordCount: number;
        processingTime: number;
        description?: string;
        topics?: string[];
        imageType?: string;
    };
    error?: string;
}> {
    try {
        // Use the new Vision API endpoint (GPT-5 Nano)
        const response = await fetch('/api/nodes/process-image-vision', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                nodeId,
                imageUrl,
                nodeType,
            }),
        });

        const result = await response.json();

        if (!response.ok) {
            console.error(`Vision processing failed for node ${nodeId}:`, result.error);
            return {
                success: false,
                error: result.error || 'Vision processing failed',
            };
        }

        console.log(`✅ Vision analysis completed for node ${nodeId}: ${result.metadata?.charCount || 0} chars extracted`);
        return {
            success: true,
            extractedText: result.extractedText,
            metadata: result.metadata,
        };
    } catch (err) {
        console.error(`Failed to trigger vision processing for node ${nodeId}:`, err);
        return {
            success: false,
            error: err instanceof Error ? err.message : 'Unknown error',
        };
    }
}

/**
 * Check if an image URL is valid for OCR processing
 */
export function isValidImageUrl(url: string | undefined | null): boolean {
    if (!url || typeof url !== 'string') return false;
    
    // Check for common image hosting patterns
    return url.startsWith('http://') || 
           url.startsWith('https://') || 
           url.startsWith('blob:') ||
           url.startsWith('data:image/');
}

/**
 * Determine if a file is an image based on MIME type or extension
 */
export function isImageFile(
    mimeType: string | undefined,
    fileName: string | undefined
): boolean {
    if (mimeType && mimeType.startsWith('image/')) {
        return true;
    }
    
    if (fileName) {
        const ext = fileName.toLowerCase().split('.').pop();
        return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tiff', 'tif'].includes(ext || '');
    }
    
    return false;
}
