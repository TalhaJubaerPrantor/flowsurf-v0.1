-- =====================================================
-- MEMORY SYSTEM MIGRATION - Long-term memory summaries
-- =====================================================

-- Long-term memory summaries table
-- Stores compressed summaries of conversation clusters
CREATE TABLE IF NOT EXISTS conversation_memory_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  conversation_id TEXT NOT NULL,  -- chat_node_id
  summary TEXT NOT NULL,  -- LLM-generated summary of message cluster
  embedding vector(1536),  -- Averaged embedding for semantic retrieval
  importance FLOAT DEFAULT 0.5 CHECK (importance >= 0 AND importance <= 1),
  time_range_start TIMESTAMPTZ NOT NULL,
  time_range_end TIMESTAMPTZ NOT NULL,
  message_count INTEGER DEFAULT 0,  -- How many messages compressed
  topics TEXT[] DEFAULT '{}',  -- Extracted topics
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  
  CONSTRAINT fk_user FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Indexes for fast retrieval
CREATE INDEX IF NOT EXISTS idx_memory_summaries_user 
  ON conversation_memory_summaries(user_id);
  
CREATE INDEX IF NOT EXISTS idx_memory_summaries_conversation 
  ON conversation_memory_summaries(conversation_id);
  
CREATE INDEX IF NOT EXISTS idx_memory_summaries_importance 
  ON conversation_memory_summaries(importance DESC);

CREATE INDEX IF NOT EXISTS idx_memory_summaries_created 
  ON conversation_memory_summaries(created_at DESC);

-- Vector search on summaries (for semantic retrieval)
CREATE INDEX IF NOT EXISTS idx_memory_summaries_embedding 
  ON conversation_memory_summaries 
  USING ivfflat (embedding vector_cosine_ops) 
  WITH (lists = 100);

-- Add importance and entities columns to existing conversation_memory table
ALTER TABLE conversation_memory 
  ADD COLUMN IF NOT EXISTS importance FLOAT DEFAULT 0.5 CHECK (importance >= 0 AND importance <= 1);

ALTER TABLE conversation_memory 
  ADD COLUMN IF NOT EXISTS entities TEXT[];

-- Index for importance-based queries
CREATE INDEX IF NOT EXISTS idx_conversation_memory_importance 
  ON conversation_memory(importance DESC) 
  WHERE importance > 0.7;

COMMENT ON TABLE conversation_memory_summaries IS 'Long-term compressed memory summaries for conversation continuity';
COMMENT ON COLUMN conversation_memory_summaries.importance IS 'Importance score (0-1): >0.7 = pinned, <0.3 = likely to be pruned';
COMMENT ON COLUMN conversation_memory_summaries.embedding IS 'Averaged embedding of all messages in the cluster for semantic retrieval';
