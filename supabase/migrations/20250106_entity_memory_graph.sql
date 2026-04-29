-- =====================================================
-- ENTITY MEMORY GRAPH & TOPIC CLUSTERING
-- Mathematical Context Retention (ChatGPT-5 Level)
-- =====================================================

-- 1. ENTITY MEMORY TABLE
-- Stores extracted entities (Jarvis, Tony Stark, FlowSurf, etc.)
CREATE TABLE IF NOT EXISTS conversation_entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Identity
  entity_name TEXT NOT NULL,
  entity_type TEXT NOT NULL, -- 'person', 'organization', 'product', 'concept', 'location', 'ai_system'
  canonical_form TEXT NOT NULL, -- normalized name (e.g., "J.A.R.V.I.S" -> "Jarvis")
  
  -- Context
  conversation_id TEXT NOT NULL, -- chatNodeId
  user_id UUID NOT NULL,
  canvas_id UUID NOT NULL,
  topic_cluster TEXT NOT NULL, -- 'flowsurf_architecture', 'iron_man_universe', etc.
  
  -- Semantic
  embedding vector(1536), -- OpenAI text-embedding-3-small
  description TEXT, -- "AI assistant built by Tony Stark"
  
  -- Relationships
  related_to UUID[], -- array of entity IDs (Tony Stark -> [Jarvis, Iron Man])
  mentioned_in_message_id TEXT, -- original message ID where entity appeared
  
  -- Metadata
  confidence FLOAT DEFAULT 1.0, -- NER confidence score
  mention_count INTEGER DEFAULT 1, -- how many times mentioned
  first_mentioned_at TIMESTAMPTZ DEFAULT NOW(),
  last_mentioned_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Indexes for fast lookup
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for entity retrieval
CREATE INDEX idx_entities_conversation ON conversation_entities(conversation_id);
CREATE INDEX idx_entities_topic ON conversation_entities(topic_cluster);
CREATE INDEX idx_entities_canvas ON conversation_entities(canvas_id);
CREATE INDEX idx_entities_name ON conversation_entities(entity_name);
CREATE INDEX idx_entities_updated ON conversation_entities(last_mentioned_at DESC);

-- Vector similarity search index
CREATE INDEX idx_entities_embedding ON conversation_entities 
USING ivfflat (embedding vector_cosine_ops) 
WITH (lists = 100);

-- =====================================================
-- 2. TOPIC CLUSTERS TABLE
-- Tracks conversation topic shifts (FlowSurf -> Iron Man)
-- =====================================================

CREATE TABLE IF NOT EXISTS conversation_topic_clusters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Identity
  cluster_name TEXT NOT NULL, -- 'iron_man_universe', 'flowsurf_technical', etc.
  conversation_id TEXT NOT NULL,
  user_id UUID NOT NULL,
  canvas_id UUID NOT NULL,
  
  -- Semantic
  centroid_embedding vector(1536), -- μₖ = average of all message embeddings in cluster
  representative_keywords TEXT[], -- ['Jarvis', 'Tony Stark', 'arc reactor']
  
  -- Statistics
  message_count INTEGER DEFAULT 0,
  entity_count INTEGER DEFAULT 0,
  
  -- Time range
  started_at TIMESTAMPTZ DEFAULT NOW(),
  last_active_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Status
  is_active BOOLEAN DEFAULT TRUE,
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_topic_clusters_conversation ON conversation_topic_clusters(conversation_id);
CREATE INDEX idx_topic_clusters_canvas ON conversation_topic_clusters(canvas_id);
CREATE INDEX idx_topic_clusters_active ON conversation_topic_clusters(is_active, last_active_at DESC);

-- Vector similarity for topic matching
CREATE INDEX idx_topic_clusters_embedding ON conversation_topic_clusters 
USING ivfflat (centroid_embedding vector_cosine_ops) 
WITH (lists = 50);

-- =====================================================
-- 3. COREFERENCE LINKS TABLE
-- Tracks pronoun → entity mappings ("it" -> Jarvis)
-- =====================================================

CREATE TABLE IF NOT EXISTS conversation_coreferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Reference
  conversation_id TEXT NOT NULL,
  message_id TEXT NOT NULL, -- message containing the pronoun
  pronoun TEXT NOT NULL, -- 'it', 'he', 'she', 'they', 'that', 'this'
  pronoun_position INTEGER, -- word index in message
  
  -- Resolution
  resolved_entity_id UUID REFERENCES conversation_entities(id),
  resolved_entity_name TEXT NOT NULL,
  confidence FLOAT NOT NULL, -- similarity score
  
  -- Context
  topic_cluster TEXT NOT NULL,
  resolution_method TEXT, -- 'semantic_similarity', 'graph_connectivity', 'recency'
  
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_coreferences_conversation ON conversation_coreferences(conversation_id);
CREATE INDEX idx_coreferences_message ON conversation_coreferences(message_id);

-- =====================================================
-- 4. HELPER FUNCTIONS
-- =====================================================

-- Update entity mention count
CREATE OR REPLACE FUNCTION increment_entity_mentions()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE conversation_entities
  SET 
    mention_count = mention_count + 1,
    last_mentioned_at = NOW(),
    updated_at = NOW()
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers
CREATE TRIGGER trigger_entities_updated_at
  BEFORE UPDATE ON conversation_entities
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trigger_topic_clusters_updated_at
  BEFORE UPDATE ON conversation_topic_clusters
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- 5. GRANT PERMISSIONS (if using RLS)
-- =====================================================

-- Allow authenticated users to manage their entities
ALTER TABLE conversation_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_topic_clusters ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_coreferences ENABLE ROW LEVEL SECURITY;

-- Policies (adjust based on your auth setup)
CREATE POLICY "Users can view their own entities"
  ON conversation_entities FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own entities"
  ON conversation_entities FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own entities"
  ON conversation_entities FOR UPDATE
  USING (auth.uid() = user_id);

-- Similar policies for other tables
CREATE POLICY "Users can view their own topic clusters"
  ON conversation_topic_clusters FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can manage their own topic clusters"
  ON conversation_topic_clusters FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view their own coreferences"
  ON conversation_coreferences FOR ALL
  USING (TRUE); -- Allow all authenticated users for now

-- =====================================================
-- MIGRATION COMPLETE
-- =====================================================

COMMENT ON TABLE conversation_entities IS 'Entity memory graph for contextual intelligence (Jarvis, Tony Stark, etc.)';
COMMENT ON TABLE conversation_topic_clusters IS 'Topic clustering for conversation pivot detection (FlowSurf -> Iron Man)';
COMMENT ON TABLE conversation_coreferences IS 'Pronoun resolution tracking ("it" -> Jarvis)';
