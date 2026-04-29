-- Migration: Entity Graph Tables for Semantic Memory Linking
-- Creates tables for entity relationship graph and idea anchors

-- Entity Links Table: stores relationships between entities extracted from conversations
CREATE TABLE IF NOT EXISTS entity_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    canvas_id UUID NOT NULL,
    chat_node_id TEXT NOT NULL,
    source_entity TEXT NOT NULL,
    target_entity TEXT NOT NULL,
    relation TEXT NOT NULL, -- e.g., 'inspired_by', 'supports_implementation_of', 'constrained_by'
    weight FLOAT NOT NULL DEFAULT 0.5, -- relationship strength (0.0 to 1.0)
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, canvas_id, chat_node_id, source_entity, target_entity)
);

-- Idea Anchors Table: canonical nodes for user ideas/projects
CREATE TABLE IF NOT EXISTS idea_anchors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    canvas_id UUID NOT NULL,
    chat_node_id TEXT NOT NULL,
    topic_cluster TEXT NOT NULL,
    summary TEXT NOT NULL,
    entities TEXT[] NOT NULL DEFAULT '{}', -- array of canonical entity names
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, canvas_id, chat_node_id, topic_cluster)
);

-- Indexes for entity_links
CREATE INDEX IF NOT EXISTS idx_entity_links_user_canvas_node 
    ON entity_links(user_id, canvas_id, chat_node_id);

CREATE INDEX IF NOT EXISTS idx_entity_links_source 
    ON entity_links(source_entity);

CREATE INDEX IF NOT EXISTS idx_entity_links_target 
    ON entity_links(target_entity);

CREATE INDEX IF NOT EXISTS idx_entity_links_weight 
    ON entity_links(weight DESC);

-- Indexes for idea_anchors
CREATE INDEX IF NOT EXISTS idx_idea_anchors_user_canvas_node 
    ON idea_anchors(user_id, canvas_id, chat_node_id);

CREATE INDEX IF NOT EXISTS idx_idea_anchors_topic_cluster 
    ON idea_anchors(topic_cluster);

CREATE INDEX IF NOT EXISTS idx_idea_anchors_updated_at 
    ON idea_anchors(updated_at DESC);

-- GIN index for entity array searches
CREATE INDEX IF NOT EXISTS idx_idea_anchors_entities 
    ON idea_anchors USING GIN(entities);

-- Row Level Security
ALTER TABLE entity_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE idea_anchors ENABLE ROW LEVEL SECURITY;

-- Policies for entity_links
CREATE POLICY "Users can view their own entity links"
    ON entity_links FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own entity links"
    ON entity_links FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own entity links"
    ON entity_links FOR UPDATE
    USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own entity links"
    ON entity_links FOR DELETE
    USING (auth.uid() = user_id);

-- Policies for idea_anchors
CREATE POLICY "Users can view their own idea anchors"
    ON idea_anchors FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own idea anchors"
    ON idea_anchors FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own idea anchors"
    ON idea_anchors FOR UPDATE
    USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own idea anchors"
    ON idea_anchors FOR DELETE
    USING (auth.uid() = user_id);

-- Function to get linked entities (graph traversal)
CREATE OR REPLACE FUNCTION get_linked_entities(
    p_user_id UUID,
    p_canvas_id UUID,
    p_chat_node_id TEXT,
    p_entities TEXT[],
    p_max_depth INT DEFAULT 2,
    p_min_weight FLOAT DEFAULT 0.5
)
RETURNS TABLE (entity TEXT, depth INT, weight FLOAT) AS $$
DECLARE
    v_current_entities TEXT[];
    v_next_entities TEXT[];
    v_depth INT := 0;
BEGIN
    -- Initialize with input entities
    v_current_entities := p_entities;
    
    -- Return input entities at depth 0
    RETURN QUERY
    SELECT unnest(p_entities), 0, 1.0::FLOAT;
    
    -- Traverse graph up to max_depth
    WHILE v_depth < p_max_depth AND array_length(v_current_entities, 1) > 0 LOOP
        v_depth := v_depth + 1;
        v_next_entities := ARRAY[]::TEXT[];
        
        RETURN QUERY
        WITH links AS (
            SELECT DISTINCT
                CASE 
                    WHEN source_entity = ANY(v_current_entities) THEN target_entity
                    WHEN target_entity = ANY(v_current_entities) THEN source_entity
                END AS linked_entity,
                el.weight
            FROM entity_links el
            WHERE el.user_id = p_user_id
                AND el.canvas_id = p_canvas_id
                AND el.chat_node_id = p_chat_node_id
                AND el.weight >= p_min_weight
                AND (
                    el.source_entity = ANY(v_current_entities) OR
                    el.target_entity = ANY(v_current_entities)
                )
        )
        SELECT 
            links.linked_entity,
            v_depth,
            links.weight
        FROM links
        WHERE links.linked_entity IS NOT NULL
            AND links.linked_entity != ALL(p_entities); -- Exclude original entities
        
        -- Prepare next iteration
        SELECT array_agg(DISTINCT linked_entity)
        INTO v_next_entities
        FROM links
        WHERE linked_entity IS NOT NULL;
        
        v_current_entities := COALESCE(v_next_entities, ARRAY[]::TEXT[]);
    END LOOP;
END;
$$ LANGUAGE plpgsql STABLE;

COMMENT ON TABLE entity_links IS 'Stores semantic relationships between entities extracted from conversation memories';
COMMENT ON TABLE idea_anchors IS 'Canonical anchor nodes for user ideas and projects, used for memory graph traversal';
COMMENT ON FUNCTION get_linked_entities IS 'Graph traversal function to find entities linked to input entities within max_depth hops';
