"use server";

import { createClient } from "@/lib/supabase/server";
import type { Node } from "reactflow";

export async function getCanvasContext(canvasId: string) {
  const supabase = await createClient();

  try {
    const { data: canvas, error } = await supabase
      .from("canvases")
      .select("content, title")
      .eq("id", canvasId)
      .single();

    if (error || !canvas) {
      console.error("Error fetching canvas context:", error);
      return { content: "", nodeCount: 0, title: "" };
    }

    const content =
      typeof canvas.content === "string"
        ? JSON.parse(canvas.content)
        : canvas.content;

    const nodes = (content.nodes || []) as Node[];

    // Aggregate text content from all nodes
    const contextParts = nodes
      .map((node) => {
        const data = node.data as Record<string, any>;
        let text = "";

        // Extract text based on node type
        if (node.type === "text" || node.type === "note") {
          text = data.text || data.content || "";
        } else if (node.type === "file" || node.type === "upload") {
          text = data.processedContent || data.fileContent || "";
        } else if (node.type === "chat") {
          // For chat, we might want the last response or summary
          // For now, let's skip chat history to avoid noise, or maybe just take the prompt
          text = "";
        }

        if (text) {
          return `[Node: ${data.label || node.type}]\n${text}`;
        }
        return null;
      })
      .filter(Boolean);

    return {
      content: contextParts.join("\n\n"),
      nodeCount: nodes.length,
      title: canvas.title || "Untitled Canvas",
    };
  } catch (error) {
    console.error("Error in getCanvasContext:", error);
    return { content: "", nodeCount: 0, title: "" };
  }
}
