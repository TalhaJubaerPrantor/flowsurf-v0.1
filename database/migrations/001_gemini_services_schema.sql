/**
 * Supabase Database Schema for Gemini Services
 *
 * This file documents the required database tables for storing
 * Gemini File Search stores and Mem0 memory context
 *
 * Run these SQL commands in your Supabase SQL editor
 */

-- ============================================================================
-- Table 1: gemini_file_search_stores
-- ============================================================================
-- Purpose: Store File Search store IDs and metadata per user/workspace
-- This allows associating each user/canvas with their own File Search store
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.gemini_file_search_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Store reference
  store_name TEXT NOT NULL UNIQUE,  -- Format: fileSearchStores/xxx-xxx-xxx
  store_display_name TEXT NOT NULL,
  
  -- User association
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  canvas_id UUID REFERENCES public.canvases(id) ON DELETE CASCADE,
  workspace_id UUID,  -- Optional: for multi-workspace support
  
  -- Metadata
  is_active BOOLEAN DEFAULT true,
  documents_count INTEGER DEFAULT 0,
  store_size_bytes BIGINT DEFAULT 0,
  last_updated_at TIMESTAMP WITH TIME ZONE,
  
  -- System metadata
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  
  -- Indexes
  CONSTRAINT user_store_unique UNIQUE(user_id, canvas_id)
);

-- Create indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_gemini_user_stores ON public.gemini_file_search_stores(user_id);
CREATE INDEX IF NOT EXISTS idx_gemini_canvas_stores ON public.gemini_file_search_stores(canvas_id);
CREATE INDEX IF NOT EXISTS idx_gemini_active_stores ON public.gemini_file_search_stores(user_id, is_active);

-- ============================================================================
-- Table 2: gemini_documents
-- ============================================================================
-- Purpose: Track documents uploaded to File Search stores
-- Useful for managing and deleting documents
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.gemini_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Document reference
  document_name TEXT NOT NULL UNIQUE,  -- Format: fileSearchStores/xxx/documents/yyy
  document_display_name TEXT NOT NULL,
  
  -- File information
  original_file_name TEXT NOT NULL,
  file_size_bytes BIGINT,
  mime_type TEXT,
  
  -- Store association
  store_id UUID NOT NULL REFERENCES public.gemini_file_search_stores(id) ON DELETE CASCADE,
  
  -- Document status
  status TEXT DEFAULT 'pending',  -- pending, processing, active, failed
  error_message TEXT,
  
  -- Metadata
  custom_metadata JSONB DEFAULT '{}',
  
  -- System metadata
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_gemini_documents_store ON public.gemini_documents(store_id);
CREATE INDEX IF NOT EXISTS idx_gemini_documents_status ON public.gemini_documents(status);

-- ============================================================================
-- Table 3: memory_contexts
-- ============================================================================
-- Purpose: Store Mem0 memory references and context for chat nodes
-- Links chat interactions to stored memories in Mem0
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.memory_contexts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Memory reference from Mem0
  memory_id TEXT NOT NULL,  -- Mem0 API memory ID
  
  -- Context association
  chat_node_id TEXT NOT NULL REFERENCES public.canvas_nodes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  canvas_id UUID REFERENCES public.canvases(id) ON DELETE CASCADE,
  
  -- Memory content (cached from Mem0)
  memory_content TEXT,
  memory_summary TEXT,
  
  -- Relevance tracking
  relevance_score FLOAT,  -- 0-1 scale for memory relevance
  usage_count INTEGER DEFAULT 0,
  last_used_at TIMESTAMP WITH TIME ZONE,
  
  -- Metadata
  memory_type TEXT DEFAULT 'conversation',  -- conversation, context, summary, etc.
  metadata JSONB DEFAULT '{}',
  
  -- Lifecycle
  is_active BOOLEAN DEFAULT true,
  
  -- System metadata
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  
  -- Indexes
  CONSTRAINT memory_per_chat_unique UNIQUE(memory_id, chat_node_id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_memory_chat_node ON public.memory_contexts(chat_node_id);
CREATE INDEX IF NOT EXISTS idx_memory_user ON public.memory_contexts(user_id);
CREATE INDEX IF NOT EXISTS idx_memory_active ON public.memory_contexts(user_id, is_active);

-- ============================================================================
-- Table 4: chat_node_settings
-- ============================================================================
-- Purpose: Store AI service settings for each chat node
-- Allows different nodes to use different AI services/models
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.chat_node_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Node association
  chat_node_id TEXT NOT NULL UNIQUE REFERENCES public.canvas_nodes(id) ON DELETE CASCADE,
  
  -- AI Service configuration
  ai_service TEXT DEFAULT 'openai',  -- openai, gemini, claude
  model TEXT DEFAULT 'gpt-4-turbo',
  
  -- Gemini-specific settings
  use_file_search BOOLEAN DEFAULT true,
  use_memory BOOLEAN DEFAULT true,
  file_search_store_id UUID REFERENCES public.gemini_file_search_stores(id) ON DELETE SET NULL,
  
  -- Custom system prompt
  system_prompt TEXT,
  
  -- Performance settings
  max_context_memories INTEGER DEFAULT 5,
  response_temperature FLOAT DEFAULT 0.7,
  max_tokens INTEGER DEFAULT 2000,
  
  -- Feature flags
  enable_citations BOOLEAN DEFAULT true,
  enable_streaming BOOLEAN DEFAULT true,
  
  -- Metadata
  metadata JSONB DEFAULT '{}',
  
  -- System metadata
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_chat_settings_node ON public.chat_node_settings(chat_node_id);

-- ============================================================================
-- Table 5: gemini_api_usage
-- ============================================================================
-- Purpose: Track API usage for billing and analytics
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.gemini_api_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- User information
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chat_node_id TEXT REFERENCES public.canvas_nodes(id) ON DELETE SET NULL,
  
  -- API details
  service TEXT NOT NULL,  -- 'file_search', 'memory', 'llm'
  endpoint TEXT,
  method TEXT,
  
  -- Usage metrics
  tokens_used INTEGER,
  input_tokens INTEGER,
  output_tokens INTEGER,
  
  -- Costs (estimated)
  estimated_cost NUMERIC(10, 6),  -- in USD
  
  -- Status
  status_code INTEGER,
  error_message TEXT,
  
  -- System metadata
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  response_time_ms INTEGER
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_usage_user ON public.gemini_api_usage(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_service ON public.gemini_api_usage(service);
CREATE INDEX IF NOT EXISTS idx_usage_date ON public.gemini_api_usage(created_at);

-- ============================================================================
-- Row Level Security (RLS) Policies
-- ============================================================================

-- Enable RLS on all new tables
ALTER TABLE public.gemini_file_search_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gemini_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_contexts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_node_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gemini_api_usage ENABLE ROW LEVEL SECURITY;

-- Policies for gemini_file_search_stores (drop existing policies first)
DROP POLICY IF EXISTS "Users can view their own file search stores" ON public.gemini_file_search_stores;
DROP POLICY IF EXISTS "Users can create file search stores" ON public.gemini_file_search_stores;
DROP POLICY IF EXISTS "Users can update their own file search stores" ON public.gemini_file_search_stores;
DROP POLICY IF EXISTS "Users can delete their own file search stores" ON public.gemini_file_search_stores;

CREATE POLICY "Users can view their own file search stores"
  ON public.gemini_file_search_stores
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create file search stores"
  ON public.gemini_file_search_stores
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own file search stores"
  ON public.gemini_file_search_stores
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own file search stores"
  ON public.gemini_file_search_stores
  FOR DELETE
  USING (auth.uid() = user_id);

-- Policies for memory_contexts
DROP POLICY IF EXISTS "Users can view their own memories" ON public.memory_contexts;
CREATE POLICY "Users can view their own memories"
  ON public.memory_contexts
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create memories" ON public.memory_contexts;
CREATE POLICY "Users can create memories"
  ON public.memory_contexts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own memories" ON public.memory_contexts;
CREATE POLICY "Users can update their own memories"
  ON public.memory_contexts
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own memories" ON public.memory_contexts;
CREATE POLICY "Users can delete their own memories"
  ON public.memory_contexts
  FOR DELETE
  USING (auth.uid() = user_id);

-- Policies for chat_node_settings
DROP POLICY IF EXISTS "Users can view settings for their chat nodes" ON public.chat_node_settings;
CREATE POLICY "Users can view settings for their chat nodes"
  ON public.chat_node_settings
  FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.canvas_nodes
    WHERE canvas_nodes.id = chat_node_settings.chat_node_id
    AND canvas_nodes.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Users can create node settings" ON public.chat_node_settings;
CREATE POLICY "Users can create node settings"
  ON public.chat_node_settings
  FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.canvas_nodes
    WHERE canvas_nodes.id = chat_node_settings.chat_node_id
    AND canvas_nodes.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Users can update their node settings" ON public.chat_node_settings;
CREATE POLICY "Users can update their node settings"
  ON public.chat_node_settings
  FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM public.canvas_nodes
    WHERE canvas_nodes.id = chat_node_settings.chat_node_id
    AND canvas_nodes.user_id = auth.uid()
  ));

-- Policies for gemini_api_usage (for analytics)
DROP POLICY IF EXISTS "Users can view their own usage" ON public.gemini_api_usage;
CREATE POLICY "Users can view their own usage"
  ON public.gemini_api_usage
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service can record usage" ON public.gemini_api_usage;
CREATE POLICY "Service can record usage"
  ON public.gemini_api_usage
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- Helper Functions
-- ============================================================================

-- Function to get or create file search store for user
CREATE OR REPLACE FUNCTION get_or_create_file_search_store(
  p_user_id UUID,
  p_canvas_id UUID,
  p_store_name TEXT,
  p_display_name TEXT
)
RETURNS UUID AS $$
DECLARE
  v_store_id UUID;
BEGIN
  -- Check if store already exists
  SELECT id INTO v_store_id
  FROM public.gemini_file_search_stores
  WHERE user_id = p_user_id
  AND canvas_id = p_canvas_id;
  
  -- If not exists, create it
  IF v_store_id IS NULL THEN
    INSERT INTO public.gemini_file_search_stores (
      user_id, canvas_id, store_name, store_display_name, is_active
    )
    VALUES (p_user_id, p_canvas_id, p_store_name, p_display_name, true)
    RETURNING id INTO v_store_id;
  END IF;
  
  RETURN v_store_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- Migrations Complete
-- ============================================================================
-- All tables are now ready for use with Gemini File Search and Mem0
-- APIs in the application can reference these tables to manage
-- store lifecycle, document tracking, and memory contexts
-- ============================================================================
