import JSZip from "jszip";
import type { CanvasExport } from "@/lib/types/canvas-sharing";
import { createClient } from "@/lib/supabase/client";
import { nanoid } from "nanoid";

interface ImportResult {
  success: boolean;
  canvasData?: CanvasExport;
  error?: string;
}

/**
 * Import canvas from ZIP file
 * - Unzips file
 * - Uploads assets to Supabase Storage
 * - Updates file URLs in node data
 * - Returns canvas data for React Flow to load
 */
export async function importCanvasFromZip(
  file: File,
  userId: string,
  canvasId: string
): Promise<ImportResult> {
  try {
    // Handle JSON files directly
    if (file.name.endsWith(".json") || file.type === "application/json") {
      const text = await file.text();
      try {
        const parsed = JSON.parse(text);

        // Handle array of nodes (e.g. chat_nodes.json)
        if (Array.isArray(parsed)) {
          // Validate that items look like nodes (basic check)
          const isValidNodes = parsed.every((item) => item.id && item.position);
          if (!isValidNodes) {
            return {
              success: false,
              error: "Invalid JSON: Array does not contain valid nodes",
            };
          }

          return {
            success: true,
            canvasData: {
              nodes: parsed,
              edges: [], // Single node files don't contain edges
              viewport: { x: 0, y: 0, zoom: 1 },
              metadata: {
                version: "1.0.0",
                exportedAt: new Date().toISOString(),
                canvasId: "imported-nodes",
              },
            },
          };
        }

        const canvasData = parsed as CanvasExport;
        // Basic validation
        if (!canvasData.nodes || !Array.isArray(canvasData.nodes)) {
          return { success: false, error: "Invalid JSON: Missing nodes array" };
        }
        return { success: true, canvasData };
      } catch {
        return { success: false, error: "Invalid JSON file" };
      }
    }

    const zip = await JSZip.loadAsync(file);
    const supabase = createClient();

    // 1. Find the main canvas JSON file
    // It should be at the root level
    const jsonFiles = Object.keys(zip.files).filter(
      (name) =>
        name.endsWith(".json") &&
        !name.includes("/") &&
        !name.startsWith("nodes/")
    );

    if (jsonFiles.length === 0) {
      return { success: false, error: "No canvas JSON found in ZIP" };
    }

    // Use the first JSON found as the main canvas file
    const mainJsonContent = await zip.file(jsonFiles[0])?.async("string");
    if (!mainJsonContent) {
      return { success: false, error: "Failed to read canvas JSON" };
    }

    const canvasData = JSON.parse(mainJsonContent) as CanvasExport;

    // 2. Process assets
    const assetsFolder = zip.folder("assets");
    if (assetsFolder) {
      const assetUploadPromises: Promise<void>[] = [];

      // Map old file URLs/Names to new Storage paths
      // We'll update the nodes as we go

      // Iterate through nodes to find which ones need assets
      canvasData.nodes.forEach((node) => {
        if (
          (node.type === "file" ||
            node.type === "upload" ||
            node.type === "image") &&
          node.data?.fileUrl
        ) {
          const originalFileName = node.data.fileName as string;
          const nodeId = node.id;

          // Construct the expected zip path: assets/{nodeId}_{fileName}
          // We used this naming convention in export
          const zipAssetPath = `${nodeId}_${originalFileName}`;
          const assetFile = assetsFolder.file(zipAssetPath);

          if (assetFile) {
            const uploadPromise = async () => {
              try {
                const blob = await assetFile.async("blob");
                const fileExt = originalFileName.split(".").pop();
                const newFileName = `${nanoid()}.${fileExt}`;
                const storagePath = `${userId}/${canvasId}/${node.id}/${newFileName}`;

                // Upload to Supabase
                const { error } = await supabase.storage
                  .from("canvas-files")
                  .upload(storagePath, blob, {
                    cacheControl: "3600",
                    upsert: true,
                  });

                if (error) throw error;

                // Get public URL
                const {
                  data: { publicUrl },
                } = supabase.storage
                  .from("canvas-files")
                  .getPublicUrl(storagePath);

                // Update node data with new URL
                node.data = {
                  ...node.data,
                  fileUrl: publicUrl,
                  // Keep original filename or update? Let's keep original for display
                  // But maybe update internal reference if needed
                };
              } catch (err) {
                console.error(
                  `Failed to upload asset for node ${node.id}:`,
                  err
                );
              }
            };
            assetUploadPromises.push(uploadPromise());
          }
        }
      });

      await Promise.all(assetUploadPromises);
    }

    return { success: true, canvasData };
  } catch (error) {
    console.error("Import failed:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Unknown error during import",
    };
  }
}
