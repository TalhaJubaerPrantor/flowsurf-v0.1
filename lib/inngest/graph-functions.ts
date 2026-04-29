/**
 * Inngest functions for graph context background processing
 * 
 * Handles embedding generation, community detection, and graph maintenance
 */

import { inngest } from "./client";
// import { createServiceRoleClient } from "@/lib/supabase/server";
// import { getGraphIndexingService } from "@/lib/services/graph-indexing-service";
// import { getGraphCommunityService } from "@/lib/services/graph-community-service";

// 1. Generate embedding for a single node
export const generateNodeEmbedding = inngest.createFunction(
    {
        id: "graph-generate-node-embedding",
        retries: 3,
        concurrency: 5, // Process up to 5 nodes concurrently
    },
    { event: "graph/node.embedding.generate" },
    async ({ event: _event, step: _step }) => {
        // Disabled: Graph services removed
        return { success: true, status: "disabled" };
        /*
                const { nodeId, force } = event.data;
        
                console.log(`Processing embedding for node ${nodeId} (force=${force})`);
        
                try {
                    // Step 1: Generate and store embedding
                    const result = await step.run("generate-embedding", async () => {
                        const indexingService = getGraphIndexingService();
        
                        // This method handles text extraction, embedding generation, and storage
                        // It also handles positional encoding
                        // force=false means skip if embedding exists (idempotent)
                        const result = await indexingService.processNode(nodeId, force);
                        return result;
                    });
        
                    console.log(`✅ Embedding generated for node ${nodeId}`);
                    return { success: true, nodeId, ...result };
                } catch (error) {
                    console.error(`❌ Failed to generate embedding for node ${nodeId}:`, error);
                    throw error;
                }
        */
    }
);

// 2. Batch generate embeddings for a canvas
export const batchGenerateEmbeddings = inngest.createFunction(
    {
        id: "graph-batch-generate-embeddings",
        retries: 2,
        concurrency: 1, // One batch job per canvas at a time
    },
    { event: "graph/batch.embeddings.generate" },
    async ({ event: _event, step: _step }) => {
        // Disabled: Graph services removed
        return { success: true, status: "disabled" };
        /*
                const { canvasId, force } = event.data;
                // ... (previous code)
        */
    }
);

// 3. Update communities (connected components)
export const updateCommunities = inngest.createFunction(
    {
        id: "graph-update-communities",
        retries: 3,
        // Debounce to avoid running too frequently during rapid edits
        debounce: {
            key: "event.data.canvasId",
            period: "5s"
        }
    },
    { event: "graph/communities.update" },
    async ({ event: _event, step: _step }) => {
        // Disabled: Graph services removed
        return { success: true, status: "disabled" };
        /*
                const { canvasId, edgeId, reason } = event.data;
                // ... (previous code)
        */
    }
);

// 4. Reindex entire canvas
export const reindexCanvas = inngest.createFunction(
    {
        id: "graph-reindex-canvas",
        retries: 1,
    },
    { event: "graph/canvas.reindex" },
    async ({ event: _event, step: _step }) => {
        // Disabled: Graph services removed
        return { success: true, status: "disabled" };
        /*
                const { canvasId, userId } = event.data;
                // ... (previous code)
        */
    }
);
