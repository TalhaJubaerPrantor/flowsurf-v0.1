/**
 * Node Expansion Overlays
 * 
 * Provides full-screen and half-screen expansion overlays for nodes
 * - Full-screen: Single node covers entire viewport
 * - Half-screen: Up to 2 nodes in 50/50 split (focus mode)
 * - Renders actual node interface for real-time interaction
 */

"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useFocusModeStore } from "@/lib/stores/focus-mode-store";
import { useNodes } from "reactflow";
import { SmartFullscreenNodeOverlay, SmartSplitScreenNodePanel } from "./SmartResponsiveNodeRenderer";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface NodeExpansionOverlaysProps {
  // children prop removed as it's not used
}

export function NodeExpansionOverlays(_props: NodeExpansionOverlaysProps) {
  const expandedNodes = useFocusModeStore((state) => state.expandedNodes);
  const collapseNode = useFocusModeStore((state) => state.collapseNode);
  const nodes = useNodes();

  // Handle ESC key to close overlays
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expandedNodes.length > 0) {
        // Close the most recently expanded node
        const lastNode = expandedNodes[expandedNodes.length - 1];
        collapseNode(lastNode.nodeId);
      }
    };

    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [expandedNodes, collapseNode]);

  if (typeof window === 'undefined') return null;

  return createPortal(
    <>
      {expandedNodes.map((expandedNode) => {
        const node = nodes.find((n) => n.id === expandedNode.nodeId);
        if (!node) return null;

        if (expandedNode.mode === 'full') {
          return (
            <SmartFullscreenNodeOverlay
              key={expandedNode.nodeId}
              node={node}
              onClose={() => collapseNode(expandedNode.nodeId)}
            />
          );
        } else if (expandedNode.mode === 'half') {
          return (
            <SmartSplitScreenNodePanel
              key={expandedNode.nodeId}
              node={node}
              position={expandedNode.position!}
              onClose={() => collapseNode(expandedNode.nodeId)}
            />
          );
        }
        return null;
      })}
    </>,
    document.body
  );
}
