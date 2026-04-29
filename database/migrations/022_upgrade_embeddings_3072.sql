-- =====================================================
-- UPGRADE EMBEDDING DIMENSIONS FROM 1536 TO 2000
-- 
-- WHAT: Upgrades vector embeddings to use text-embedding-3-large with reduced dims
-- WHY: ~5% better retrieval accuracy for production RAG pipeline
-- NOTE: Using 2000 dims (max for HNSW) instead of 3072 (HNSW limit is 2000)
-- WHEN: December 2025 - Phase 1 of RAG Pipeline Optimization
-- 
-- IMPORTANT: This migration will:
-- 1. Drop existing embeddings (they need to be re-generated)
-- 2. Change vector dimension from 1536 to 2000
-- 3. Recreate HNSW index for new dimension
-- 4. Update match_documents function
-- =====================================================

-- Step 1: Drop the existing HNSW index (required before altering column)
DROP INDEX IF EXISTS idx_document_embeddings_embedding_hnsw;

-- Step 2: Delete existing embeddings (they need to be re-generated with new model)
-- NOTE: This is intentional - old embeddings are incompatible with new dimension
TRUNCATE TABLE document_embeddings;

-- Step 3: Alter the embedding column to use 2000 dimensions (HNSW max limit)
ALTER TABLE document_embeddings 
  ALTER COLUMN embedding TYPE vector(2000);

-- Step 4: Recreate HNSW index with optimized parameters for 2000 dimensions
CREATE INDEX idx_document_embeddings_embedding_hnsw 
ON document_embeddings 
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Step 5: DROP ALL old match_documents functions (multiple versions may exist)
-- Using specific signatures to drop all possible versions
DO $$
DECLARE
    func_record RECORD;
BEGIN
    -- Find and drop all match_documents functions
    FOR func_record IN 
        SELECT p.oid::regprocedure AS func_signature
        FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE p.proname = 'match_documents'
        AND n.nspname = 'public'
    LOOP
        EXECUTE 'DROP FUNCTION IF EXISTS ' || func_record.func_signature || ' CASCADE';
        RAISE NOTICE 'Dropped function: %', func_record.func_signature;
    END LOOP;
END;
$$;

-- Step 6: Create match_documents function with new dimensions (2000)
CREATE OR REPLACE FUNCTION match_documents(
  query_embedding vector(2000),  -- Updated from 1536 to 2000
  match_count int DEFAULT 10,
  similarity_threshold float DEFAULT 0.7,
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
STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT
    de.id,
    de.content,
    de.metadata,
    -- Cosine similarity (1 - cosine distance)
    1 - (de.embedding <=> query_embedding) as similarity,
    de.node_id,
    de.user_id::text,
    de.canvas_id::text,
    de.page_number,
    de.chunk_index,
    de.created_at
  FROM document_embeddings de
  WHERE
    -- Similarity threshold filter
    1 - (de.embedding <=> query_embedding) > similarity_threshold
    -- Optional node filter
    AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
    -- Optional canvas filter  
    AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
    -- Optional user filter
    AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
    -- Only completed embeddings
    AND (de.processing_status IS NULL OR de.processing_status = 'completed')
  ORDER BY de.embedding <=> query_embedding  -- Order by distance (ascending)
  LIMIT match_count;
END;
$$;

-- Step 6: Update function comment
COMMENT ON FUNCTION match_documents IS 
'Vector similarity search for RAG system using text-embedding-3-large (2000 dimensions). 
Supports cosine similarity with optional filters for node_id, canvas_id, and user_id.
Upgraded from 1536 to 2000 dimensions in December 2025.
Note: Using 2000 dims (HNSW max) instead of full 3072 for index compatibility.';

-- Step 7: Update notes in schema
COMMENT ON TABLE document_embeddings IS 
'Document chunk embeddings for RAG retrieval.
Using OpenAI text-embedding-3-large with dimensions=2000 for production quality.
Note: HNSW index max is 2000 dimensions, so we use reduced dims from the 3072 model.
HNSW index provides O(log n) similarity search.';

COMMENT ON COLUMN document_embeddings.embedding IS 
'Vector embedding from OpenAI text-embedding-3-large (reduced to 2000 dimensions).
Upgraded from text-embedding-3-small (1536) for better retrieval accuracy.
Using reduced dimensions due to pgvector HNSW limit of 2000.';

-- =====================================================
-- VERIFICATION
-- =====================================================

DO $$
BEGIN
  RAISE NOTICE 'Migration 022_upgrade_embeddings_2000.sql completed successfully';
  RAISE NOTICE 'Embedding dimension: 2000 (text-embedding-3-large with reduced dims)';
  RAISE NOTICE 'IMPORTANT: All documents need to be re-processed to generate new embeddings';
END;
$$;
