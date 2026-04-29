/**
 * Inngest functions for background processing
 *
 * These functions run in the background to process documents
 * and avoid blocking the main application
 */

import { inngest } from "./client";
import { createServiceRoleClient } from "@/lib/supabase/server";

// Document processing function
export const processDocument = inngest.createFunction(
  {
    id: "process-document",
    retries: 3, // Retry up to 3 times on failure
    concurrency: 2, // Process up to 2 documents concurrently
  },
  { event: "document/process" },
  async ({ event, step }) => {
    const { nodeId, fileUrl, fileName, fileType, userId, canvasId } =
      event.data;

    console.log(`Processing document: ${fileName} for node ${nodeId}`);

    try {
      // Step 1: Update status to processing
      await step.run("update-status-processing", async () => {
        const supabase = createServiceRoleClient();

        // Fetch current node_data to preserve existing fields (like fileUrl)
        const { data: currentNode } = await supabase
          .from("canvas_nodes")
          .select("node_data")
          .eq("id", nodeId)
          .single();

        // Update canvas node data to show processing status
        const { error: updateError } = await supabase
          .from("canvas_nodes")
          .update({
            node_data: {
              ...(currentNode?.node_data || {}),
              processingStatus: "processing",
              processingMessage: "Parsing document...",
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", nodeId)
          .eq("user_id", userId);

        if (updateError) {
          console.error("Failed to update processing status:", updateError);
        }
      });

      // Step 2: Call Next.js API to process document with streaming
      const result = await step.run("process-with-nextjs-api", async () => {
        const nextApiUrl =
          process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

        console.log(
          `Calling Next.js API at ${nextApiUrl}/api/process-document`
        );
        console.log(`Processing: ${fileName} (${fileType}) for node ${nodeId}`);

        try {
          // Use the regular endpoint for Inngest (not streaming)
          // The streaming endpoint is for frontend real-time updates
          const response = await fetch(`${nextApiUrl}/api/process-document`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              node_id: nodeId,
              file_url: fileUrl,
              file_name: fileName,
              file_type: fileType,
              user_id: userId,
              canvas_id: canvasId,
            }),
          });

          console.log(`Next.js API response status: ${response.status}`);

          if (!response.ok) {
            const errorText = await response.text();
            console.error(`Next.js API error response: ${errorText}`);
            throw new Error(
              `Next.js API error: ${response.status} - ${errorText}`
            );
          }

          const result = await response.json();
          console.log(`Next.js API processing result:`, result);
          return result;
        } catch (error) {
          console.error(`Next.js API request failed:`, error);
          throw error;
        }
      });

      // Step 3: Update status to completed
      await step.run("update-status-completed", async () => {
        const supabase = createServiceRoleClient();

        // Fetch current node_data again just in case
        const { data: currentNode } = await supabase
          .from("canvas_nodes")
          .select("node_data")
          .eq("id", nodeId)
          .single();

        const { error: completionError } = await supabase
          .from("canvas_nodes")
          .update({
            node_data: {
              ...(currentNode?.node_data || {}),
              processingStatus: "completed",
              processingMessage: `Document processed: ${result.chunks_created} chunks created`,
              chunksCreated: result.chunks_created,
              pagesProcessed: result.pages_processed,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", nodeId)
          .eq("user_id", userId);

        if (completionError) {
          console.error("Failed to update completion status:", completionError);
        }
      });

      // Step 4: Send completion event
      await step.sendEvent("document-processed", {
        name: "document/process.complete",
        data: {
          nodeId,
          userId,
          canvasId,
          success: true,
          chunksCreated: result.chunks_created,
          pagesProcessed: result.pages_processed,
        },
      });

      console.log(
        `Document processing completed successfully for node ${nodeId}`
      );
    } catch (error) {
      console.error(`Document processing failed for node ${nodeId}:`, error);

      // Update status to failed
      await step.run("update-status-failed", async () => {
        const supabase = createServiceRoleClient();

        const { error: failureError } = await supabase
          .from("canvas_nodes")
          .update({
            node_data: {
              processingStatus: "failed",
              processingMessage: `Processing failed: ${error instanceof Error ? error.message : "Unknown error"
                }`,
              errorMessage:
                error instanceof Error ? error.message : "Unknown error",
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", nodeId)
          .eq("user_id", userId);

        if (failureError) {
          console.error("Failed to update failure status:", failureError);
        }
      });

      // Send failure event
      await step.sendEvent("document-processing-failed", {
        name: "document/process.complete",
        data: {
          nodeId,
          userId,
          canvasId,
          success: false,
          errorMessage:
            error instanceof Error ? error.message : "Unknown error",
        },
      });

      throw error;
    }
  }
);

// Streaming document processing function for real-time updates
export const processDocumentStream = inngest.createFunction(
  {
    id: "process-document-stream",
    retries: 2, // Fewer retries for streaming
    concurrency: 1, // One at a time for better streaming experience
    // Note: Inngest dev mode doesn't enforce timeouts, production has 15min default
  },
  { event: "document/process.stream" },
  async ({ event, step }) => {
    const { nodeId, fileUrl, fileName, fileType, userId, canvasId } =
      event.data;

    console.log(
      `Starting streaming document processing: ${fileName} for node ${nodeId}`
    );

    try {
      // Step 1: Update status to processing
      await step.run("update-status-processing", async () => {
        const supabase = createServiceRoleClient();

        // CRITICAL: Fetch current node_data to preserve file information
        const { data: currentNode } = await supabase
          .from("canvas_nodes")
          .select("node_data")
          .eq("id", nodeId)
          .single();

        // Log what we're merging
        console.log(
          `📝 Current node_data for ${nodeId}:`,
          currentNode?.node_data
        );

        const { data: updateResult, error: updateError } = await supabase
          .from("canvas_nodes")
          .update({
            node_data: {
              ...(currentNode?.node_data || {}),
              processingStatus: "processing",
              processingMessage: "Starting document processing...",
              streamingMode: true,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", nodeId)
          .select();

        if (updateError) {
          console.error("Failed to update processing status:", updateError);
          throw new Error(
            `Failed to set processing status: ${updateError.message}`
          );
        } else if (!updateResult || updateResult.length === 0) {
          console.error(`❌ Update returned no rows for node ${nodeId}`);
          throw new Error(`Failed to update node ${nodeId} - node not found`);
        } else {
          console.log(`✅ Inngest: Set node ${nodeId} to processing`);
          console.log(`   Preserved data:`, updateResult[0].node_data);
          return { nodeId, status: "processing" };
        }
      });

      // Step 2: Process document with streaming updates
      const result = await step.run("process-with-streaming", async () => {
        const nextApiUrl =
          process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

        console.log(
          `Calling processing API at ${nextApiUrl}/api/process-document`
        );

        try {
          // FIXED: Only call the regular endpoint once
          // Previously was calling both stream AND regular, causing race conditions
          const regularResponse = await fetch(
            `${nextApiUrl}/api/process-document`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                node_id: nodeId,
                file_url: fileUrl,
                file_name: fileName,
                file_type: fileType,
                user_id: userId,
                canvas_id: canvasId,
              }),
            }
          );

          if (!regularResponse.ok) {
            const errorText = await regularResponse.text();
            throw new Error(
              `Processing API error: ${regularResponse.status} - ${errorText}`
            );
          }

          const result = await regularResponse.json();
          console.log(`Document processing result:`, result);
          return result;
        } catch (error) {
          console.error(`Document processing failed:`, error);
          throw error;
        }
      });

      // Step 3: Update status to completed (only if chunks were actually created)
      await step.run("update-status-completed", async () => {
        const supabase = createServiceRoleClient();

        // CRITICAL VALIDATION: Don't mark as completed if no chunks were created
        if (!result.chunks_created || result.chunks_created === 0) {
          console.error(
            `⚠️ Processing failed: No chunks created for node ${nodeId}`
          );

          const { data: currentNode } = await supabase
            .from("canvas_nodes")
            .select("node_data")
            .eq("id", nodeId)
            .single();

          const { error: failureError } = await supabase
            .from("canvas_nodes")
            .update({
              node_data: {
                ...(currentNode?.node_data || {}),
                processingStatus: "failed",
                processingMessage:
                  "Processing failed: No chunks created. The document may be corrupted or too large.",
                chunksCreated: 0,
                pagesProcessed: result.pages_processed || 0,
                streamingMode: false,
                error: "No embeddings generated",
              },
              updated_at: new Date().toISOString(),
            })
            .eq("id", nodeId);

          if (failureError) {
            console.error("Failed to update failure status:", failureError);
          }

          throw new Error(
            `Processing failed: No chunks created for node ${nodeId}`
          );
        }

        // Success path: chunks were created
        // CRITICAL: Merge with existing node_data instead of replacing
        const { data: currentNode } = await supabase
          .from("canvas_nodes")
          .select("node_data")
          .eq("id", nodeId)
          .single();

        console.log(
          `📝 Current node_data before completion update:`,
          currentNode?.node_data
        );

        const { data: updateResult, error: completionError } = await supabase
          .from("canvas_nodes")
          .update({
            node_data: {
              ...(currentNode?.node_data || {}),
              processingStatus: "completed",
              processingMessage: `Document processed: ${result.chunks_created} chunks created`,
              chunksCreated: result.chunks_created,
              pagesProcessed: result.pages_processed,
              streamingMode: false,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", nodeId)
          .select();

        if (completionError) {
          console.error("Failed to update completion status:", completionError);
          throw new Error(
            `Failed to update completion status: ${completionError.message}`
          );
        } else if (!updateResult || updateResult.length === 0) {
          console.error(`❌ Update returned no rows for node ${nodeId}`);
          throw new Error(`Failed to update node ${nodeId} - no rows affected`);
        } else {
          console.log(
            `✅ Inngest: Updated node ${nodeId} to completed (${result.chunks_created} chunks)`
          );
          console.log(`   Verified: ${updateResult.length} row(s) updated`);
          console.log(`   Final node_data:`, updateResult[0].node_data);
          return {
            nodeId,
            status: "completed",
            chunks: result.chunks_created,
            pages: result.pages_processed,
          };
        }
      });

      console.log(`Streaming document processing completed for node ${nodeId}`);
    } catch (error) {
      console.error(
        `Streaming document processing failed for node ${nodeId}:`,
        error
      );

      // Update status to failed
      await step.run("update-status-failed", async () => {
        const supabase = createServiceRoleClient();

        const { data: currentNode } = await supabase
          .from("canvas_nodes")
          .select("node_data")
          .eq("id", nodeId)
          .single();

        const { error: failureError } = await supabase
          .from("canvas_nodes")
          .update({
            node_data: {
              ...(currentNode?.node_data || {}),
              processingStatus: "failed",
              processingMessage: `Processing failed: ${error instanceof Error ? error.message : "Unknown error"
                }`,
              errorMessage:
                error instanceof Error ? error.message : "Unknown error",
              streamingMode: false,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", nodeId)
          .eq("user_id", userId);

        if (failureError) {
          console.error("Failed to update failure status:", failureError);
        }
      });

      throw error;
    }
  }
);

import {
  generateNodeEmbedding,
  batchGenerateEmbeddings,
  updateCommunities,
  reindexCanvas
} from "./graph-functions";

// Export all functions
export const functions = [
  processDocument,
  processDocumentStream,
  generateNodeEmbedding,
  batchGenerateEmbeddings,
  updateCommunities,
  reindexCanvas
];
