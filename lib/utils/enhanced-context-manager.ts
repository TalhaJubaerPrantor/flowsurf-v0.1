/**
 * Enhanced Context Manager - Universal context sharing system
 *
 * This system automatically manages context sharing between all node types,
 * providing real-time updates and extensible architecture for future nodes.
 */

import { Node, Edge } from "reactflow";
import {
  NodeContext,
  RankedNodeContext,
  aggregateContext,
  formatContextsForPrompt,
} from "./context-aggregator";
import * as React from "react";

/**
 * Context sharing configuration for a node type
 */
export interface NodeContextConfig {
  /** Whether this node type can receive context from other nodes */
  canReceiveContext: boolean;
  /** Whether this node type can provide context to other nodes */
  canProvideContext: boolean;
  /** Custom context extraction function (optional) */
  extractContext?: (node: Node) => string;
  /** Custom context formatting function (optional) */
  formatContext?: (contexts: NodeContext[]) => string;
  /** Priority weight for this node type (higher = more important) */
  priority: number;
}

/**
 * Universal context sharing manager
 */
export class EnhancedContextManager {
  private nodeConfigs: Map<string, NodeContextConfig> = new Map();
  private contextCache: Map<string, RankedNodeContext[]> = new Map();
  private listeners: Set<
    (nodeId: string, contexts: RankedNodeContext[]) => void
  > = new Set();

  constructor() {
    this.initializeDefaultConfigs();
  }

  /**
   * Initialize default configurations for all node types
   */
  private initializeDefaultConfigs() {
    const defaultConfigs: Record<string, NodeContextConfig> = {
      // AI-powered nodes that benefit from context
      chat: {
        canReceiveContext: true,
        canProvideContext: true,
        priority: 8,
      },
      prompt: {
        canReceiveContext: true,
        canProvideContext: true,
        priority: 7,
      },

      // Data source nodes that provide context
      file: {
        canReceiveContext: false,
        canProvideContext: true,
        priority: 10,
      },
      upload: {
        canReceiveContext: false,
        canProvideContext: true,
        priority: 9,
      },
      note: {
        canReceiveContext: false,
        canProvideContext: true,
        priority: 6,
      },
      canvas: {
        canReceiveContext: false,
        canProvideContext: true,
        priority: 10,
        extractContext: (node: Node) => {
          const data = node.data as Record<string, any>;
          return data.contextContent || "";
        },
      },

      // Utility nodes
      default: {
        canReceiveContext: true,
        canProvideContext: false,
        priority: 3,
      },
      input: {
        canReceiveContext: false,
        canProvideContext: false,
        priority: 2,
      },
      output: {
        canReceiveContext: true,
        canProvideContext: false,
        priority: 2,
      },
    };

    // Register all default configurations
    Object.entries(defaultConfigs).forEach(([nodeType, config]) => {
      this.registerNodeType(nodeType, config);
    });
  }

  /**
   * Register a new node type with its context configuration
   * This allows the system to automatically handle future node types
   */
  public registerNodeType(nodeType: string, config: NodeContextConfig) {
    this.nodeConfigs.set(nodeType, config);
    console.log(`✅ Registered node type: ${nodeType}`, config);
  }

  /**
   * Update context for all nodes in the canvas
   * This is the main method that should be called when nodes or edges change
   */
  public updateAllContexts(nodes: Node[], edges: Edge[]) {
    console.log("🔄 Updating contexts for all nodes...");

    // Clear cache
    this.contextCache.clear();

    // Update contexts for each node that can receive context
    nodes.forEach((node) => {
      const config = this.nodeConfigs.get(node.type || "default");
      if (config?.canReceiveContext) {
        this.updateNodeContext(node.id, nodes, edges);
      }
    });

    console.log("✅ Context update complete");
  }

  /**
   * Update context for a specific node
   */
  private updateNodeContext(nodeId: string, nodes: Node[], edges: Edge[]) {
    try {
      const contexts = aggregateContext(nodes, edges, nodeId);
      this.contextCache.set(nodeId, contexts);

      // Notify listeners
      this.listeners.forEach((listener) => {
        listener(nodeId, contexts);
      });

      console.log(
        `📊 Updated context for ${nodeId}: ${contexts.length} sources`
      );
    } catch (error) {
      console.error(`❌ Error updating context for ${nodeId}:`, error);
    }
  }

  /**
   * Get context for a specific node
   */
  public getNodeContext(nodeId: string): RankedNodeContext[] {
    return this.contextCache.get(nodeId) || [];
  }

  /**
   * Get formatted context string for a node (ready for AI prompts)
   */
  public getFormattedContext(
    nodeId: string,
    maxLength: number = 10000
  ): string {
    const contexts = this.getNodeContext(nodeId);
    if (contexts.length === 0) return "";

    return formatContextsForPrompt(contexts, maxLength);
  }

  /**
   * Subscribe to context updates
   */
  public onContextUpdate(
    listener: (nodeId: string, contexts: RankedNodeContext[]) => void
  ) {
    this.listeners.add(listener);

    // Return unsubscribe function
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Get context summary for a node
   */
  public getContextSummary(nodeId: string): string {
    const contexts = this.getNodeContext(nodeId);
    if (contexts.length === 0) {
      return "No connected context";
    }

    const typeCounts: Record<string, number> = {};
    contexts.forEach((ctx) => {
      typeCounts[ctx.nodeType] = (typeCounts[ctx.nodeType] || 0) + 1;
    });

    const summary = Object.entries(typeCounts)
      .map(([type, count]) => `${count} ${type}`)
      .join(", ");

    return `Connected to: ${summary} (${contexts.length} sources)`;
  }

  /**
   * Check if a node type can receive context
   */
  public canReceiveContext(nodeType: string): boolean {
    return this.nodeConfigs.get(nodeType)?.canReceiveContext || false;
  }

  /**
   * Check if a node type can provide context
   */
  public canProvideContext(nodeType: string): boolean {
    return this.nodeConfigs.get(nodeType)?.canProvideContext || false;
  }

  /**
   * Get all registered node types
   */
  public getRegisteredNodeTypes(): string[] {
    return Array.from(this.nodeConfigs.keys());
  }

  /**
   * Clear all cached contexts
   */
  public clearCache() {
    this.contextCache.clear();
    console.log("🧹 Context cache cleared");
  }
}

/**
 * Global context manager instance
 */
export const globalContextManager = new EnhancedContextManager();

/**
 * React hook for using context in components
 */
export function useNodeContext(nodeId: string, nodeType: string) {
  const [contexts, setContexts] = React.useState<RankedNodeContext[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);

  React.useEffect(() => {
    // Check if this node type can receive context
    if (!globalContextManager.canReceiveContext(nodeType)) {
      return;
    }

    // Subscribe to context updates
    const unsubscribe = globalContextManager.onContextUpdate(
      (updatedNodeId, updatedContexts) => {
        if (updatedNodeId === nodeId) {
          setContexts(updatedContexts);
          setIsLoading(false);
        }
      }
    );

    // Get initial context
    const initialContexts = globalContextManager.getNodeContext(nodeId);
    setContexts(initialContexts);

    return unsubscribe;
  }, [nodeId, nodeType]);

  const refreshContext = React.useCallback(() => {
    setIsLoading(true);
    // Context will be updated via the subscription
  }, []);

  return {
    contexts,
    isLoading,
    refreshContext,
    canReceiveContext: globalContextManager.canReceiveContext(nodeType),
    summary: globalContextManager.getContextSummary(nodeId),
    formattedContext: globalContextManager.getFormattedContext(nodeId),
  };
}
