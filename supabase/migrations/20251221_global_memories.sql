-- =====================================================
-- GLOBAL MEMORY SYSTEM
-- 
-- Stores extracted semantic memories (facts, preferences, connections)
-- with global scope (per user) rather than canvas scope.
-- 
-- Features:
-- - Vector embeddings for semantic search
-- - Confidence scoring (0-100)
-- - Usage-based decay (last_accessed_at, usage_count)
-- - Incognito mode support (is_incognito on canvases)
-- =====================================================

-- 1. Add Incognito Mode to Canvases
ALTER TABLE canvases 
ADD COLUMN IF NOT EXISTS is_incognito BOOLEAN DEFAULT FALSE;

COMMENT ON COLUMN canvases.is_incognito IS 'If true, memories are not extracted from this canvas, and global memory retrieval may be restricted.';

-- 2. Create Global Memories Table
CREATE TABLE IF NOT EXISTS global_memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Ownership
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  
  -- Content
  content TEXT NOT NULL,
  embedding vector(1536), -- text-embedding-3-large
  
  -- Classification
  memory_type TEXT NOT NULL CHECK (memory_type IN ('fact', 'preference', 'question', 'connection', 'general')),
  
  -- Metadata & Confidence
  source_canvas_id UUID REFERENCES canvases(id) ON DELETE SET NULL, -- Traceability
  confidence_score INTEGER DEFAULT 100 CHECK (confidence_score >= 0 AND confidence_score <= 100),
  
  -- Status & Verification
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'archived', 'deleted')),
  is_user_verified BOOLEAN DEFAULT FALSE, -- "Thumbed Up" / Manually edited
  
  -- Decay & Usage
  usage_count INTEGER DEFAULT 0,
  last_accessed_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Extended Metadata
  metadata JSONB DEFAULT '{}', -- {original_text, entities: [], keywords: []}
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- INDEXES
-- =====================================================

-- Semantic Search Index
CREATE INDEX IF NOT EXISTS idx_global_memories_embedding
ON global_memories 
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100)
WHERE embedding IS NOT NULL;

-- Fast User Retrieval
CREATE INDEX IF NOT EXISTS idx_global_memories_user
ON global_memories(user_id, status);

-- Decay/Maintenance Index
CREATE INDEX IF NOT EXISTS idx_global_memories_decay
ON global_memories(last_accessed_at ASC)
WHERE status = 'active';

-- Type Filtering
CREATE INDEX IF NOT EXISTS idx_global_memories_type
ON global_memories(user_id, memory_type);

-- =====================================================
-- RLS POLICIES
-- =====================================================

ALTER TABLE global_memories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own global memories" ON global_memories;
CREATE POLICY "Users can view their own global memories"
ON global_memories FOR SELECT
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert their own global memories" ON global_memories;
CREATE POLICY "Users can insert their own global memories"
ON global_memories FOR INSERT
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update their own global memories" ON global_memories;
CREATE POLICY "Users can update their own global memories"
ON global_memories FOR UPDATE
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete their own global memories" ON global_memories;
CREATE POLICY "Users can delete their own global memories"
ON global_memories FOR DELETE
USING (user_id = auth.uid());

-- =====================================================
-- HELPER FUNCTIONS
-- =====================================================

-- Search Global Memories
-- Search Global Memories
CREATE OR REPLACE FUNCTION search_global_memories(
  p_user_id UUID,
  p_query_embedding vector(1536),
  p_match_threshold FLOAT,
  p_match_count INT,
  p_min_confidence INT DEFAULT 50
)
RETURNS TABLE (
  id UUID,
  content TEXT,
  memory_type TEXT,
  similarity FLOAT,
  confidence_score INT,
  last_accessed_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    gm.id,
    gm.content,
    gm.memory_type,
    1 - (gm.embedding <=> p_query_embedding) AS similarity,
    gm.confidence_score,
    gm.last_accessed_at
  FROM global_memories gm
  WHERE gm.user_id = p_user_id
    AND gm.status = 'active'
    AND gm.confidence_score >= p_min_confidence
    AND 1 - (gm.embedding <=> p_query_embedding) > p_match_threshold
  ORDER BY similarity DESC
  LIMIT p_match_count;
$$;

-- Reinforce Memory (Record Usage)
CREATE OR REPLACE FUNCTION reinforce_global_memory(p_memory_id UUID, p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE global_memories
  SET 
    usage_count = usage_count + 1,
    last_accessed_at = NOW()
  WHERE id = p_memory_id
    AND user_id = p_user_id;
END;
$$;
