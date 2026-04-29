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
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  -- Ensure node belongs to canvas owner
  CONSTRAINT node_belongs_to_canvas_owner CHECK (
    user_id = (SELECT user_id FROM canvases WHERE id = canvas_id)
  )
);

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
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  -- Foreign keys to nodes (optional - allows orphaned edges to be cleaned up)
  CONSTRAINT edge_belongs_to_canvas_owner CHECK (
    user_id = (SELECT user_id FROM canvases WHERE id = canvas_id)
  )
);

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

