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
  
  -- Note: User ownership validation is handled by RLS policies and foreign key constraints
);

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
LANGUAGE plpgsql
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  WITH deleted AS (
    DELETE FROM conversation_memory
    WHERE created_at < NOW() - INTERVAL '1 day' * p_days_old
    RETURNING id
  )
  SELECT COUNT(*) INTO deleted_count FROM deleted;
  
  RETURN deleted_count;
END;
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

