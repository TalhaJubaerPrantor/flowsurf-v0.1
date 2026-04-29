-- =====================================================
-- VIEW: VIEW_ACTIVE_CHAT_CONTEXT
-- Purpose: Materialize the logical connection between Chat Nodes 
-- and File Nodes to inspect Knowledge Graph scoping.
-- =====================================================

CREATE OR REPLACE VIEW view_active_chat_context AS
SELECT 
    e.canvas_id,
    e.source_node_id as chat_node_id,
    n_source.node_data->>'label' as chat_label,
    e.target_node_id as file_node_id,
    n_target.node_data->>'fileName' as file_name,
    n_target.id as document_id -- This IS the ID used in Neo4j/LightRAG
FROM canvas_edges e
JOIN canvas_nodes n_source ON e.source_node_id = n_source.id
JOIN canvas_nodes n_target ON e.target_node_id = n_target.id
WHERE 
    n_source.node_type = 'chat' AND n_target.node_type = 'file'
UNION
SELECT 
    e.canvas_id,
    e.target_node_id as chat_node_id,
    n_target.node_data->>'label' as chat_label,
    e.source_node_id as file_node_id,
    n_source.node_data->>'fileName' as file_name,
    n_source.id as document_id
FROM canvas_edges e
JOIN canvas_nodes n_source ON e.source_node_id = n_source.id
JOIN canvas_nodes n_target ON e.target_node_id = n_target.id
WHERE 
    n_target.node_type = 'chat' AND n_source.node_type = 'file';

COMMENT ON VIEW view_active_chat_context IS 
  'Monitoring view showing which File Nodes (and thus which Knowledge Graphs) are connected to a Chat Node';
