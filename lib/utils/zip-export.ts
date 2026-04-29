import JSZip from "jszip";
import { saveAs } from "file-saver";
import type { ReactFlowInstance, Node } from "reactflow";
import { exportCanvas } from "./canvas-export";

/**
 * Export canvas to ZIP file containing:
 * - assets/ (folder with all uploaded files)
 * - nodes/ (folder with JSONs for each node type)
 * - [CanvasName].json (complete canvas data)
 */
export async function exportCanvasToZip(
  reactFlowInstance: ReactFlowInstance,
  canvasId: string,
  canvasName: string
) {
  const zip = new JSZip();
  const assetsFolder = zip.folder("assets");
  const nodesFolder = zip.folder("nodes");

  // 1. Get full canvas export data
  const canvasData = await exportCanvas(reactFlowInstance, canvasId);

  // 2. Add main canvas JSON
  const safeCanvasName = canvasName.replace(/[^a-z0-9]/gi, "_").toLowerCase();
  zip.file(`${safeCanvasName}.json`, JSON.stringify(canvasData, null, 2));

  // 3. Categorize nodes and create separate JSONs
  const nodesByType: Record<string, Node[]> = {};
  canvasData.nodes.forEach((node) => {
    const type = node.type || "unknown";
    if (!nodesByType[type]) {
      nodesByType[type] = [];
    }
    nodesByType[type].push(node);
  });

  // Add node type JSONs to nodes folder
  Object.entries(nodesByType).forEach(([type, nodes]) => {
    nodesFolder?.file(`${type}_nodes.json`, JSON.stringify(nodes, null, 2));
  });

  // 4. Fetch and add assets
  // Find all file/upload nodes with URLs
  const fileNodes = canvasData.nodes.filter(
    (n) =>
      (n.type === "file" || n.type === "upload" || n.type === "image") &&
      n.data?.fileUrl
  );

  const downloadPromises = fileNodes.map(async (node) => {
    const fileUrl = node.data.fileUrl as string;
    const fileName = (node.data.fileName as string) || `file-${node.id}`;

    try {
      // Fetch the file content
      const response = await fetch(fileUrl);
      if (!response.ok) throw new Error(`Failed to fetch ${fileUrl}`);

      const blob = await response.blob();

      // Add to assets folder
      // Use node ID prefix to prevent name collisions
      assetsFolder?.file(`${node.id}_${fileName}`, blob);
    } catch (error) {
      console.error(`Failed to download asset for node ${node.id}:`, error);
      // We continue even if one file fails
    }
  });

  await Promise.all(downloadPromises);

  // 5. Generate and download ZIP
  const content = await zip.generateAsync({ type: "blob" });
  saveAs(content, `${safeCanvasName}_export.zip`);
}
