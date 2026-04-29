/**
 * CANVAS NODES ACTIONS - Sync React Flow nodes to relational database
 *
 * Key Responsibilities:
 * - Sync nodes from React Flow to canvas_nodes table
 * - Sync edges from React Flow to canvas_edges table
 * - Maintain data consistency between JSONB and relational storage
 * - Provide query functions for analytics and debugging
 *
 * Storage Strategy:
 * - Dual storage: canvases.content (JSONB) for React Flow state
 * - Relational: canvas_nodes/canvas_edges for queries, analytics, integrity
 *
 * Dependencies: Supabase, React Flow types
 * Used by: CanvasEditor auto-save
 */

'use server';

import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import type { Node, Edge } from 'reactflow';

/**
 * Sync nodes to the relational database
 * Called after canvas save to maintain normalized data
 *
 * @param canvasId - Canvas UUID
 * @param nodes - React Flow nodes array
 */
export async function syncNodesToDatabase(canvasId: string, nodes: Node[]) {
  // Get current user with regular client
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error('User not authenticated');
  }

  // Debug: Log the user ID being used
  console.log('Sync nodes - Using user ID:', user.id);

  // SECURITY: Verify user owns the canvas before allowing writes
  const { data: canvas, error: canvasError } = await supabase
    .from('canvases')
    .select('user_id')
    .eq('id', canvasId)
    .single();

  if (canvasError || !canvas) {
    console.warn(`⚠️ Canvas lookup failed for ${canvasId} (User: ${user.id})`);
    // We return silently or throw depending on desired UX. Throwing is safer.
    throw new Error('Canvas not found');
  }

  if (canvas.user_id !== user.id) {
    console.warn(
      `⚠️ IDOR Prevention: User ${user.id} attempted to write to canvas ${canvasId} owned by ${canvas.user_id}`
    );
    throw new Error('Unauthorized: You do not have permission to modify this canvas');
  }

  // Use service role client to bypass RLS for server-side operations
  const serviceSupabase = createServiceRoleClient();

  // Ensure user has a profile (should be created by trigger, but just in case)
  const { error: profileError } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .single();

  if (profileError && profileError.code === 'PGRST116') {
    // Profile doesn't exist, create it
    const { error: createError } = await supabase.from('profiles').insert({
      id: user.id,
      email: user.email || '',
      full_name: user.user_metadata?.full_name || 'User',
    });

    if (createError) {
      console.error('Failed to create profile:', createError);
      throw new Error('Failed to create user profile');
    }
  } else if (profileError) {
    console.error('Error checking profile:', profileError);
    throw new Error('Failed to verify user profile');
  }

  try {
    // 1. Fetch existing nodes first to preserve server-side fields (like visionText)
    const nodeIds = nodes.map(n => n.id);
    let existingNodesMap = new Map();

    if (nodeIds.length > 0) {
      const { data: existingNodes } = await serviceSupabase
        .from('canvas_nodes')
        .select('id, node_data, node_type')
        .in('id', nodeIds);

      if (existingNodes) {
        existingNodesMap = new Map(existingNodes.map(n => [n.id, n]));
      }
    }

    // 2. Prepare nodes for upsert with merged data
    const nodesToUpsert = nodes.map((node) => {
      const existingNode = existingNodesMap.get(node.id);
      let finalNodeData = node.data || {};

      // Preserve server-side generated fields if they exist in DB but not in client payload
      if (existingNode && existingNode.node_data) {
        const preservedFields = [
          'visionText',
          'visionExtractedAt',
          'visionProcessingTime',
          'visionMetadata',
          'ocrText',           // Keep for backward compatibility
          'ocrExtractedAt',
          'ocrMetadata'
        ];

        // Check if we need to merge
        const existingData = existingNode.node_data as any;
        const incomingData = node.data as any || {};
        let hasMerge = false;

        preservedFields.forEach(field => {
          // If DB has it, but incoming doesn't (or is undefined), keep the DB version
          if (existingData[field] && !incomingData[field]) {
            finalNodeData = { ...finalNodeData, [field]: existingData[field] };
            hasMerge = true;
          }
        });

        if (hasMerge) {
          // console.log(`🛡️ Preserved vision data for node ${node.id}`);
        }
      }

      return {
        id: node.id,
        canvas_id: canvasId,
        user_id: user.id, // This should match profiles.id
        node_type: node.type || 'default',
        label: (node.data?.label as string) || null,
        position_x: node.position.x,
        position_y: node.position.y,
        node_data: finalNodeData,
        // File-specific fields
        file_url: (node.data?.fileUrl as string) || null,
        file_name: (node.data?.fileName as string) || null,
        file_type: (node.data?.fileType as string) || null,
        file_size: (node.data?.fileSize as number) || null,
      };
    });

    if (nodesToUpsert.length > 0) {
      const { error: upsertError } = await serviceSupabase
        .from('canvas_nodes')
        .upsert(nodesToUpsert, {
          onConflict: 'id',
          ignoreDuplicates: false,
        });

      if (upsertError) {
        console.error('Error syncing nodes:', upsertError);
        throw upsertError;
      }
    }

    console.log(`Synced ${nodesToUpsert.length} nodes to database for canvas ${canvasId}`);

    // AUTO-GENERATE EMBEDDINGS: Trigger background embedding generation for content nodes
    // This ensures nodes have embeddings for graph-based RAG to work properly
    /*
    const { triggerNodeEmbeddingGeneration } = await import('@/lib/inngest/client');

    // Filter to only content-bearing nodes (notes, chat, files)
    const contentNodeTypes = ['note', 'chat', 'default'];

    // Candidates for embedding (exclude files as they are processed separately)
    const candidatesForEmbedding = nodesToUpsert.filter(
      (node) => contentNodeTypes.includes(node.node_type) && node.node_type !== 'file'
    );

    // Check availability of existing nodes to detect content changes and avoid redundant embedding costs
    let nodesToTrigger: typeof candidatesForEmbedding = [];

    if (candidatesForEmbedding.length > 0) {
      // Fetch existing nodes to compare content
      const { data: existingNodes } = await serviceSupabase
        .from('canvas_nodes')
        .select('id, node_data, node_type')
        .in(
          'id',
          candidatesForEmbedding.map((n) => n.id)
        );

      const existingNodesMap = new Map(existingNodes?.map((n) => [n.id, n]) || []);

      // Filter candidates: Keep only if content changed or new node
      nodesToTrigger = candidatesForEmbedding.filter((newNode) => {
        const existingNode = existingNodesMap.get(newNode.id);

        // New node? Trigger.
        if (!existingNode) return true;

        const oldData = (existingNode.node_data as any) || {};
        const newData = (newNode.node_data as any) || {};

        // Content comparison logic based on type
        try {
          if (newNode.node_type === 'chat') {
            // Compare messages array (most expensive part)
            const oldMessages = JSON.stringify(oldData.messages || []);
            const newMessages = JSON.stringify(newData.messages || []);
            return oldMessages !== newMessages;
          } else if (newNode.node_type === 'note') {
            // Compare content and label
            return oldData.content !== newData.content || oldData.label !== newData.label;
          } else {
            // Default/Generic: Compare label/description/text
            return (
              oldData.label !== newData.label ||
              oldData.text !== newData.text ||
              oldData.description !== newData.description
            );
          }
        } catch (e) {
          // If comparison fails, err on side of caution and trigger
          console.warn('Error comparing node content, triggering embedding:', e);
          return true;
        }
      });

      const skippedCount = candidatesForEmbedding.length - nodesToTrigger.length;
      if (skippedCount > 0) {
        console.log(`⏩ Skipped embedding generation for ${skippedCount} unchanged nodes`);
      }
    }

    // Trigger embedding generation for each CHANGED node
    for (const node of nodesToTrigger) {
      try {
        await triggerNodeEmbeddingGeneration(node.id, user.id, canvasId, false);
        console.log(`🎯 Triggered embedding generation for node ${node.id} (${node.node_type})`);
      } catch (embeddingError) {
        // Don't fail the sync if embedding generation fails
        console.warn(`⚠️ Failed to trigger embedding for node ${node.id}:`, embeddingError);
      }
    }

    if (nodesToTrigger.length > 0) {
      console.log(`🚀 Triggered embedding generation for ${nodesToTrigger.length} changed nodes`);
    }
    */
    console.log('🚫 Embedding generation disabled by user request');
  } catch (error) {
    console.error('Error in syncNodesToDatabase:', error);
    throw error;
  }
}

/**
 * Sync edges to the relational database
 * Called after canvas save to maintain normalized data
 *
 * @param canvasId - Canvas UUID
 * @param edges - React Flow edges array
 */
export async function syncEdgesToDatabase(canvasId: string, edges: Edge[], userId?: string) {
  let actualUserId = userId;

  // If no userId provided, get current user with regular client
  if (!actualUserId) {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      throw new Error('User not authenticated');
    }
    actualUserId = user.id;
  }

  // Use service role client to bypass RLS for server-side operations
  const serviceSupabase = createServiceRoleClient();

  // Ensure user has a profile (should be created by trigger, but just in case)
  const { error: profileError } = await serviceSupabase
    .from('profiles')
    .select('id')
    .eq('id', actualUserId)
    .single();

  if (profileError && profileError.code === 'PGRST116') {
    // Profile doesn't exist, create it
    const { error: createError } = await serviceSupabase.from('profiles').insert({
      id: actualUserId,
      email: '', // We don't have email in server context
      full_name: 'User',
    });

    if (createError) {
      console.error('Failed to create profile:', createError);
      throw new Error('Failed to create user profile');
    }
  } else if (profileError) {
    console.error('Error checking profile:', profileError);
    throw new Error('Failed to verify user profile');
  }

  try {
    // CRITICAL FIX: Deduplicate edges before upsert
    // WHY: PostgreSQL's ON CONFLICT DO UPDATE fails if the same unique key appears
    // multiple times in a single INSERT statement. This can happen if edges array
    // contains duplicates (same id, or same source+target combination).
    // HOW: Use a Map keyed by edge id to keep only the last occurrence of each edge
    const edgeMap = new Map<string, Edge>();
    for (const edge of edges) {
      // Use edge id as key; if duplicates exist, last one wins
      edgeMap.set(edge.id, edge);
    }

    // Convert map back to array and build records
    const uniqueEdges = Array.from(edgeMap.values());
    console.log(`📊 Edges deduplication: ${edges.length} → ${uniqueEdges.length} unique edges`);

    // Use upsert instead of delete + insert to avoid constraint violations
    const edgesToUpsert = uniqueEdges.map((edge) => ({
      id: edge.id,
      canvas_id: canvasId,
      user_id: actualUserId, // This should match profiles.id
      source_node_id: edge.source,
      target_node_id: edge.target,
      source_handle: edge.sourceHandle || null,
      target_handle: edge.targetHandle || null,
      edge_type: edge.type || 'default',
      edge_data: edge.data || {},
    }));

    if (edgesToUpsert.length > 0) {
      const { error: upsertError } = await serviceSupabase
        .from('canvas_edges')
        .upsert(edgesToUpsert, {
          onConflict: 'id',
          ignoreDuplicates: false,
        });

      if (upsertError) {
        console.error('Error syncing edges:', upsertError);
        throw upsertError;
      }
    }

    console.log(`Synced ${edgesToUpsert.length} edges to database for canvas ${canvasId}`);
  } catch (error) {
    console.error('Error in syncEdgesToDatabase:', error);
    throw error;
  }
}

/**
 * Get all nodes for a canvas from relational database
 * Useful for analytics, debugging, migrations
 *
 * @param canvasId - Canvas UUID
 * @returns Array of node records
 */
export async function getCanvasNodes(canvasId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('canvas_nodes')
    .select('*')
    .eq('canvas_id', canvasId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching canvas nodes:', error);
    throw error;
  }

  return data;
}

/**
 * Get all edges for a canvas from relational database
 *
 * @param canvasId - Canvas UUID
 * @returns Array of edge records
 */
export async function getCanvasEdges(canvasId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('canvas_edges')
    .select('*')
    .eq('canvas_id', canvasId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching canvas edges:', error);
    throw error;
  }

  return data;
}

/**
 * Get all file nodes for a user (for storage cleanup, analytics)
 *
 * @returns Array of file node records
 */
export async function getUserFileNodes() {
  const supabase = await createClient();

  // Get current user
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error('User not authenticated');
  }

  const { data, error } = await supabase
    .from('canvas_nodes')
    .select('*')
    .eq('user_id', user.id)
    .eq('node_type', 'file')
    .not('file_url', 'is', null)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching user file nodes:', error);
    throw error;
  }

  return data;
}

/**
 * Get node statistics for a canvas
 * Useful for analytics dashboard
 *
 * @param canvasId - Canvas UUID
 * @returns Statistics object
 */
export async function getCanvasNodeStats(canvasId: string) {
  const supabase = await createClient();

  const { data: nodes, error } = await supabase
    .from('canvas_nodes')
    .select('node_type, file_size')
    .eq('canvas_id', canvasId);

  if (error) {
    console.error('Error fetching canvas node stats:', error);
    throw error;
  }

  // Calculate statistics
  const stats = {
    totalNodes: nodes.length,
    nodesByType: nodes.reduce(
      (acc, node) => {
        acc[node.node_type] = (acc[node.node_type] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>
    ),
    totalFileSize: nodes.reduce((sum, node) => sum + (node.file_size || 0), 0),
    fileNodeCount: nodes.filter((n) => n.node_type === 'file').length,
  };

  return stats;
}
