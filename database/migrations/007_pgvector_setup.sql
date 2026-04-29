-- =====================================================
-- PGVECTOR SETUP FOR RAG SYSTEM
-- Enables vector storage and similarity search for documents
-- =====================================================

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- =====================================================
-- DOCUMENT EMBEDDINGS TABLE
-- Stores vector embeddings for RAG retrieval
-- =====================================================

CREATE TABLE IF NOT EXISTS document_embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Node and canvas relationships
  node_id TEXT NOT NULL REFERENCES canvas_nodes(id) ON DELETE CASCADE,
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  
  -- Document content
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL, -- For deduplication
  
  -- Vector embedding (OpenAI text-embedding-3-small = 1536 dimensions)
  embedding VECTOR(1536) NOT NULL,
  
  -- Metadata for retrieval and citations
  metadata JSONB DEFAULT '{}',
  
  -- Document structure info
  page_number INTEGER,
  chunk_index INTEGER,
  total_chunks INTEGER,
  
  -- Processing info
  processing_status TEXT DEFAULT 'pending', -- pending, processing, completed, failed
  error_message TEXT,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  -- Ensure embedding belongs to node owner
  CONSTRAINT embedding_belongs_to_node_owner CHECK (
    user_id = (SELECT user_id FROM canvas_nodes WHERE id = node_id)
  )
);

-- =====================================================
-- INDEXES FOR PERFORMANCE
-- =====================================================

-- HNSW index for fast vector similarity search
-- This is crucial for RAG performance at scale
CREATE INDEX IF NOT EXISTS idx_document_embeddings_embedding_hnsw 
ON document_embeddings 
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Regular indexes for filtering
CREATE INDEX IF NOT EXISTS idx_document_embeddings_node_id ON document_embeddings(node_id);
CREATE INDEX IF NOT EXISTS idx_document_embeddings_canvas_id ON document_embeddings(canvas_id);
CREATE INDEX IF NOT EXISTS idx_document_embeddings_user_id ON document_embeddings(user_id);
CREATE INDEX IF NOT EXISTS idx_document_embeddings_status ON document_embeddings(processing_status);
CREATE INDEX IF NOT EXISTS idx_document_embeddings_created_at ON document_embeddings(created_at DESC);

-- Composite index for user + canvas queries
CREATE INDEX IF NOT EXISTS idx_document_embeddings_user_canvas 
ON document_embeddings(user_id, canvas_id);

-- =====================================================
-- RLS POLICIES
-- =====================================================

ALTER TABLE document_embeddings ENABLE ROW LEVEL SECURITY;

-- Users can only access their own embeddings
CREATE POLICY "Users can manage their own document embeddings"
ON document_embeddings
FOR ALL
USING (user_id = auth.uid());

-- =====================================================
-- VECTOR SEARCH FUNCTIONS
-- =====================================================

-- Function for similarity search with filters
-- PostgREST doesn't support pgvector operators directly, so we use RPC
CREATE OR REPLACE FUNCTION match_documents(
  query_embedding VECTOR(1536),
  match_count INTEGER DEFAULT 10,
  similarity_threshold FLOAT DEFAULT 0.7,
  filter_node_ids TEXT[] DEFAULT NULL,
  filter_canvas_id UUID DEFAULT NULL,
  filter_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  node_id TEXT,
  content TEXT,
  metadata JSONB,
  page_number INTEGER,
  chunk_index INTEGER,
  similarity FLOAT
)
LANGUAGE sql
STABLE
AS $$
  SELECT 
    de.id,
    de.node_id,
    de.content,
    de.metadata,
    de.page_number,
    de.chunk_index,
    1 - (de.embedding <=> query_embedding) as similarity
  FROM document_embeddings de
  WHERE 
    -- Similarity threshold
    1 - (de.embedding <=> query_embedding) > similarity_threshold
    
    -- Optional filters
    AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
    AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
    AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
    
    -- Only completed embeddings
    AND de.processing_status = 'completed'
    
  ORDER BY de.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- Function to get document statistics
CREATE OR REPLACE FUNCTION get_document_stats(
  p_node_id TEXT DEFAULT NULL,
  p_canvas_id UUID DEFAULT NULL,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  total_chunks INTEGER,
  total_pages INTEGER,
  processing_status TEXT,
  last_updated TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT 
    COUNT(*)::INTEGER as total_chunks,
    COALESCE(MAX(page_number), 0)::INTEGER as total_pages,
    CASE 
      WHEN COUNT(*) = 0 THEN 'no_documents'
      WHEN COUNT(*) FILTER (WHERE processing_status = 'completed') = COUNT(*) THEN 'completed'
      WHEN COUNT(*) FILTER (WHERE processing_status = 'failed') > 0 THEN 'failed'
      ELSE 'processing'
    END as processing_status,
    MAX(updated_at) as last_updated
  FROM document_embeddings
  WHERE 
    (p_node_id IS NULL OR node_id = p_node_id)
    AND (p_canvas_id IS NULL OR canvas_id = p_canvas_id)
    AND (p_user_id IS NULL OR user_id = p_user_id);
$$;

-- =====================================================
-- TRIGGERS
-- =====================================================

-- Auto-update updated_at timestamp
CREATE TRIGGER update_document_embeddings_updated_at
  BEFORE UPDATE ON document_embeddings
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- UTILITY FUNCTIONS
-- =====================================================

-- Function to clean up failed embeddings
CREATE OR REPLACE FUNCTION cleanup_failed_embeddings(
  p_node_id TEXT DEFAULT NULL,
  p_hours_old INTEGER DEFAULT 24
)
RETURNS INTEGER
LANGUAGE sql
AS $$
  DELETE FROM document_embeddings
  WHERE 
    processing_status = 'failed'
    AND created_at < NOW() - INTERVAL '1 hour' * p_hours_old
    AND (p_node_id IS NULL OR node_id = p_node_id)
  RETURNING id;
$$;

-- =====================================================
-- NOTES
-- =====================================================
-- 
-- Vector Search Performance:
-- - HNSW index provides O(log n) search time
-- - Cosine similarity (<=>) is most common for text embeddings
-- - 1536 dimensions for OpenAI text-embedding-3-small
-- 
-- RAG Workflow:
-- 1. User uploads PDF → File Node
-- 2. LlamaParse extracts text with structure
-- 3. LlamaIndex chunks the content
-- 4. OpenAI generates embeddings for each chunk
-- 5. Store in this table with metadata
-- 6. Chat queries use match_documents() function
-- 
-- Scaling Considerations:
-- - HNSW index scales to millions of vectors
-- - Consider partitioning by user_id for very large datasets
-- - Monitor index size and query performance
-- 
-- Security:
-- - RLS ensures users only see their own embeddings
-- - All queries go through match_documents() function
-- - No direct access to embedding vectors from client
