-- Quick fix: Create match_documents function with correct return types
-- Copy and paste this into your Supabase SQL Editor

-- First, drop the existing function
DROP FUNCTION IF EXISTS match_documents(vector,integer,double precision,text[],uuid,uuid);

-- Now create the function with correct return types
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
  user_id uuid,  -- Changed from text to uuid
  canvas_id uuid, -- Changed from text to uuid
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
    1 - (de.embedding <=> query_embedding) as similarity,
    de.node_id,
    de.user_id,    -- This is UUID in the database
    de.canvas_id, -- This is UUID in the database
    de.page_number,
    de.chunk_index,
    de.created_at
  FROM document_embeddings de
  WHERE
    1 - (de.embedding <=> query_embedding) > similarity_threshold
    AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
    AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
    AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
  ORDER BY de.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;
