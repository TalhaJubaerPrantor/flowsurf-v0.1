-- =====================================================
-- CREATE MATCH_DOCUMENTS FUNCTION
-- 
-- WHAT: Creates the missing match_documents function for RAG retrieval
-- WHY: The chat node needs this function to search embeddings
-- HOW: Uses pgvector similarity search with filters
-- =====================================================

-- Create the match_documents function for vector similarity search
CREATE OR REPLACE FUNCTION match_documents(
  query_embedding vector(1536),
  match_count int DEFAULT 5,
  similarity_threshold float DEFAULT 0.1,
  filter_node_ids text[] DEFAULT NULL,
  filter_canvas_id uuid DEFAULT NULL,
  filter_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  content text,
  metadata jsonb,
  similarity float,
  node_id text,
  user_id text,
  canvas_id text,
  page_number int,
  chunk_index int,
  created_at timestamptz
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    de.id,
    de.content,
    de.metadata,
    -- Use cosine similarity (1 - cosine distance)
    1 - (de.embedding <=> query_embedding) as similarity,
    de.node_id,
    de.user_id,
    de.canvas_id,
    de.page_number,
    de.chunk_index,
    de.created_at
  FROM document_embeddings de
  WHERE
    -- Similarity threshold
    1 - (de.embedding <=> query_embedding) > similarity_threshold
    -- Apply filters
    AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
    AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
    AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
    -- Only completed embeddings (if processing_status column exists)
    AND (de.processing_status IS NULL OR de.processing_status = 'completed')
  ORDER BY de.embedding <=> query_embedding  -- Order by distance (ascending)
  LIMIT match_count;
END;
$$;

-- Add comment explaining the function
COMMENT ON FUNCTION match_documents IS 
'Vector similarity search function for RAG system. Uses cosine similarity with optional filters for node_id, canvas_id, and user_id.';

-- Test the function with a dummy query
-- This will verify it works correctly
DO $$
DECLARE
  test_result RECORD;
BEGIN
  -- Test with dummy embedding
  SELECT COUNT(*) INTO test_result FROM match_documents(
    query_embedding := array_fill(0.1, ARRAY[1536])::vector(1536),
    match_count := 1,
    similarity_threshold := 0.0,
    filter_node_ids := NULL,
    filter_canvas_id := NULL,
    filter_user_id := NULL
  );
  
  RAISE NOTICE 'match_documents function test: % rows returned', test_result;
END;
$$;
