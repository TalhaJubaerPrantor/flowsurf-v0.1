-- =====================================================
-- CLEAN SLATE MIGRATION - SAFE TO RUN MULTIPLE TIMES
-- 
-- WHAT: Creates all required tables and functions from scratch
-- WHY: Ensures clean state without dependency issues
-- HOW: Uses IF NOT EXISTS and DROP/CREATE patterns
-- =====================================================

-- =====================================================
-- STEP 1: CREATE CORE TABLES (if not exist)
-- =====================================================

-- Document embeddings table
CREATE TABLE IF NOT EXISTS document_embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id TEXT NOT NULL,
  content TEXT NOT NULL,
  embedding vector(1536),
  metadata JSONB DEFAULT '{}',
  user_id UUID NOT NULL,
  canvas_id UUID NOT NULL,
  page_number INTEGER DEFAULT 1,
  chunk_index INTEGER DEFAULT 0,
  content_hash TEXT,
  content_tokens tsvector,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  -- Unique constraint to prevent duplicates
  CONSTRAINT unique_node_content_hash UNIQUE (node_id, content_hash)
);

-- Conversation memory table
CREATE TABLE IF NOT EXISTS conversation_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_node_id TEXT NOT NULL,
  canvas_id UUID NOT NULL,
  user_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  query_type TEXT,
  retrieved_chunks INTEGER DEFAULT 0,
  retrieval_strategy TEXT,
  response_time_ms INTEGER,
  model_used TEXT DEFAULT 'gpt-4',
  tokens_used INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- =====================================================
-- STEP 2: CREATE INDEXES (if not exist)
-- =====================================================

-- Document embeddings indexes
CREATE INDEX IF NOT EXISTS idx_document_embeddings_node_id 
ON document_embeddings(node_id);

CREATE INDEX IF NOT EXISTS idx_document_embeddings_user_canvas 
ON document_embeddings(user_id, canvas_id);

CREATE INDEX IF NOT EXISTS idx_document_embeddings_content_tokens 
ON document_embeddings USING gin(content_tokens);

-- Conversation memory indexes
CREATE INDEX IF NOT EXISTS idx_conversation_memory_chat_node 
ON conversation_memory(chat_node_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversation_memory_user 
ON conversation_memory(user_id, created_at DESC);

-- =====================================================
-- STEP 3: CREATE FUNCTIONS (replace if exist)
-- =====================================================

-- Full-text search function
CREATE OR REPLACE FUNCTION full_text_search(
  search_query text,
  match_count int DEFAULT 10,
  relevance_threshold float DEFAULT 0.1,
  filter_node_ids text[] DEFAULT NULL,
  filter_canvas_id UUID DEFAULT NULL,
  filter_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  content text,
  metadata jsonb,
  relevance float,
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
  SELECT
    de.id,
    de.content,
    de.metadata,
    ts_rank_cd(de.content_tokens, plainto_tsquery('english', search_query)) as relevance,
    de.node_id,
    de.user_id,
    de.canvas_id,
    de.page_number,
    de.chunk_index,
    de.created_at
  FROM document_embeddings de
  WHERE
    de.content_tokens @@ plainto_tsquery('english', search_query)
    AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
    AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
    AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
    AND ts_rank_cd(de.content_tokens, plainto_tsquery('english', search_query)) > relevance_threshold
  ORDER BY relevance DESC
  LIMIT match_count;
END;
$$;

-- Hybrid search function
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
      ts_rank_cd(de.content_tokens, plainto_tsquery('english', search_query)) as relevance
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
      sr.similarity as norm_semantic,
      COALESCE(kr.relevance / NULLIF((SELECT MAX(relevance) FROM keyword_results), 0), 0) as norm_keyword
    FROM semantic_results sr
    LEFT JOIN keyword_results kr ON sr.id = kr.id
  )
  SELECT 
    ns.id,
    ns.content,
    ns.metadata,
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

-- Conversation history function
CREATE OR REPLACE FUNCTION get_conversation_history(
  p_chat_node_id TEXT,
  p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
  role TEXT,
  content TEXT,
  query_type TEXT,
  retrieved_chunks INTEGER,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT 
    role,
    content,
    query_type,
    retrieved_chunks,
    created_at
  FROM conversation_memory
  WHERE chat_node_id = p_chat_node_id
  ORDER BY created_at DESC
  LIMIT p_limit;
$$;

-- =====================================================
-- STEP 4: CREATE TRIGGERS (replace if exist)
-- =====================================================

-- Content tokens trigger function
CREATE OR REPLACE FUNCTION update_content_tokens()
RETURNS TRIGGER AS $$
BEGIN
  NEW.content_tokens := setweight(to_tsvector('english', coalesce(NEW.content, '')), 'A');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop and recreate trigger
DROP TRIGGER IF EXISTS update_content_tokens_trigger ON document_embeddings;
CREATE TRIGGER update_content_tokens_trigger
BEFORE INSERT OR UPDATE OF content ON document_embeddings
FOR EACH ROW
EXECUTE FUNCTION update_content_tokens();

-- =====================================================
-- STEP 5: ENABLE RLS (if not already enabled)
-- =====================================================

-- Enable RLS on tables
ALTER TABLE document_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_memory ENABLE ROW LEVEL SECURITY;

-- Create RLS policies (replace if exist)
DROP POLICY IF EXISTS "Users can manage their own document embeddings" ON document_embeddings;
CREATE POLICY "Users can manage their own document embeddings"
ON document_embeddings
FOR ALL
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can manage their own conversation memory" ON conversation_memory;
CREATE POLICY "Users can manage their own conversation memory"
ON conversation_memory
FOR ALL
USING (user_id = auth.uid());

-- =====================================================
-- STEP 6: POPULATE EXISTING DATA
-- =====================================================

-- Update content_tokens for existing rows
UPDATE document_embeddings 
SET content_tokens = setweight(to_tsvector('english', coalesce(content, '')), 'A')
WHERE content_tokens IS NULL;

-- =====================================================
-- VERIFICATION (FIXED FOR POSTGRESQL)
-- =====================================================

-- Check if everything was created successfully
SELECT 
  'Tables created' as status,
  COUNT(*) as count
FROM information_schema.tables 
WHERE table_name IN ('document_embeddings', 'conversation_memory')

UNION ALL

SELECT 
  'Functions created' as status,
  COUNT(*) as count
FROM information_schema.routines 
WHERE routine_name IN ('hybrid_search', 'full_text_search', 'get_conversation_history')

UNION ALL

SELECT 
  'Indexes created' as status,
  COUNT(*) as count
FROM pg_indexes 
WHERE tablename IN ('document_embeddings', 'conversation_memory');

-- =====================================================
-- NOTES
-- =====================================================
-- 
-- This migration is SAFE TO RUN MULTIPLE TIMES
-- It uses IF NOT EXISTS and DROP/CREATE patterns
-- to ensure clean state without conflicts
-- 
-- Features:
-- ✅ All required tables and columns
-- ✅ Proper indexes for performance
-- ✅ Working hybrid search function
-- ✅ RLS policies for security
-- ✅ Content tokens for full-text search
-- ✅ Conversation memory for AI context
-- 
-- FIXED: Changed information_schema.statistics to pg_indexes
-- for PostgreSQL compatibility
-- 
-- =====================================================
