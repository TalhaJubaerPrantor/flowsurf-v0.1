-- Fix hybrid_search function overloading issue
-- Drop the old TEXT-based version and keep only the UUID version

-- Drop ALL existing versions of hybrid_search
DROP FUNCTION IF EXISTS hybrid_search(text, extensions.vector, int, float, float, text[], text, text);
DROP FUNCTION IF EXISTS hybrid_search(text, extensions.vector, int, float, float, text[], uuid, uuid);

-- Create the FINAL version with correct UUID types
CREATE OR REPLACE FUNCTION hybrid_search(
  search_query text,
  query_embedding extensions.vector(1536),
  match_count int DEFAULT 10,
  semantic_weight float DEFAULT 0.6,
  keyword_weight float DEFAULT 0.4,
  filter_node_ids text[] DEFAULT NULL,
  filter_canvas_id UUID DEFAULT NULL,      -- UUID not TEXT
  filter_user_id UUID DEFAULT NULL         -- UUID not TEXT
)
RETURNS TABLE (
  id uuid,
  content text,
  metadata jsonb,
  combined_score float,
  semantic_score float,
  keyword_score float,
  node_id text,
  user_id UUID,
  canvas_id UUID,
  page_number int,
  chunk_index int,
  created_at timestamptz
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  WITH semantic_results AS (
    -- Get semantic search results using cosine distance
    SELECT 
      de.id,
      de.content,
      de.metadata,
      1 - (de.embedding OPERATOR(extensions.<=>) query_embedding) as similarity,
      de.node_id,
      de.user_id,
      de.canvas_id,
      de.page_number,
      de.chunk_index,
      de.created_at
    FROM document_embeddings de
    WHERE
      -- UUID comparisons (correct types)
      (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
      AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
      AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
      AND de.processing_status = 'completed'  -- Only completed embeddings
  ),
  keyword_results AS (
    -- Get full-text search results
    SELECT 
      de.id,
      ts_rank_cd(de.content_tokens, plainto_tsquery('english', search_query)) as relevance
    FROM document_embeddings de
    WHERE
      de.content_tokens @@ plainto_tsquery('english', search_query)
      AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
      AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
      AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
      AND de.processing_status = 'completed'  -- Only completed embeddings
  ),
  -- Normalize scores to 0-1 range
  normalized_scores AS (
    SELECT 
      sr.id,
      sr.content,
      sr.metadata,
      sr.node_id,
      sr.user_id,
      sr.canvas_id,
      sr.page_number,
      sr.chunk_index,
      sr.created_at,
      -- Normalize semantic similarity (already 0-1)
      sr.similarity as norm_semantic,
      -- Normalize keyword relevance (scale to 0-1)
      COALESCE(kr.relevance / NULLIF((SELECT MAX(relevance) FROM keyword_results), 0), 0) as norm_keyword
    FROM semantic_results sr
    LEFT JOIN keyword_results kr ON sr.id = kr.id
  )
  SELECT 
    ns.id,
    ns.content,
    ns.metadata,
    -- Combined score using weights (RRF-style)
    (semantic_weight * ns.norm_semantic) + (keyword_weight * ns.norm_keyword) as combined_score,
    ns.norm_semantic as semantic_score,
    ns.norm_keyword as keyword_score,
    ns.node_id,
    ns.user_id,
    ns.canvas_id,
    ns.page_number,
    ns.chunk_index,
    ns.created_at
  FROM normalized_scores ns
  WHERE (semantic_weight * ns.norm_semantic) + (keyword_weight * ns.norm_keyword) > 0
  ORDER BY combined_score DESC
  LIMIT match_count;
END;
$$;

COMMENT ON FUNCTION hybrid_search IS 
'Performs hybrid search combining semantic (vector) and keyword (full-text) search using weighted scoring.
Parameters:
- search_query: Text query for keyword search
- query_embedding: Vector embedding for semantic search (1536 dimensions)
- match_count: Number of results to return (default 10)
- semantic_weight: Weight for semantic search score (default 0.6)
- keyword_weight: Weight for keyword search score (default 0.4)
- filter_node_ids: Optional array of node IDs to filter by
- filter_canvas_id: Optional canvas UUID to filter by
- filter_user_id: Optional user UUID to filter by';
