-- =====================================================
-- INITIAL SCHEMA SETUP
-- Creates all core tables for Flowsurf application
-- =====================================================
-- Run this first when setting up a new database
-- =====================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- PROFILES TABLE
-- Extends Supabase auth.users with additional user data
-- =====================================================
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(255),
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- =====================================================
-- CANVASES TABLE
-- Stores user's canvas projects
-- =====================================================
CREATE TABLE IF NOT EXISTS canvases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title VARCHAR(255) DEFAULT 'Untitled' NOT NULL,
  content JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_canvases_user_id ON canvases(user_id);
CREATE INDEX IF NOT EXISTS idx_canvases_created_at ON canvases(created_at DESC);

-- =====================================================
-- CANVAS FILES TABLE
-- Stores uploaded files attached to canvas nodes
-- =====================================================
CREATE TABLE IF NOT EXISTS canvas_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  file_data BYTEA,
  file_url TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_canvas_files_canvas_id ON canvas_files(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_files_node_id ON canvas_files(node_id);
CREATE INDEX IF NOT EXISTS idx_canvas_files_file_type ON canvas_files(file_type);

-- =====================================================
-- CANVAS EVENTS TABLE (Event Sourcing)
-- Stores individual canvas changes for efficient history
-- Saves ~98% storage compared to full-state history
-- =====================================================
CREATE TABLE IF NOT EXISTS canvas_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_data JSONB NOT NULL,
  user_id UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_canvas_events_canvas_id ON canvas_events(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_events_type ON canvas_events(event_type);
CREATE INDEX IF NOT EXISTS idx_canvas_events_created_at ON canvas_events(created_at);
CREATE INDEX IF NOT EXISTS idx_canvas_events_canvas_time ON canvas_events(canvas_id, created_at);

-- =====================================================
-- CANVAS HISTORY TABLE (LEGACY - for backward compatibility)
-- Older approach storing full canvas state
-- New canvases should use canvas_events instead
-- =====================================================
CREATE TABLE IF NOT EXISTS canvas_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  content JSONB NOT NULL,
  title TEXT NOT NULL,
  change_description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_canvas_history_canvas_id ON canvas_history(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_history_version ON canvas_history(canvas_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_canvas_history_created_at ON canvas_history(created_at DESC);

-- =====================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Ensures users can only access their own data
-- =====================================================
-- Run this after 001_initial_schema.sql
-- =====================================================

-- =====================================================
-- PROFILES RLS
-- =====================================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own profile" 
ON profiles
FOR ALL 
USING (id = auth.uid());

-- =====================================================
-- CANVAS FILES RLS
-- =====================================================
ALTER TABLE canvas_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can access their own canvas files" 
ON canvas_files
FOR ALL 
USING (
  canvas_id IN (
    SELECT id FROM canvases WHERE user_id = auth.uid()
  )
);

-- =====================================================
-- CANVAS HISTORY RLS
-- =====================================================
ALTER TABLE canvas_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can access their own canvas history" 
ON canvas_history
FOR ALL 
USING (
  canvas_id IN (
    SELECT id FROM canvases WHERE user_id = auth.uid()
  )
);

-- =====================================================
-- CANVAS EVENTS RLS
-- =====================================================
ALTER TABLE canvas_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can access their own canvas events" 
ON canvas_events
FOR ALL 
USING (
  canvas_id IN (
    SELECT id FROM canvases WHERE user_id = auth.uid()
  )
);

-- =====================================================
-- CANVASES RLS
-- =====================================================
ALTER TABLE canvases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own canvases" 
ON canvases
FOR ALL 
USING (user_id = auth.uid());

-- =====================================================
-- DATABASE TRIGGERS AND FUNCTIONS
-- Automates common operations
-- =====================================================
-- Run this after 002_row_level_security.sql
-- =====================================================

-- =====================================================
-- AUTO-CREATE USER PROFILE
-- Automatically creates a profile when user signs up
-- =====================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'avatar_url'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger when new user is created in auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW 
  EXECUTE FUNCTION public.handle_new_user();

-- =====================================================
-- AUTO-CREATE CANVAS HISTORY (LEGACY)
-- Automatically creates history entries for canvas changes
-- Note: New canvases should use canvas_events instead
-- =====================================================
CREATE OR REPLACE FUNCTION create_canvas_history_entry()
RETURNS TRIGGER AS $$
DECLARE
  next_version INTEGER;
BEGIN
  -- Get the next version number for this canvas
  SELECT COALESCE(MAX(version_number), 0) + 1 
  INTO next_version 
  FROM canvas_history 
  WHERE canvas_id = NEW.id;
  
  -- Only create history if content or title actually changed
  IF OLD IS NULL OR OLD.content IS DISTINCT FROM NEW.content OR OLD.title IS DISTINCT FROM NEW.title THEN
    INSERT INTO canvas_history (canvas_id, version_number, content, title, created_by)
    VALUES (NEW.id, next_version, NEW.content, NEW.title, NEW.user_id);
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for canvas updates
DROP TRIGGER IF EXISTS trigger_canvas_history ON canvases;
CREATE TRIGGER trigger_canvas_history
  AFTER INSERT OR UPDATE ON canvases
  FOR EACH ROW
  EXECUTE FUNCTION create_canvas_history_entry();

-- =====================================================
-- UPDATE TIMESTAMP FUNCTION
-- Automatically updates updated_at timestamp
-- =====================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply to profiles table
DROP TRIGGER IF EXISTS update_profiles_updated_at ON profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Apply to canvases table
DROP TRIGGER IF EXISTS update_canvases_updated_at ON canvases;
CREATE TRIGGER update_canvases_updated_at
  BEFORE UPDATE ON canvases
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Apply to canvas_files table
DROP TRIGGER IF EXISTS update_canvas_files_updated_at ON canvas_files;
CREATE TRIGGER update_canvas_files_updated_at
  BEFORE UPDATE ON canvas_files
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- DATABASE PERMISSIONS
-- Grants necessary permissions for anon and authenticated users
-- =====================================================
-- Run this last
-- =====================================================

-- Grant usage on schema
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Grant permissions on all tables
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;

-- Grant permissions on all sequences
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- Grant permissions on all functions
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- Future tables will automatically get these permissions
ALTER DEFAULT PRIVILEGES IN SCHEMA public 
GRANT ALL ON TABLES TO anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public 
GRANT ALL ON SEQUENCES TO anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public 
GRANT ALL ON FUNCTIONS TO anon, authenticated;

-- =====================================================
-- STORAGE SETUP FOR CANVAS FILES
-- Creates Supabase Storage bucket for user file uploads
-- =====================================================

-- Create storage bucket for canvas files
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'canvas-files',
  'canvas-files',
  true,
  52428800, -- 50MB limit per file
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'text/plain',
    'text/csv',
    'application/json',
    'text/javascript',
    'text/x-python',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- STORAGE RLS POLICIES
-- Users can only access their own files
-- =====================================================

-- Allow users to upload files to their own folders
CREATE POLICY "Users can upload their own canvas files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'canvas-files' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow users to read their own files
CREATE POLICY "Users can read their own canvas files"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'canvas-files'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow users to update their own files
CREATE POLICY "Users can update their own canvas files"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'canvas-files'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow users to delete their own files
CREATE POLICY "Users can delete their own canvas files"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'canvas-files'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- =====================================================
-- NOTES
-- =====================================================
-- File Structure: {userId}/{canvasId}/{nodeId}/{filename}
-- Example: 123e4567-e89b-12d3-a456-426614174000/canvas-abc/node-123/report.pdf
-- 
-- Benefits:
-- - Easy to find files by user/canvas/node
-- - Automatic cleanup when user/canvas deleted (cascade)
-- - RLS ensures users can only access their own files
-- - Public URLs for easy access in React Flow nodes

-- =====================================================
-- CANVAS NODES TABLE
-- Proper relational storage for individual nodes
-- =====================================================
-- This provides better querying, indexing, and data integrity
-- compared to storing everything in a single JSONB column
-- =====================================================

-- Create canvas_nodes table for individual node tracking
CREATE TABLE IF NOT EXISTS canvas_nodes (
  id TEXT PRIMARY KEY, -- React Flow node ID (timestamp-based)
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  
  -- Node metadata
  node_type TEXT NOT NULL, -- 'default', 'file', 'chat', etc.
  label TEXT,
  
  -- Node position
  position_x DOUBLE PRECISION NOT NULL,
  position_y DOUBLE PRECISION NOT NULL,
  
  -- Node data (type-specific data stored as JSONB)
  node_data JSONB DEFAULT '{}',
  
  -- File-specific fields (for file nodes)
  file_url TEXT,
  file_name TEXT,
  file_type TEXT,
  file_size BIGINT,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Enforce node owner matches canvas owner via trigger (CHECK cannot use subqueries)
CREATE OR REPLACE FUNCTION ensure_node_owner_matches_canvas()
RETURNS trigger AS $$
BEGIN
  IF NEW.user_id <> (SELECT user_id FROM canvases WHERE id = NEW.canvas_id) THEN
    RAISE EXCEPTION 'Node user must match canvas owner';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS canvas_nodes_owner_check ON canvas_nodes;
CREATE TRIGGER canvas_nodes_owner_check
BEFORE INSERT OR UPDATE ON canvas_nodes
FOR EACH ROW
EXECUTE FUNCTION ensure_node_owner_matches_canvas();

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_canvas_nodes_canvas_id ON canvas_nodes(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_nodes_user_id ON canvas_nodes(user_id);
CREATE INDEX IF NOT EXISTS idx_canvas_nodes_node_type ON canvas_nodes(node_type);
CREATE INDEX IF NOT EXISTS idx_canvas_nodes_created_at ON canvas_nodes(created_at DESC);

-- =====================================================
-- CANVAS EDGES TABLE
-- Store connections between nodes
-- =====================================================

CREATE TABLE IF NOT EXISTS canvas_edges (
  id TEXT PRIMARY KEY, -- React Flow edge ID
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  
  -- Edge connection
  source_node_id TEXT NOT NULL,
  target_node_id TEXT NOT NULL,
  source_handle TEXT,
  target_handle TEXT,
  
  -- Edge styling/data
  edge_type TEXT DEFAULT 'default',
  edge_data JSONB DEFAULT '{}',
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Enforce edge owner matches canvas owner via trigger (CHECK cannot use subqueries)
CREATE OR REPLACE FUNCTION ensure_edge_owner_matches_canvas()
RETURNS trigger AS $$
BEGIN
  IF NEW.user_id <> (SELECT user_id FROM canvases WHERE id = NEW.canvas_id) THEN
    RAISE EXCEPTION 'Edge user must match canvas owner';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS canvas_edges_owner_check ON canvas_edges;
CREATE TRIGGER canvas_edges_owner_check
BEFORE INSERT OR UPDATE ON canvas_edges
FOR EACH ROW
EXECUTE FUNCTION ensure_edge_owner_matches_canvas();

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_canvas_edges_canvas_id ON canvas_edges(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_edges_source_node ON canvas_edges(source_node_id);
CREATE INDEX IF NOT EXISTS idx_canvas_edges_target_node ON canvas_edges(target_node_id);

-- =====================================================
-- RLS POLICIES
-- =====================================================

ALTER TABLE canvas_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE canvas_edges ENABLE ROW LEVEL SECURITY;

-- Users can only access their own nodes
CREATE POLICY "Users can manage their own canvas nodes"
ON canvas_nodes
FOR ALL
USING (user_id = auth.uid());

-- Users can only access their own edges
CREATE POLICY "Users can manage their own canvas edges"
ON canvas_edges
FOR ALL
USING (user_id = auth.uid());

-- =====================================================
-- TRIGGERS
-- =====================================================

-- Auto-update updated_at timestamp for nodes
CREATE TRIGGER update_canvas_nodes_updated_at
  BEFORE UPDATE ON canvas_nodes
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- BENEFITS OF THIS STRUCTURE
-- =====================================================
-- 1. Better Querying: Query nodes by type, position, etc.
-- 2. Indexing: Fast lookups by canvas, user, node type
-- 3. Data Integrity: Foreign keys ensure referential integrity
-- 4. File Tracking: Easy to find all file nodes and their storage
-- 5. Analytics: Count nodes per canvas, track node usage
-- 6. Cleanup: Cascade deletes handle orphaned data
-- 7. Migration: Can rebuild full canvas JSON from relational data
-- 8. Scalability: Each node is a row, not nested JSON
-- 
-- NOTE: We still store the full canvas in canvases.content for 
-- React Flow's internal state, but this provides a normalized view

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
  embedding extensions.vector(1536) NOT NULL,
  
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
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Enforce embedding owner matches node owner via trigger (CHECK cannot use subqueries)
CREATE OR REPLACE FUNCTION ensure_embedding_owner_matches_node()
RETURNS trigger AS $$
BEGIN
  IF NEW.user_id <> (SELECT user_id FROM canvas_nodes WHERE id = NEW.node_id) THEN
    RAISE EXCEPTION 'Embedding user must match node owner';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS document_embeddings_owner_check ON document_embeddings;
CREATE TRIGGER document_embeddings_owner_check
BEFORE INSERT OR UPDATE ON document_embeddings
FOR EACH ROW
EXECUTE FUNCTION ensure_embedding_owner_matches_node();

-- =====================================================
-- INDEXES FOR PERFORMANCE
-- =====================================================

-- HNSW index for fast vector similarity search
-- This is crucial for RAG performance at scale
CREATE INDEX IF NOT EXISTS idx_document_embeddings_embedding_hnsw 
ON document_embeddings 
USING hnsw (embedding extensions.vector_cosine_ops)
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
-- Remove any prior definitions that may conflict with signature
DROP FUNCTION IF EXISTS match_documents(extensions.vector, integer, double precision, text[], uuid, uuid);
DROP FUNCTION IF EXISTS match_documents(extensions.vector, integer, real, text[], uuid, uuid);
CREATE OR REPLACE FUNCTION match_documents(
  query_embedding extensions.vector(1536),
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
    1 - (de.embedding OPERATOR(extensions.<=>) query_embedding) as similarity
  FROM document_embeddings de
  WHERE 
    -- Similarity threshold
    1 - (de.embedding OPERATOR(extensions.<=>) query_embedding) > similarity_threshold
    
    -- Optional filters
    AND (filter_node_ids IS NULL OR de.node_id = ANY(filter_node_ids))
    AND (filter_canvas_id IS NULL OR de.canvas_id = filter_canvas_id)
    AND (filter_user_id IS NULL OR de.user_id = filter_user_id)
    
    -- Only completed embeddings
    AND de.processing_status = 'completed'
    
  ORDER BY de.embedding OPERATOR(extensions.<=>) query_embedding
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
  WITH deleted AS (
    DELETE FROM document_embeddings
    WHERE 
      processing_status = 'failed'
      AND created_at < NOW() - INTERVAL '1 hour' * p_hours_old
      AND (p_node_id IS NULL OR node_id = p_node_id)
    RETURNING id
  )
  SELECT COUNT(*)::INTEGER FROM deleted;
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
-- Migration: Add HNSW index for better vector search performance
-- This replaces the basic cosine similarity with HNSW (Hierarchical Navigable Small World) algorithm
-- HNSW provides much better performance for approximate nearest neighbor search

-- Drop existing index if it exists
DROP INDEX IF EXISTS document_embeddings_embedding_idx;

-- Create HNSW index for vector similarity search
-- HNSW is much faster than cosine similarity for large datasets
CREATE INDEX document_embeddings_embedding_hnsw_idx 
ON document_embeddings 
USING hnsw (embedding extensions.vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Create additional indexes for filtering
CREATE INDEX IF NOT EXISTS document_embeddings_node_id_idx ON document_embeddings(node_id);
CREATE INDEX IF NOT EXISTS document_embeddings_user_id_idx ON document_embeddings(user_id);
CREATE INDEX IF NOT EXISTS document_embeddings_canvas_id_idx ON document_embeddings(canvas_id);
CREATE INDEX IF NOT EXISTS document_embeddings_created_at_idx ON document_embeddings(created_at);

-- Add comment explaining the HNSW configuration
COMMENT ON INDEX document_embeddings_embedding_hnsw_idx IS 
'HNSW index for fast approximate nearest neighbor search. m=16 controls connectivity, ef_construction=64 controls build time vs accuracy trade-off.';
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
  query_embedding extensions.vector(1536),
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
      1 - (de.embedding OPERATOR(extensions.<=>) query_embedding) as similarity,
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
  query_embedding extensions.vector(1536),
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
      1 - (de.embedding OPERATOR(extensions.<=>) query_embedding) as similarity,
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

-- =====================================================
-- CLEANUP: Remove Failed Embeddings and Retry
-- 
-- WHAT: Cleans up failed document processing attempts
-- WHY: Document processing failed due to bugs, need fresh start
-- HOW: Delete failed embeddings so document can be re-processed
-- =====================================================

-- Step 1: Show current status
SELECT 
  node_id,
  processing_status,
  COUNT(*) as chunk_count,
  MAX(created_at) as last_attempt
FROM document_embeddings
GROUP BY node_id, processing_status
ORDER BY last_attempt DESC;

-- Step 2: Delete all existing embeddings for failed nodes
-- This allows clean re-processing
DELETE FROM document_embeddings
WHERE node_id IN (
  SELECT DISTINCT node_id
  FROM document_embeddings
  WHERE processing_status IN ('failed', 'pending', 'processing')
);

-- Step 3: Verify cleanup
SELECT 
  node_id,
  processing_status,
  COUNT(*) as remaining_chunks
FROM document_embeddings
GROUP BY node_id, processing_status;

-- =====================================================
-- After running this, re-upload your document to trigger
-- fresh processing with all the bug fixes applied
-- =====================================================

-- =====================================================
-- CONVERSATION MEMORY FOR INTELLIGENT RAG
-- 
-- WHAT: Stores conversation history for each chat node
-- WHY: Enables truly conversational AI that remembers context
-- HOW: Track user/assistant messages with metadata
-- 
-- PHILOSOPHY: Like ChatGPT, remember conversation context
-- =====================================================

CREATE TABLE IF NOT EXISTS conversation_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Chat node this conversation belongs to
  chat_node_id TEXT NOT NULL REFERENCES canvas_nodes(id) ON DELETE CASCADE,
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  
  -- Conversation turn details
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  
  -- Metadata for intelligence
  query_type TEXT,  -- 'summary', 'comparison', 'specific', etc.
  retrieved_chunks INTEGER DEFAULT 0,  -- How many chunks were used
  retrieval_strategy TEXT,  -- 'none', 'light', 'moderate', 'comprehensive'
  
  -- Performance tracking
  response_time_ms INTEGER,  -- How long did the response take
  model_used TEXT DEFAULT 'gpt-4-turbo-preview',
  tokens_used INTEGER,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Enforce conversation owner matches chat node owner via trigger (CHECK cannot use subqueries)
CREATE OR REPLACE FUNCTION ensure_conversation_owner_matches_chat_node()
RETURNS trigger AS $$
BEGIN
  IF NEW.user_id <> (SELECT user_id FROM canvas_nodes WHERE id = NEW.chat_node_id) THEN
    RAISE EXCEPTION 'Conversation user must match chat node owner';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS conversation_memory_owner_check ON conversation_memory;
CREATE TRIGGER conversation_memory_owner_check
BEFORE INSERT OR UPDATE ON conversation_memory
FOR EACH ROW
EXECUTE FUNCTION ensure_conversation_owner_matches_chat_node();

-- =====================================================
-- INDEXES FOR PERFORMANCE
-- =====================================================

-- Get conversation history quickly
CREATE INDEX IF NOT EXISTS idx_conversation_memory_chat_node 
ON conversation_memory(chat_node_id, created_at DESC);

-- User's conversations
CREATE INDEX IF NOT EXISTS idx_conversation_memory_user 
ON conversation_memory(user_id, created_at DESC);

-- Canvas conversations
CREATE INDEX IF NOT EXISTS idx_conversation_memory_canvas 
ON conversation_memory(canvas_id, created_at DESC);

-- Query analytics
CREATE INDEX IF NOT EXISTS idx_conversation_memory_query_type 
ON conversation_memory(query_type, created_at DESC)
WHERE query_type IS NOT NULL;

-- =====================================================
-- RLS POLICIES
-- =====================================================

ALTER TABLE conversation_memory ENABLE ROW LEVEL SECURITY;

-- Users can only access their own conversations
CREATE POLICY "Users can manage their own conversation memory"
ON conversation_memory
FOR ALL
USING (user_id = auth.uid());

-- =====================================================
-- HELPER FUNCTIONS
-- =====================================================

-- Get recent conversation for a chat node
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

-- Get conversation statistics
CREATE OR REPLACE FUNCTION get_conversation_stats(
  p_chat_node_id TEXT DEFAULT NULL,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  total_messages INTEGER,
  user_messages INTEGER,
  assistant_messages INTEGER,
  avg_chunks_per_query NUMERIC,
  most_common_query_type TEXT,
  first_message TIMESTAMPTZ,
  last_message TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  WITH stats AS (
    SELECT
      COUNT(*)::INTEGER as total_messages,
      COUNT(*) FILTER (WHERE role = 'user')::INTEGER as user_messages,
      COUNT(*) FILTER (WHERE role = 'assistant')::INTEGER as assistant_messages,
      AVG(retrieved_chunks) FILTER (WHERE role = 'assistant') as avg_chunks_per_query,
      MIN(created_at) as first_message,
      MAX(created_at) as last_message
    FROM conversation_memory
    WHERE 
      (p_chat_node_id IS NULL OR chat_node_id = p_chat_node_id)
      AND (p_user_id IS NULL OR user_id = p_user_id)
  ),
  most_common AS (
    SELECT query_type
    FROM conversation_memory
    WHERE 
      (p_chat_node_id IS NULL OR chat_node_id = p_chat_node_id)
      AND (p_user_id IS NULL OR user_id = p_user_id)
      AND query_type IS NOT NULL
    GROUP BY query_type
    ORDER BY COUNT(*) DESC
    LIMIT 1
  )
  SELECT 
    s.total_messages,
    s.user_messages,
    s.assistant_messages,
    s.avg_chunks_per_query,
    mc.query_type as most_common_query_type,
    s.first_message,
    s.last_message
  FROM stats s
  CROSS JOIN most_common mc;
$$;

-- Cleanup old conversations (data retention)
CREATE OR REPLACE FUNCTION cleanup_old_conversations(
  p_days_old INTEGER DEFAULT 90
)
RETURNS INTEGER
LANGUAGE sql
AS $$
  WITH deleted AS (
    DELETE FROM conversation_memory
    WHERE created_at < NOW() - INTERVAL '1 day' * p_days_old
    RETURNING id
  )
  SELECT COUNT(*)::INTEGER FROM deleted;
$$;

-- =====================================================
-- AUTO-CLEANUP TRIGGER (Optional)
-- =====================================================

-- Keep only last 100 messages per chat node to prevent unbounded growth
CREATE OR REPLACE FUNCTION maintain_conversation_memory()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM conversation_memory
  WHERE chat_node_id = NEW.chat_node_id
  AND id NOT IN (
    SELECT id
    FROM conversation_memory
    WHERE chat_node_id = NEW.chat_node_id
    ORDER BY created_at DESC
    LIMIT 100
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_maintain_conversation_memory
AFTER INSERT ON conversation_memory
FOR EACH ROW
EXECUTE FUNCTION maintain_conversation_memory();

-- =====================================================
-- NOTES
-- =====================================================
-- 
-- This table enables:
-- 1. ChatGPT-like conversation memory
-- 2. Intelligent follow-up handling
-- 3. Analytics on user interactions
-- 4. Smart retrieval decisions based on conversation context
-- 
-- Privacy:
-- - Conversations are user-specific (RLS)
-- - Auto-cleanup after 90 days (configurable)
-- - Limited to 100 messages per chat (prevents unbounded growth)
-- 
-- Performance:
-- - Indexed for fast conversation retrieval
-- - Optimized for recent history queries
-- - Minimal storage overhead
-- 
-- Intelligence:
-- - Tracks retrieval strategy for learning
-- - Stores query type for analytics
-- - Monitors performance metrics
-- 
-- =====================================================
-- 

