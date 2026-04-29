/**
 * Client-side service for triggering node embedding generation
 * 
 * This service provides a simple interface to trigger embedding generation
 * for non-file nodes (text, note, prompt, screenshot, canvas).
 * 
 * Embeddings enable these nodes to participate in hybrid search
 * for RAG context retrieval.
 */

// Debounce timers for each node
const debounceTimers: Map<string, NodeJS.Timeout> = new Map();

// Default debounce delay (2 seconds after typing stops)
const DEBOUNCE_DELAY = 2000;

/**
 * Trigger embedding generation for a node (debounced)
 * 
 * @param nodeId - The node ID to generate embeddings for
 * @param options - Optional configuration
 */
export async function triggerNodeEmbedding(
    nodeId: string,
    options: {
        content?: string;
        force?: boolean;
        immediate?: boolean;
        debounceMs?: number;
    } = {}
): Promise<void> {
    const { content, force = false, immediate = false, debounceMs = DEBOUNCE_DELAY } = options;

    // Clear existing debounce timer for this node
    const existingTimer = debounceTimers.get(nodeId);
    if (existingTimer) {
        clearTimeout(existingTimer);
    }

    const doGenerate = async () => {
        try {
            const response = await fetch('/api/nodes/embed-content', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    nodeId,
                    content,
                    force,
                }),
            });

            if (!response.ok) {
                const error = await response.json();
                console.warn(`Embedding generation failed for node ${nodeId}:`, error);
            } else {
                const result = await response.json();
                if (!result.skipped) {
                    console.log(`✅ Embedding generated for node ${nodeId}`);
                }
            }
        } catch (err) {
            console.error(`Failed to trigger embedding for node ${nodeId}:`, err);
        } finally {
            debounceTimers.delete(nodeId);
        }
    };

    if (immediate) {
        await doGenerate();
    } else {
        // Set new debounce timer
        const timer = setTimeout(doGenerate, debounceMs);
        debounceTimers.set(nodeId, timer);
    }
}

/**
 * Trigger batch embedding generation for multiple nodes
 * 
 * @param nodeIds - Array of node IDs
 * @param force - Force re-generation even if embeddings exist
 */
export async function triggerBatchNodeEmbeddings(
    nodeIds: string[],
    force: boolean = false
): Promise<{ success: boolean; results: Array<{ nodeId: string; success: boolean; error?: string }> }> {
    try {
        const response = await fetch('/api/nodes/embed-content', {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                nodeIds,
                force,
            }),
        });

        if (!response.ok) {
            throw new Error(`Batch embedding failed: ${response.statusText}`);
        }

        return await response.json();
    } catch (err) {
        console.error('Failed to trigger batch embeddings:', err);
        return {
            success: false,
            results: nodeIds.map(nodeId => ({
                nodeId,
                success: false,
                error: err instanceof Error ? err.message : 'Unknown error',
            })),
        };
    }
}

/**
 * Cancel pending embedding generation for a node
 */
export function cancelPendingEmbedding(nodeId: string): void {
    const timer = debounceTimers.get(nodeId);
    if (timer) {
        clearTimeout(timer);
        debounceTimers.delete(nodeId);
    }
}

/**
 * Check if a node type supports embedding generation
 */
export function isEmbeddableNodeType(nodeType: string): boolean {
    return ['text', 'note', 'prompt', 'screenshot', 'canvas', 'canvas-link'].includes(nodeType);
}
