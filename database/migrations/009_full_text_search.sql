-- Migration: Add Full-Text Search for Hybrid Search
-- 
-- WHAT: Adds PostgreSQL full-text search capabilities to document_embeddings
-- WHY: Enables hybrid search combining semantic (vector) and keyword (full-text) search
-- HOW: Creates tsvector column, GIN index, and search function
--
-- BUSINESS RULE: Hybrid search improves retrieval by catching exact keywords
-- that semantic search might miss, and vice versa
--
-- PERFORMANCE: GIN index makes full-text search fast even with millions of documents

-- Add tsvector column for full-text search
-- This stores pre-processed tokens optimized for search
ALTER TABLE document_embeddings 
ADD COLUMN IF NOT EXISTS content_tokens tsvector;

-- Create GIN index for fast full-text search
-- GIN (Generalized Inverted Index) is optimal for full-text search
CREATE INDEX IF NOT EXISTS document_embeddings_content_tokens_idx 
ON document_embeddings 
USING gin(content_tokens);

-- Create function to automatically update tsvector when content changes
-- This keeps the search index in sync with document content
CREATE OR REPLACE FUNCTION update_content_tokens()
RETURNS TRIGGER AS $$
BEGIN
  -- Use 'english' for stemming and stop words
  -- Weights: A=1.0 (highest), B=0.4, C=0.2, D=0.1 (lowest)
  -- We weight content highly (A) for better relevance
  NEW.content_tokens := setweight(to_tsvector('english', coalesce(NEW.content, '')), 'A');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update tsvector on insert/update
DROP TRIGGER IF EXISTS update_content_tokens_trigger ON document_embeddings;
CREATE TRIGGER update_content_tokens_trigger
BEFORE INSERT OR UPDATE OF content ON document_embeddings
FOR EACH ROW
EXECUTE FUNCTION update_content_tokens();

-- Populate tsvector for existing rows
-- This is a one-time operation to index existing content
UPDATE document_embeddings 
SET content_tokens = setweight(to_tsvector('english', coalesce(content, '')), 'A')
WHERE content_tokens IS NULL;

-- Create full-text search function with ranking
-- Returns documents matching the text query with relevance scores
CREATE OR REPLACE FUNCTION full_text_search(
  search_query text,
  match_count int DEFAULT 10,
  relevance_threshold float DEFAULT 0.1,
  filter_node_ids text[] DEFAULT NULL,
  filter_canvas_id text DEFAULT NULL,
  filter_user_id text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  content text,
  metadata jsonb,
  relevance float,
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
    -- ts_rank_cd provides better ranking for phrase searches
    ts_rank_cd(de.content_tokens, plainto_tsquery('english', search_query)) as relevance,
    de.node_id,
    de.user_id,
    de.canvas_id,
    de.page_number,
    de.chunk_index,
    de.created_at
  FROM document_embeddings de
  WHERE
    -- Full-text search match
    de.content_tokens @@ plainto_tsquery('english', search_query)
    -- Apply filters
    AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
    AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
    AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
    -- Relevance threshold
    AND ts_rank_cd(de.content_tokens, plainto_tsquery('english', search_query)) > relevance_threshold
  ORDER BY relevance DESC
  LIMIT match_count;
END;
$$;

-- Create hybrid search function combining vector and full-text search
-- This provides the best of both worlds: semantic understanding + keyword matching
CREATE OR REPLACE FUNCTION hybrid_search(
  search_query text,
  query_embedding vector(1536),
  match_count int DEFAULT 10,
  semantic_weight float DEFAULT 0.6,
  keyword_weight float DEFAULT 0.4,
  filter_node_ids text[] DEFAULT NULL,
  filter_canvas_id text DEFAULT NULL,
  filter_user_id text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  content text,
  metadata jsonb,
  combined_score float,
  semantic_score float,
  keyword_score float,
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
      (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
      AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
      AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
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

-- Add helpful comments
COMMENT ON COLUMN document_embeddings.content_tokens IS 
'Pre-processed full-text search tokens. Automatically updated when content changes.';

COMMENT ON FUNCTION full_text_search IS 
'Full-text search using PostgreSQL tsvector. Returns documents matching the text query with relevance scores.';

COMMENT ON FUNCTION hybrid_search IS 
'Hybrid search combining semantic (vector) and keyword (full-text) search. Default weights: 60% semantic, 40% keyword.';

