-- =====================================================
-- CANVAS IMPORTS TABLE
-- Tracks import relationships between canvases for live sync
-- =====================================================
-- Canvas B imports Canvas A → creates reference relationship
-- Canvas B will sync and show Canvas A's content
-- =====================================================

CREATE TABLE IF NOT EXISTS canvas_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- The canvas that contains the import (destination)
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  
  -- The canvas being imported (source)
  source_canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  
  -- User who created the import
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  
  -- Position offset for imported content in the destination canvas
  offset_x DECIMAL DEFAULT 0,
  offset_y DECIMAL DEFAULT 0,
  
  -- Track when last synced
  last_synced_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  -- Prevent duplicate imports of the same canvas
  UNIQUE(canvas_id, source_canvas_id)
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_canvas_imports_canvas_id ON canvas_imports(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_imports_source_canvas_id ON canvas_imports(source_canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_imports_user_id ON canvas_imports(user_id);

-- =====================================================
-- IMPORTED NODES TRACKING
-- Tracks which nodes in a canvas are imported from another canvas
-- This allows us to know which nodes to update when source changes
-- =====================================================

CREATE TABLE IF NOT EXISTS imported_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- The canvas containing this imported node (destination)
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  
  -- The import relationship this node belongs to
  import_id UUID NOT NULL REFERENCES canvas_imports(id) ON DELETE CASCADE,
  
  -- The source canvas this node comes from
  source_canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  
  -- The node ID in the destination canvas (current canvas)
  node_id TEXT NOT NULL,
  
  -- The original node ID in the source canvas
  source_node_id TEXT NOT NULL,
  
  -- Track when this specific node was last synced
  last_synced_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  -- Each node can only be imported once per canvas
  UNIQUE(canvas_id, node_id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_imported_nodes_canvas_id ON imported_nodes(canvas_id);
CREATE INDEX IF NOT EXISTS idx_imported_nodes_import_id ON imported_nodes(import_id);
CREATE INDEX IF NOT EXISTS idx_imported_nodes_source_canvas_id ON imported_nodes(source_canvas_id);
CREATE INDEX IF NOT EXISTS idx_imported_nodes_node_id ON imported_nodes(node_id);

-- =====================================================
-- HELPER FUNCTION: Get all source canvases (including nested)
-- Resolves nested imports: B imports A, A imports C → returns [A, C]
-- =====================================================

CREATE OR REPLACE FUNCTION get_all_source_canvases(target_canvas_id UUID)
RETURNS TABLE(source_canvas_id UUID, depth INTEGER) AS $$
BEGIN
  RETURN QUERY
  WITH RECURSIVE import_chain AS (
    -- Base case: direct imports
    SELECT 
      ci.source_canvas_id,
      1 as depth
    FROM canvas_imports ci
    WHERE ci.canvas_id = target_canvas_id
    
    UNION ALL
    
    -- Recursive case: imports of imports
    SELECT 
      ci.source_canvas_id,
      ic.depth + 1
    FROM canvas_imports ci
    INNER JOIN import_chain ic ON ci.canvas_id = ic.source_canvas_id
    WHERE ic.depth < 10  -- Prevent infinite loops (max 10 levels deep)
  )
  SELECT DISTINCT
    ic.source_canvas_id,
    MIN(ic.depth) as depth
  FROM import_chain ic
  GROUP BY ic.source_canvas_id
  ORDER BY depth;
END;
$$ LANGUAGE plpgsql;

