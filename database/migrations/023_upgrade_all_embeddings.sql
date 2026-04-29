-- =====================================================
-- UPGRADE ALL EMBEDDING DIMENSIONS FROM 1536 TO 2000
-- 
-- WHAT: Updates ALL vector columns across the database
-- WHY: Unified embedding model upgrade to text-embedding-3-large
-- NOTE: HNSW index max is 2000 dimensions
-- 
-- TABLES AFFECTED:
-- 1. canvas_nodes.embedding
-- 2. graph_communities.summary_embedding
-- 3. context_queries.query_embedding
-- 4. conversation_turns.embedding (if exists)
-- 5. conversation_memory.embedding (if exists)
-- 6. conversation_entities.embedding (if exists)
-- 7. conversation_topic_clusters.centroid_embedding (if exists)
-- =====================================================

-- =====================================================
-- STEP 1: CANVAS_NODES TABLE
-- =====================================================

-- Drop the HNSW index first
DROP INDEX IF EXISTS idx_canvas_nodes_embedding;

-- Truncate embedding data (will be re-generated)
UPDATE canvas_nodes SET embedding = NULL WHERE embedding IS NOT NULL;

-- Alter the column type
ALTER TABLE canvas_nodes 
  ALTER COLUMN embedding TYPE vector(2000);

-- Recreate HNSW index
CREATE INDEX idx_canvas_nodes_embedding 
  ON canvas_nodes USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Update comment
COMMENT ON COLUMN canvas_nodes.embedding IS 
  'Vector embedding (2000d) from text-embedding-3-large for semantic similarity search';

-- =====================================================
-- STEP 2: GRAPH_COMMUNITIES TABLE
-- =====================================================

DROP INDEX IF EXISTS idx_graph_communities_summary_embedding;

UPDATE graph_communities SET summary_embedding = NULL WHERE summary_embedding IS NOT NULL;

ALTER TABLE graph_communities 
  ALTER COLUMN summary_embedding TYPE vector(2000);

CREATE INDEX idx_graph_communities_summary_embedding 
  ON graph_communities USING hnsw (summary_embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- =====================================================
-- STEP 3: CONTEXT_QUERIES TABLE
-- =====================================================

UPDATE context_queries SET query_embedding = NULL WHERE query_embedding IS NOT NULL;

ALTER TABLE context_queries 
  ALTER COLUMN query_embedding TYPE vector(2000);

-- =====================================================
-- STEP 4: CONVERSATION_TURNS TABLE (if exists)
-- =====================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'conversation_turns' AND column_name = 'embedding'
  ) THEN
    UPDATE conversation_turns SET embedding = NULL WHERE embedding IS NOT NULL;
    ALTER TABLE conversation_turns ALTER COLUMN embedding TYPE vector(2000);
    RAISE NOTICE 'Updated conversation_turns.embedding to 2000 dimensions';
  END IF;
END;
$$;

-- =====================================================
-- STEP 5: CONVERSATION_MEMORY TABLE (if exists)
-- =====================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'conversation_memory' AND column_name = 'embedding'
  ) THEN
    UPDATE conversation_memory SET embedding = NULL WHERE embedding IS NOT NULL;
    ALTER TABLE conversation_memory ALTER COLUMN embedding TYPE vector(2000);
    RAISE NOTICE 'Updated conversation_memory.embedding to 2000 dimensions';
  END IF;
END;
$$;

-- =====================================================
-- STEP 6: CONVERSATION_ENTITIES TABLE (if exists)
-- =====================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'conversation_entities' AND column_name = 'embedding'
  ) THEN
    UPDATE conversation_entities SET embedding = NULL WHERE embedding IS NOT NULL;
    ALTER TABLE conversation_entities ALTER COLUMN embedding TYPE vector(2000);
    RAISE NOTICE 'Updated conversation_entities.embedding to 2000 dimensions';
  END IF;
END;
$$;

-- =====================================================
-- STEP 7: CONVERSATION_TOPIC_CLUSTERS TABLE (if exists)
-- =====================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'conversation_topic_clusters' AND column_name = 'centroid_embedding'
  ) THEN
    UPDATE conversation_topic_clusters SET centroid_embedding = NULL WHERE centroid_embedding IS NOT NULL;
    ALTER TABLE conversation_topic_clusters ALTER COLUMN centroid_embedding TYPE vector(2000);
    RAISE NOTICE 'Updated conversation_topic_clusters.centroid_embedding to 2000 dimensions';
  END IF;
END;
$$;

-- =====================================================
-- VERIFICATION
-- =====================================================

DO $$
BEGIN
  RAISE NOTICE '---------------------------------------';
  RAISE NOTICE 'Migration 023_upgrade_all_embeddings.sql completed';
  RAISE NOTICE '---------------------------------------';
  RAISE NOTICE 'All embedding columns upgraded to 2000 dimensions';
  RAISE NOTICE 'Existing embeddings have been cleared and need re-generation';
  RAISE NOTICE '---------------------------------------';
END;
$$;
