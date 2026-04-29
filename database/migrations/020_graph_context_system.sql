-- =====================================================
-- GRAPH-BASED CONTEXT MANAGEMENT SYSTEM
-- Phase 1: Extend existing tables for vector embeddings
-- and graph-aware context retrieval
-- =====================================================

-- =====================================================
-- EXTEND CANVAS_NODES TABLE
-- Add vector embeddings and structural data
-- =====================================================

-- Add embedding and metadata columns
ALTER TABLE canvas_nodes 
  ADD COLUMN IF NOT EXISTS embedding vector(1536),
  ADD COLUMN IF NOT EXISTS type_embedding vector(32),
  ADD COLUMN IF NOT EXISTS positional_code vector(128),
  ADD COLUMN IF NOT EXISTS text_content TEXT,
  ADD COLUMN IF NOT EXISTS chunk_index INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS size_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS last_interacted_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS graph_id UUID;

-- Create indexes for vector similarity search (HNSW for performance)
CREATE INDEX IF NOT EXISTS idx_canvas_nodes_embedding 
  ON canvas_nodes USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_canvas_nodes_type_embedding 
  ON canvas_nodes USING hnsw (type_embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_canvas_nodes_graph_id 
  ON canvas_nodes(graph_id);

CREATE INDEX IF NOT EXISTS idx_canvas_nodes_last_interacted 
  ON canvas_nodes(last_interacted_at DESC);

CREATE INDEX IF NOT EXISTS idx_canvas_nodes_text_content 
  ON canvas_nodes USING gin(to_tsvector('english', COALESCE(text_content, '')));

-- =====================================================
-- EXTEND CANVAS_EDGES TABLE
-- Add weight and metadata for edge scoring
-- =====================================================

-- Add weight and relationship metadata
ALTER TABLE canvas_edges 
  ADD COLUMN IF NOT EXISTS weight FLOAT DEFAULT 0.5,
  ADD COLUMN IF NOT EXISTS topic_cluster_id UUID,
  ADD COLUMN IF NOT EXISTS last_interacted_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES profiles(id);

-- Add constraint for weight range [0, 1]
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE c.contype = 'c'
      AND c.conname = 'weight_range'
      AND n.nspname = 'public'
      AND t.relname = 'canvas_edges'
  ) THEN
    ALTER TABLE public.canvas_edges
      ADD CONSTRAINT weight_range CHECK (weight >= 0 AND weight <= 1);
  END IF;
END;
$$;

-- Create indexes for weighted filtering
CREATE INDEX IF NOT EXISTS idx_canvas_edges_weight 
  ON canvas_edges(weight);

CREATE INDEX IF NOT EXISTS idx_canvas_edges_last_interacted 
  ON canvas_edges(last_interacted_at DESC);

CREATE INDEX IF NOT EXISTS idx_canvas_edges_topic_cluster 
  ON canvas_edges(topic_cluster_id) WHERE topic_cluster_id IS NOT NULL;

-- =====================================================
-- CREATE GRAPH_COMMUNITIES TABLE
-- Track connected subgraphs and their summaries
-- =====================================================

CREATE TABLE IF NOT EXISTS graph_communities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  membership_nodes TEXT[] NOT NULL DEFAULT '{}',
  summary_text TEXT,
  summary_embedding vector(1536),
  node_count INTEGER DEFAULT 0,
  last_updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  -- Metadata
  metadata JSONB DEFAULT '{}'::jsonb
);

-- Indexes for graph communities
CREATE INDEX IF NOT EXISTS idx_graph_communities_canvas_id 
  ON graph_communities(canvas_id);

CREATE INDEX IF NOT EXISTS idx_graph_communities_summary_embedding 
  ON graph_communities USING hnsw (summary_embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_graph_communities_last_updated 
  ON graph_communities(last_updated_at DESC);

-- GIN index for membership array searches
CREATE INDEX IF NOT EXISTS idx_graph_communities_membership 
  ON graph_communities USING gin(membership_nodes);

-- =====================================================
-- CREATE CONTEXT_QUERIES TABLE
-- Track context retrieval for debugging and provenance
-- =====================================================

CREATE TABLE IF NOT EXISTS context_queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  chat_node_id TEXT NOT NULL,
  query_text TEXT NOT NULL,
  query_embedding vector(1536),
  intent_category TEXT,
  intent_confidence FLOAT,
  
  -- Context retrieval results
  context_nodes JSONB DEFAULT '[]'::jsonb, -- Array of {node_id, score, reason, decision}
  traversal_metadata JSONB DEFAULT '{}'::jsonb, -- {radius, nodesVisited, timeMs, etc}
  
  -- Fusion weights used
  fusion_weights JSONB DEFAULT '{}'::jsonb, -- {memory, documents, graph}
  
  -- Performance metrics
  retrieval_time_ms INTEGER,
  total_tokens INTEGER,
  
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Indexes for context queries
CREATE INDEX IF NOT EXISTS idx_context_queries_canvas_id 
  ON context_queries(canvas_id);

CREATE INDEX IF NOT EXISTS idx_context_queries_chat_node_id 
  ON context_queries(chat_node_id);

CREATE INDEX IF NOT EXISTS idx_context_queries_created_at 
  ON context_queries(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_context_queries_user_id 
  ON context_queries(user_id);

CREATE INDEX IF NOT EXISTS idx_context_queries_intent 
  ON context_queries(intent_category) WHERE intent_category IS NOT NULL;

-- =====================================================
-- ROW LEVEL SECURITY POLICIES
-- =====================================================

-- Graph Communities RLS
ALTER TABLE graph_communities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own graph communities" ON graph_communities;
CREATE POLICY "Users can view their own graph communities"
  ON graph_communities FOR SELECT
  USING (
    canvas_id IN (
      SELECT id FROM canvases WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can manage their own graph communities" ON graph_communities;
CREATE POLICY "Users can manage their own graph communities"
  ON graph_communities FOR ALL
  USING (
    canvas_id IN (
      SELECT id FROM canvases WHERE user_id = auth.uid()
    )
  );

-- Context Queries RLS
ALTER TABLE context_queries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own context queries" ON context_queries;
CREATE POLICY "Users can view their own context queries"
  ON context_queries FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can create their own context queries" ON context_queries;
CREATE POLICY "Users can create their own context queries"
  ON context_queries FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- =====================================================
-- HELPER FUNCTIONS
-- =====================================================

-- Function to calculate cosine similarity
CREATE OR REPLACE FUNCTION cosine_similarity(a vector, b vector)
RETURNS float
LANGUAGE plpgsql
IMMUTABLE STRICT PARALLEL SAFE
AS $$
BEGIN
  RETURN 1 - (a <=> b);
END;
$$;

-- Function to update last_interacted_at on edge events
CREATE OR REPLACE FUNCTION update_edge_interaction_time()
RETURNS TRIGGER AS $$
BEGIN
  -- Update both nodes connected by this edge
  UPDATE canvas_nodes 
  SET last_interacted_at = NOW()
  WHERE id IN (NEW.source_node_id, NEW.target_node_id);
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update interaction time on edge creation
DROP TRIGGER IF EXISTS trigger_edge_interaction_time ON canvas_edges;
CREATE TRIGGER trigger_edge_interaction_time
  AFTER INSERT OR UPDATE ON canvas_edges
  FOR EACH ROW
  EXECUTE FUNCTION update_edge_interaction_time();

-- Function to auto-update graph community timestamps
CREATE OR REPLACE FUNCTION update_graph_community_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.last_updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for graph communities
DROP TRIGGER IF EXISTS trigger_update_graph_community_timestamp ON graph_communities;
CREATE TRIGGER trigger_update_graph_community_timestamp
  BEFORE UPDATE ON graph_communities
  FOR EACH ROW
  EXECUTE FUNCTION update_graph_community_timestamp();

-- =====================================================
-- COMMENTS FOR DOCUMENTATION
-- =====================================================

COMMENT ON COLUMN canvas_nodes.embedding IS 
  'Vector embedding (1536d) of node text content for semantic similarity search';

COMMENT ON COLUMN canvas_nodes.type_embedding IS 
  'Small vector (32d) encoding node type for structural similarity';

COMMENT ON COLUMN canvas_nodes.positional_code IS 
  'Positional encoding (128d) based on graph structure and layout';

COMMENT ON COLUMN canvas_nodes.graph_id IS 
  'ID of connected component / community this node belongs to';

COMMENT ON COLUMN canvas_edges.weight IS 
  'Edge weight [0,1] for context routing. 1.0=strong, 0.0=weak';

COMMENT ON TABLE graph_communities IS 
  'Connected components within a canvas with summary embeddings';

COMMENT ON TABLE context_queries IS 
  'Audit log of context retrieval queries for debugging and provenance';
