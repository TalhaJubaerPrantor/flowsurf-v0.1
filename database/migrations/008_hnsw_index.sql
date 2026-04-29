-- Migration: Add HNSW index for better vector search performance
-- This replaces the basic cosine similarity with HNSW (Hierarchical Navigable Small World) algorithm
-- HNSW provides much better performance for approximate nearest neighbor search

-- Drop existing index if it exists
DROP INDEX IF EXISTS document_embeddings_embedding_idx;

-- Create HNSW index for vector similarity search
-- HNSW is much faster than cosine similarity for large datasets
CREATE INDEX document_embeddings_embedding_hnsw_idx 
ON document_embeddings 
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Create additional indexes for filtering
CREATE INDEX IF NOT EXISTS document_embeddings_node_id_idx ON document_embeddings(node_id);
CREATE INDEX IF NOT EXISTS document_embeddings_user_id_idx ON document_embeddings(user_id);
CREATE INDEX IF NOT EXISTS document_embeddings_canvas_id_idx ON document_embeddings(canvas_id);
CREATE INDEX IF NOT EXISTS document_embeddings_created_at_idx ON document_embeddings(created_at);

-- Update the match_documents function to use HNSW
CREATE OR REPLACE FUNCTION match_documents(
  query_embedding vector(1536),
  match_count int DEFAULT 5,
  similarity_threshold float DEFAULT 0.1,
  filter_node_ids text[] DEFAULT NULL,
  filter_canvas_id text DEFAULT NULL,
  filter_user_id text DEFAULT NULL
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
    -- Use HNSW for similarity calculation (1 - cosine distance)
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
    AND 1 - (de.embedding <=> query_embedding) > similarity_threshold
  ORDER BY de.embedding <=> query_embedding  -- HNSW distance operator
  LIMIT match_count;
END;
$$;

-- Add comment explaining the HNSW configuration
COMMENT ON INDEX document_embeddings_embedding_hnsw_idx IS 
'HNSW index for fast approximate nearest neighbor search. m=16 controls connectivity, ef_construction=64 controls build time vs accuracy trade-off.';

-- Add comment explaining the updated function
COMMENT ON FUNCTION match_documents IS 
'Updated to use HNSW index for better performance. Uses <=> operator for cosine distance calculation.';
