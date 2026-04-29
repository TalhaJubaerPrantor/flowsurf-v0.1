-- =====================================================
-- FIX: Hybrid Search Type Mismatch
-- 
-- WHAT: Fixes UUID vs TEXT type mismatch in hybrid_search function
-- WHY: PostgreSQL was throwing "operator does not exist: uuid = text" errors
-- HOW: Update function parameters to match actual column types
-- =====================================================

-- Drop existing function
DROP FUNCTION IF EXISTS hybrid_search(text, vector, int, float, float, text[], text, text);

-- Recreate with correct types
CREATE OR REPLACE FUNCTION hybrid_search(
  search_query text,
  query_embedding vector(1536),
  match_count int DEFAULT 10,
  semantic_weight float DEFAULT 0.6,
  keyword_weight float DEFAULT 0.4,
  filter_node_ids text[] DEFAULT NULL,
  filter_canvas_id UUID DEFAULT NULL,      -- FIXED: UUID not TEXT
  filter_user_id UUID DEFAULT NULL        -- FIXED: UUID not TEXT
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
    -- Get semantic search results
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
      -- FIXED: Now comparing UUID with UUID, TEXT with TEXT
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
    -- Combined score using weights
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

-- =====================================================
-- NOTE: This fixes the "operator does not exist: uuid = text" error
-- that was preventing RAG queries from working
-- =====================================================

