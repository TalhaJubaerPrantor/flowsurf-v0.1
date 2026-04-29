import { useCallback } from "react";
import { useReactFlow, type Node, type Edge } from "reactflow";
import { nanoid } from "nanoid";

interface UseChildNodeCreatorProps {
  nodeId: string;
  canvasId?: string;
  userId?: string;
  sourceLabel?: string;
  sourceHandle?: string;
  targetHandle?: string;
}

export function useChildNodeCreator({
  nodeId,
  canvasId,
  userId,
  sourceLabel = "document",
  sourceHandle = "connection",
  targetHandle = "connection-top", // Default to top input
}: UseChildNodeCreatorProps) {
  const reactFlowInstance = useReactFlow();

  const createChildChat = useCallback(
    (textToUse: string) => {
      if (!textToUse || !canvasId || !userId) {
        console.warn("Missing required data for child node creation", {
          textToUse,
          canvasId,
          userId,
        });
        return;
      }

      const childNodeId = nanoid();

      // Get current node position
      const currentNode = reactFlowInstance.getNode(nodeId);
      if (!currentNode) {
        console.error("Could not find current node");
        return;
      }

      // Calculate child position (offset right and down from parent)
      const offsetX = (currentNode.width || 700) + 150;
      const offsetY = 50;
      const childPosition = {
        x: currentNode.position.x + offsetX,
        y: currentNode.position.y + offsetY,
      };

      // Truncated label calculation available if needed later
      void (sourceLabel.length > 25
        ? sourceLabel.substring(0, 25) + "..."
        : sourceLabel);

      // Create child ChatNode with selected text as initial context
      const childNode: Node = {
        id: childNodeId,
        type: "chat",
        data: {
          label: `Chat with Selected`,
          canvasId,
          userId,
          nodeType: "chat",
          parentNodeId: nodeId,
          parentFileName: sourceLabel,
          initialContext: textToUse,
          messages: [],
        },
        position: childPosition,
        connectable: true,
      };

      // Create dotted edge to indicate child/contextual relationship
      const childEdge: Edge = {
        id: `e-${nodeId}-${childNodeId}`,
        source: nodeId,
        target: childNodeId,
        sourceHandle: sourceHandle,
        targetHandle: targetHandle,
        type: "default",
        style: {
          strokeDasharray: "5,5", // Dotted line pattern
          stroke: "#94a3b8", // Lighter slate color
          strokeWidth: 2,
        },
        data: {
          relationship: "child",
          contextual: true,
        },
      };

      console.log("📝 Creating child chat node from selection", {
        parentId: nodeId,
        childId: childNodeId,
        selectedText: textToUse.substring(0, 50) + "...",
        position: childPosition,
      });

      // Dispatch node creation event
      window.dispatchEvent(
        new CustomEvent("createNode", {
          detail: {
            node: childNode,
            forceSave: false,
          },
        })
      );

      // Dispatch edge creation event with small delay to ensure node is added first
      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent("createEdge", {
            detail: {
              edge: childEdge,
              forceSave: true,
            },
          })
        );
      }, 100);

      // Clear selection
      window.getSelection()?.removeAllRanges();
    },
    [nodeId, canvasId, userId, sourceLabel, reactFlowInstance]
  );

  return { createChildChat };
}
