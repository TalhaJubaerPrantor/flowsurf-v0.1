-- =====================================================
-- FIX: Hybrid Search Type Mismatch (real vs double precision)
-- 
-- WHAT: Fixes type mismatch error in hybrid_search function
-- WHY: ts_rank_cd() returns 'real' but function declares 'float' (double precision)
-- ERROR: "Returned type real does not match expected type double precision in column 6"
-- HOW: Cast all score values to double precision explicitly
-- =====================================================

-- Drop and recreate the function with proper type casting
DROP FUNCTION IF EXISTS hybrid_search(text, vector, int, float, float, text[], UUID, UUID);

CREATE OR REPLACE FUNCTION hybrid_search(
  search_query text,
  query_embedding vector(1536),
  match_count int DEFAULT 10,
  semantic_weight float DEFAULT 0.6,
  keyword_weight float DEFAULT 0.4,
  filter_node_ids text[] DEFAULT NULL,
  filter_canvas_id UUID DEFAULT NULL,
  filter_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  content text,
  metadata jsonb,
  combined_score double precision,
  semantic_score double precision,
  keyword_score double precision,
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
    SELECT 
      de.id,
      de.content,
      de.metadata,
      1 - (de.embedding <=> query_embedding) as similarity,
      de.node_id,
      de.user_id,
      de.canvas_id,
      de.page_number,
      de.chunk_index,
      de.created_at
    FROM document_embeddings de
    WHERE
      (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
      AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
      AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
  ),
  keyword_results AS (
    SELECT 
      de.id,
      CAST(ts_rank_cd(de.content_tokens, plainto_tsquery('english', search_query)) AS double precision) as relevance
    FROM document_embeddings de
    WHERE
      de.content_tokens @@ plainto_tsquery('english', search_query)
      AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
      AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
      AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
  ),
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
      CAST(sr.similarity AS double precision) as norm_semantic,
      CAST(COALESCE(kr.relevance / NULLIF((SELECT MAX(relevance) FROM keyword_results), 0), 0) AS double precision) as norm_keyword
    FROM semantic_results sr
    LEFT JOIN keyword_results kr ON sr.id = kr.id
  )
  SELECT 
    ns.id,
    ns.content,
    ns.metadata,
    CAST((semantic_weight * ns.norm_semantic) + (keyword_weight * ns.norm_keyword) AS double precision) as combined_score,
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
'Hybrid search combining semantic (vector) and keyword (full-text) search. Fixed type casting to double precision.';

