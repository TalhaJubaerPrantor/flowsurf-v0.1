-- =====================================================
-- ENRICHED CONVERSATION TURNS STORAGE
-- 
-- Stores conversation turns with semantic enrichment:
-- - Raw & cleaned content
-- - Vector embeddings for semantic search
-- - Intent classification
-- - Importance scoring
-- - Metadata for analytics
-- 
-- This is the cognitive memory layer that powers:
-- - Context-aware retrieval
-- - Intent-based weighting
-- - Long-term memory compression
-- =====================================================

CREATE TABLE IF NOT EXISTS conversation_turns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Conversation context
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  chat_node_id TEXT NOT NULL REFERENCES canvas_nodes(id) ON DELETE CASCADE,
  
  -- Message content (raw and processed)
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content_raw TEXT NOT NULL,  -- original message exactly as sent
  content_clean TEXT,  -- cleaned/preprocessed text (no markup)
  
  -- Semantic enrichment
  embedding vector(1536),  -- text-embedding-3-large embedding for semantic search
  summary TEXT,  -- compressed semantic summary for long-term recall
  
  -- Intelligence metadata
  intent TEXT,  -- {Idea, Research, Coding, Creative, Instruction, General}
  importance FLOAT DEFAULT 0.5 CHECK (importance >= 0 AND importance <= 1),  -- 0-1 weight for retention
  
  -- Additional metadata for analytics
  metadata JSONB DEFAULT '{}',  -- {docs_referenced, topic, tags, context_used, etc.}
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- =====================================================
-- INDEXES FOR PERFORMANCE
-- =====================================================

-- Fast retrieval by chat node (short-term recall)
CREATE INDEX IF NOT EXISTS idx_turns_chat_node
ON conversation_turns(chat_node_id, created_at DESC);

-- Fast retrieval by user + canvas
CREATE INDEX IF NOT EXISTS idx_turns_user_canvas
ON conversation_turns(user_id, canvas_id, created_at DESC);

-- Intent-based filtering for context orchestration
CREATE INDEX IF NOT EXISTS idx_turns_intent
ON conversation_turns(intent, importance DESC)
WHERE intent IS NOT NULL;

-- Vector semantic search (for embedding-based retrieval)
CREATE INDEX IF NOT EXISTS idx_turns_embedding
ON conversation_turns 
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100)
WHERE embedding IS NOT NULL;

-- Importance-based sorting (for intelligent recall)
CREATE INDEX IF NOT EXISTS idx_turns_importance
ON conversation_turns(importance DESC, created_at DESC)
WHERE importance > 0.5;

-- =====================================================
-- RLS POLICIES
-- =====================================================

ALTER TABLE conversation_turns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own turns"
ON conversation_turns
FOR SELECT
USING (user_id = auth.uid());

CREATE POLICY "Users can insert their own turns"
ON conversation_turns
FOR INSERT
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update their own turns"
ON conversation_turns
FOR UPDATE
USING (user_id = auth.uid());

-- =====================================================
-- HELPER FUNCTIONS
-- =====================================================

-- Retrieve turns with semantic weighting (importance + recency)
CREATE OR REPLACE FUNCTION search_conversation_turns(
  p_chat_node_id TEXT,
  p_query_embedding vector(1536),
  p_limit INTEGER DEFAULT 10,
  p_min_importance FLOAT DEFAULT 0.3
)
RETURNS TABLE (
  id UUID,
  role TEXT,
  content_raw TEXT,
  intent TEXT,
  importance FLOAT,
  similarity FLOAT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    ct.id,
    ct.role,
    ct.content_raw,
    ct.intent,
    ct.importance,
    1 - (ct.embedding <=> p_query_embedding)::float AS similarity,
    ct.created_at
  FROM conversation_turns ct
  WHERE ct.chat_node_id = p_chat_node_id
    AND ct.embedding IS NOT NULL
    AND ct.importance >= p_min_importance
  ORDER BY 
    (1 - (ct.embedding <=> p_query_embedding)::float) DESC,  -- similarity first
    ct.importance DESC,  -- then importance
    ct.created_at DESC  -- then recency
  LIMIT p_limit;
$$;

-- Get recent turns (short-term context)
CREATE OR REPLACE FUNCTION get_recent_turns(
  p_chat_node_id TEXT,
  p_limit INTEGER DEFAULT 20,
  p_hours_back INTEGER DEFAULT 24
)
RETURNS TABLE (
  id UUID,
  role TEXT,
  content_raw TEXT,
  intent TEXT,
  importance FLOAT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    id,
    role,
    content_raw,
    intent,
    importance,
    created_at
  FROM conversation_turns
  WHERE chat_node_id = p_chat_node_id
    AND created_at > now() - (p_hours_back || ' hours')::interval
  ORDER BY created_at DESC
  LIMIT p_limit;
$$;

-- Compute importance dynamically based on length + intent
CREATE OR REPLACE FUNCTION compute_message_importance(
  p_content_length INT,
  p_intent TEXT
)
RETURNS FLOAT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  base_importance FLOAT := 0.5;
  length_factor FLOAT;
  intent_weight FLOAT;
BEGIN
  -- Length factor: longer messages tend to be more important
  length_factor := LEAST(1.0, p_content_length::FLOAT / 500.0);
  
  -- Intent weights
  intent_weight := CASE p_intent
    WHEN 'Coding' THEN 0.9
    WHEN 'Research' THEN 0.8
    WHEN 'Idea' THEN 0.7
    WHEN 'Creative' THEN 0.6
    WHEN 'Instruction' THEN 0.8
    WHEN 'General' THEN 0.5
    ELSE 0.5
  END;
  
  RETURN LEAST(1.0, base_importance + length_factor * 0.2 + (intent_weight - 0.5) * 0.3);
END;
$$;

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_turns_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_turns_updated_at
BEFORE UPDATE ON conversation_turns
FOR EACH ROW
EXECUTE FUNCTION update_turns_updated_at();

-- =====================================================
-- COMMENTS
-- =====================================================

COMMENT ON TABLE conversation_turns IS 'Enriched conversation storage with semantic embeddings, intent classification, and importance scoring for intelligent context retrieval.';

COMMENT ON COLUMN conversation_turns.embedding IS 'Vector embedding (1536 dimensions) of content for semantic search. Indexes with ivfflat for fast similarity search.';

COMMENT ON COLUMN conversation_turns.summary IS 'Compressed semantic summary. Enables retrieval of key ideas without processing full content.';

COMMENT ON COLUMN conversation_turns.intent IS 'Query intent classification: Idea|Research|Coding|Creative|Instruction|General. Used for context weighting.';

COMMENT ON COLUMN conversation_turns.importance IS 'Importance weight (0-1). Computed from content length and intent. Used in memory prioritization and retrieval ranking.';

COMMENT ON COLUMN conversation_turns.metadata IS 'JSONB metadata: {docs_referenced, topic_tags, context_sources, tokens_used, response_time_ms, etc.}';

COMMENT ON FUNCTION search_conversation_turns IS 'Vector semantic search with importance weighting. Returns top N most relevant turns by combining semantic similarity + importance.';

COMMENT ON FUNCTION get_recent_turns IS 'Retrieve recent context window for a chat node. Fast short-term recall over specified time range.';

COMMENT ON FUNCTION compute_message_importance IS 'Dynamically compute importance based on content length and intent. Used during message enrichment.';
