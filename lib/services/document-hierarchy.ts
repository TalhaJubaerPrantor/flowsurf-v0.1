/**
 * Document Hierarchy Service
 * 
 * Creates and manages parent-child relationships between document chunks
 * for better context retrieval in long documents.
 * 
 * WHY: When a chunk matches a query, the surrounding context is often needed
 * to fully understand it. This service enables:
 * 1. Retrieving parent chunks for broader context
 * 2. Retrieving sibling chunks for related information
 * 3. Summary chunks that provide document overview
 * 
 * HIERARCHY STRUCTURE:
 * - Document Summary (Level 0)
 *   - Section Summary (Level 1)
 *     - Paragraph Chunk (Level 2) ← Most granular, used for matching
 */

export interface HierarchicalChunk {
    id: string;
    content: string;
    level: number; // 0 = document summary, 1 = section, 2 = paragraph
    parentId: string | null;
    childIds: string[];
    siblingIds: string[];
    metadata: {
        documentId: string;
        nodeId: string;
        pageNumber?: number;
        sectionTitle?: string;
        startOffset: number;
        endOffset: number;
        [key: string]: any;
    };
}

export interface HierarchicalDocument {
    documentId: string;
    nodeId: string;
    summary: string;
    sections: HierarchicalSection[];
    allChunks: Map<string, HierarchicalChunk>;
}

export interface HierarchicalSection {
    id: string;
    title: string;
    summary: string;
    chunks: HierarchicalChunk[];
}

/**
 * Configuration for hierarchical chunking
 */
export interface HierarchyConfig {
    /** Generate document-level summary (default: true) */
    generateSummary: boolean;
    /** Detect and use section headers (default: true) */
    detectSections: boolean;
    /** Target size for leaf chunks in tokens (default: 256) */
    leafChunkSize: number;
    /** Target size for section summaries (default: 100) */
    sectionSummarySize: number;
    /** Maximum siblings to include in retrieval (default: 2) */
    maxSiblings: number;
}

const DEFAULT_CONFIG: HierarchyConfig = {
    generateSummary: true,
    detectSections: true,
    leafChunkSize: 256,
    sectionSummarySize: 100,
    maxSiblings: 2,
};

/**
 * Generate a unique chunk ID
 */
function generateChunkId(documentId: string, level: number, index: number): string {
    return `${documentId}_L${level}_${index}`;
}

/**
 * Detect section headers in text using common patterns
 */
function detectSections(text: string): { title: string; content: string; startOffset: number }[] {
    const sections: { title: string; content: string; startOffset: number }[] = [];

    // Common section header patterns
    const headerPatterns = [
        /^#{1,3}\s+(.+)$/gm,                    // Markdown headers
        /^([A-Z][A-Za-z\s]{2,50}):?\s*$/gm,     // Title Case headers
        /^(\d+\.?\s+[A-Z].+)$/gm,               // Numbered sections
        /^(Chapter|Section|Part)\s+\d+/gim,     // Explicit section markers
    ];

    // Split by double newlines as potential section breaks
    const parts = text.split(/\n\s*\n/);
    let currentOffset = 0;
    let currentSection = { title: 'Introduction', content: '', startOffset: 0 };

    for (const part of parts) {
        let isHeader = false;

        for (const pattern of headerPatterns) {
            const match = part.match(pattern);
            if (match && part.length < 100) {
                // This looks like a header - save current section and start new one
                if (currentSection.content.trim()) {
                    sections.push({ ...currentSection });
                }
                currentSection = {
                    title: part.trim().replace(/^#+\s*/, '').replace(/:$/, ''),
                    content: '',
                    startOffset: currentOffset
                };
                isHeader = true;
                break;
            }
        }

        if (!isHeader) {
            currentSection.content += part + '\n\n';
        }

        currentOffset += part.length + 2; // +2 for the newlines
    }

    // Don't forget the last section
    if (currentSection.content.trim()) {
        sections.push(currentSection);
    }

    return sections.length > 0 ? sections : [{ title: 'Main Content', content: text, startOffset: 0 }];
}

/**
 * Split text into chunks of approximately target size
 */
function chunkText(text: string, targetTokens: number): string[] {
    const chunks: string[] = [];
    const sentences = text.split(/(?<=[.!?])\s+/);

    let currentChunk = '';
    let currentTokens = 0;

    for (const sentence of sentences) {
        const sentenceTokens = Math.ceil(sentence.length / 4);

        if (currentTokens + sentenceTokens > targetTokens && currentChunk) {
            chunks.push(currentChunk.trim());
            currentChunk = '';
            currentTokens = 0;
        }

        currentChunk += sentence + ' ';
        currentTokens += sentenceTokens;
    }

    if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
    }

    return chunks;
}

/**
 * Create a hierarchical structure from a document
 * 
 * @param documentId - Unique document identifier
 * @param nodeId - Canvas node ID
 * @param text - Full document text
 * @param metadata - Additional metadata
 * @param config - Hierarchy configuration
 * @returns Hierarchical document structure
 */
export function createHierarchy(
    documentId: string,
    nodeId: string,
    text: string,
    metadata: Record<string, any> = {},
    config: Partial<HierarchyConfig> = {}
): HierarchicalDocument {
    const finalConfig = { ...DEFAULT_CONFIG, ...config };

    console.log(`\n📊 === CREATING DOCUMENT HIERARCHY ===`);
    console.log(`   Document: ${documentId}`);
    console.log(`   Text length: ${text.length} chars`);

    const allChunks = new Map<string, HierarchicalChunk>();
    const sections: HierarchicalSection[] = [];

    // Step 1: Detect sections
    const detectedSections = finalConfig.detectSections
        ? detectSections(text)
        : [{ title: 'Main Content', content: text, startOffset: 0 }];

    console.log(`   Detected ${detectedSections.length} sections`);

    let chunkIndex = 0;

    // Step 2: Process each section
    for (let sectionIdx = 0; sectionIdx < detectedSections.length; sectionIdx++) {
        const section = detectedSections[sectionIdx];
        const sectionId = generateChunkId(documentId, 1, sectionIdx);

        // Create section-level chunk
        const sectionSummary = section.content.substring(0, finalConfig.sectionSummarySize * 4);
        const sectionChunk: HierarchicalChunk = {
            id: sectionId,
            content: sectionSummary,
            level: 1,
            parentId: null, // Will be set to document summary if generated
            childIds: [],
            siblingIds: detectedSections
                .filter((_, i) => i !== sectionIdx)
                .map((_, i) => generateChunkId(documentId, 1, i)),
            metadata: {
                documentId,
                nodeId,
                sectionTitle: section.title,
                startOffset: section.startOffset,
                endOffset: section.startOffset + section.content.length,
                ...metadata
            }
        };
        allChunks.set(sectionId, sectionChunk);

        // Step 3: Chunk section content into leaf chunks
        const leafChunks = chunkText(section.content, finalConfig.leafChunkSize);
        const hierarchicalSection: HierarchicalSection = {
            id: sectionId,
            title: section.title,
            summary: sectionSummary,
            chunks: []
        };

        for (let leafIdx = 0; leafIdx < leafChunks.length; leafIdx++) {
            const leafId = generateChunkId(documentId, 2, chunkIndex);
            chunkIndex++;

            const leafChunk: HierarchicalChunk = {
                id: leafId,
                content: leafChunks[leafIdx],
                level: 2,
                parentId: sectionId,
                childIds: [],
                siblingIds: leafChunks
                    .filter((_, i) => i !== leafIdx)
                    .slice(0, finalConfig.maxSiblings * 2) // Nearby siblings
                    .map((_, i) => generateChunkId(documentId, 2, chunkIndex - leafIdx + i)),
                metadata: {
                    documentId,
                    nodeId,
                    sectionTitle: section.title,
                    startOffset: section.startOffset,
                    endOffset: section.startOffset + section.content.length,
                    ...metadata
                }
            };

            allChunks.set(leafId, leafChunk);
            sectionChunk.childIds.push(leafId);
            hierarchicalSection.chunks.push(leafChunk);
        }

        sections.push(hierarchicalSection);
    }

    // Step 4: Generate document summary
    const documentSummary = text.substring(0, 500); // Simplified - could use LLM

    console.log(`   Created ${allChunks.size} total chunks (${sections.length} sections)`);

    return {
        documentId,
        nodeId,
        summary: documentSummary,
        sections,
        allChunks
    };
}

/**
 * Given a matched chunk, retrieve its parent and siblings for expanded context
 */
export function getExpandedContext(
    chunk: HierarchicalChunk,
    hierarchy: HierarchicalDocument,
    includeParent: boolean = true,
    includeSiblings: boolean = true,
    maxSiblings: number = 2
): HierarchicalChunk[] {
    const result: HierarchicalChunk[] = [chunk];

    // Add parent context
    if (includeParent && chunk.parentId) {
        const parent = hierarchy.allChunks.get(chunk.parentId);
        if (parent) {
            result.unshift(parent);
        }
    }

    // Add sibling context
    if (includeSiblings) {
        const siblings = chunk.siblingIds
            .slice(0, maxSiblings)
            .map(id => hierarchy.allChunks.get(id))
            .filter((s): s is HierarchicalChunk => s !== undefined);
        result.push(...siblings);
    }

    return result;
}

/**
 * Check if hierarchical chunking should be used
 */
export function shouldUseHierarchy(textLength: number): boolean {
    // Only use for substantial documents
    if (textLength < 5000) return false;

    // Check env var
    return process.env.ENABLE_DOCUMENT_HIERARCHY === 'true';
}
