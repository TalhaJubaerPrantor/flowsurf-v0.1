-- Canvas Sharing and Templates Migration
-- Creates tables for sharing canvases via links and storing templates

-- ============================================================================
-- SHARED CANVASES TABLE
-- Stores shareable canvas snapshots with access tokens
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.shared_canvases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    
    -- Canvas reference
    canvas_id UUID NOT NULL,
    
    -- Sharing configuration
    share_token TEXT UNIQUE NOT NULL,
    permissions TEXT NOT NULL DEFAULT 'view' CHECK (permissions IN ('view', 'clone')),
    
    -- Canvas snapshot (full export)
    canvas_data JSONB NOT NULL,
    
    -- Access control
    password_hash TEXT,
    expires_at TIMESTAMPTZ,
    
    -- Metadata
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    view_count INTEGER DEFAULT 0,
    last_viewed_at TIMESTAMPTZ,
    
    -- Soft delete
    deleted_at TIMESTAMPTZ,
    
    -- Indexes
    CONSTRAINT valid_share_token CHECK (char_length(share_token) >= 10)
);

-- Indexes for performance
CREATE INDEX idx_shared_canvases_share_token ON public.shared_canvases(share_token) WHERE deleted_at IS NULL;
CREATE INDEX idx_shared_canvases_canvas_id ON public.shared_canvases(canvas_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_shared_canvases_created_by ON public.shared_canvases(created_by) WHERE deleted_at IS NULL;
CREATE INDEX idx_shared_canvases_expires_at ON public.shared_canvases(expires_at) WHERE deleted_at IS NULL;

-- ============================================================================
-- CANVAS TEMPLATES TABLE
-- Stores pre-built canvas templates for quick-start
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.canvas_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    
    -- Template information
    name TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL CHECK (category IN ('research', 'meeting', 'code', 'data', 'general')),
    
    -- Template data
    canvas_data JSONB NOT NULL,
    thumbnail_url TEXT,
    
    -- Curation
    featured BOOLEAN DEFAULT FALSE,
    usage_count INTEGER DEFAULT 0,
    
    -- Metadata
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    -- Soft delete
    deleted_at TIMESTAMPTZ,
    
    -- Indexes
    CONSTRAINT valid_template_name CHECK (char_length(name) >= 3)
);

-- Indexes for performance
CREATE INDEX idx_canvas_templates_category ON public.canvas_templates(category) WHERE deleted_at IS NULL;
CREATE INDEX idx_canvas_templates_featured ON public.canvas_templates(featured) WHERE deleted_at IS NULL AND featured = TRUE;
CREATE INDEX idx_canvas_templates_created_at ON public.canvas_templates(created_at DESC) WHERE deleted_at IS NULL;

-- ============================================================================
-- ROW LEVEL SECURITY POLICIES
-- ============================================================================

-- Enable RLS
ALTER TABLE public.shared_canvases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_templates ENABLE ROW LEVEL SECURITY;

-- Shared Canvases Policies

-- Anyone can view non-expired, non-deleted shared canvases
CREATE POLICY "shared_canvases_select_public"
    ON public.shared_canvases
    FOR SELECT
    USING (
        deleted_at IS NULL 
        AND (expires_at IS NULL OR expires_at > NOW())
    );

-- Users can create shared canvases for their own canvases
CREATE POLICY "shared_canvases_insert_own"
    ON public.shared_canvases
    FOR INSERT
    WITH CHECK (
        auth.uid() = created_by
    );

-- Users can update their own shared canvases
CREATE POLICY "shared_canvases_update_own"
    ON public.shared_canvases
    FOR UPDATE
    USING (auth.uid() = created_by)
    WITH CHECK (auth.uid() = created_by);

-- Users can delete their own shared canvases (soft delete)
CREATE POLICY "shared_canvases_delete_own"
    ON public.shared_canvases
    FOR DELETE
    USING (auth.uid() = created_by);

-- Canvas Templates Policies

-- Anyone can view non-deleted templates
CREATE POLICY "canvas_templates_select_public"
    ON public.canvas_templates
    FOR SELECT
    USING (deleted_at IS NULL);

-- Only authenticated users can create templates
CREATE POLICY "canvas_templates_insert_auth"
    ON public.canvas_templates
    FOR INSERT
    WITH CHECK (auth.uid() IS NOT NULL);

-- Users can update their own templates
CREATE POLICY "canvas_templates_update_own"
    ON public.canvas_templates
    FOR UPDATE
    USING (auth.uid() = created_by)
    WITH CHECK (auth.uid() = created_by);

-- Users can delete their own templates
CREATE POLICY "canvas_templates_delete_own"
    ON public.canvas_templates
    FOR DELETE
    USING (auth.uid() = created_by);

-- ============================================================================
-- HELPER FUNCTIONS
-- ============================================================================

-- Function to increment view count atomically
CREATE OR REPLACE FUNCTION public.increment_shared_canvas_views(token TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.shared_canvases
    SET 
        view_count = COALESCE(view_count, 0) + 1,
        last_viewed_at = NOW()
    WHERE 
        share_token = token
        AND deleted_at IS NULL
        AND (expires_at IS NULL OR expires_at > NOW());
END;
$$;

-- Function to increment template usage count
CREATE OR REPLACE FUNCTION public.increment_template_usage(template_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.canvas_templates
    SET usage_count = COALESCE(usage_count, 0) + 1
    WHERE id = template_id AND deleted_at IS NULL;
END;
$$;

-- Function to clean up expired shares (can be run periodically)
CREATE OR REPLACE FUNCTION public.cleanup_expired_shares()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    WITH deleted AS (
        UPDATE public.shared_canvases
        SET deleted_at = NOW()
        WHERE 
            deleted_at IS NULL
            AND expires_at IS NOT NULL
            AND expires_at < NOW()
        RETURNING *
    )
    SELECT COUNT(*) INTO deleted_count FROM deleted;
    
    RETURN deleted_count;
END;
$$;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Update updated_at timestamp on templates
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER update_canvas_templates_updated_at
    BEFORE UPDATE ON public.canvas_templates
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- GRANTS
-- ============================================================================

-- Grant access to authenticated users
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shared_canvases TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.canvas_templates TO authenticated;

-- Grant read access to anonymous users (for public sharing)
GRANT SELECT ON public.shared_canvases TO anon;
GRANT SELECT ON public.canvas_templates TO anon;

-- Grant execute permissions on functions
GRANT EXECUTE ON FUNCTION public.increment_shared_canvas_views(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_template_usage(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_shares() TO authenticated;

-- ============================================================================
-- COMMENTS
-- ============================================================================

COMMENT ON TABLE public.shared_canvases IS 'Shareable canvas snapshots with access tokens';
COMMENT ON TABLE public.canvas_templates IS 'Pre-built canvas templates for quick-start';
COMMENT ON FUNCTION public.increment_shared_canvas_views(TEXT) IS 'Atomically increment view count for a shared canvas';
COMMENT ON FUNCTION public.increment_template_usage(UUID) IS 'Atomically increment usage count for a template';
COMMENT ON FUNCTION public.cleanup_expired_shares() IS 'Soft-delete expired shared canvases';
