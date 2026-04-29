-- Security Fix: Create Public User Profiles View
-- This replaces the need to use admin API in public endpoints
-- Migration: 019_canvas_sharing_security_fixes.sql

-- ============================================================================
-- PUBLIC USER PROFILES VIEW
-- Provides safe, sanitized access to user display names
-- ============================================================================

CREATE VIEW public.user_profiles AS
SELECT 
    id,
    COALESCE(
        raw_user_meta_data->>'full_name',
        raw_user_meta_data->>'name',
        split_part(email, '@', 1)
    ) AS display_name,
    created_at
FROM auth.users;

-- Grant read-only access to public view
GRANT SELECT ON public.user_profiles TO anon, authenticated;

COMMENT ON VIEW public.user_profiles IS 'Sanitized user profiles for public display (no PII)';

-- ============================================================================
-- SHARED CANVAS PUBLIC VIEW
-- Restricts anonymous access to only necessary columns
-- ============================================================================

CREATE VIEW public.shared_canvases_public AS
SELECT 
    share_token,
    permissions,
    canvas_data,
    view_count,
    expires_at,
    created_at
FROM public.shared_canvases
WHERE 
    deleted_at IS NULL 
    AND (expires_at IS NULL OR expires_at > NOW());

-- Revoke direct table access from anonymous users
REVOKE SELECT ON public.shared_canvases FROM anon;

-- Grant access only to sanitized view
GRANT SELECT ON public.shared_canvases_public TO anon;

COMMENT ON VIEW public.shared_canvases_public IS 'Public view of shared canvases with restricted columns';

-- ============================================================================
-- ACCESS AUDIT LOG TABLE
-- Track all access attempts for security monitoring
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.shared_canvas_access_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    share_token TEXT NOT NULL,
    accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    accessed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    ip_address INET,
    user_agent TEXT,
    success BOOLEAN NOT NULL,
    error_reason TEXT
);

-- Indexes for performance
CREATE INDEX idx_access_log_token ON public.shared_canvas_access_log(share_token);
CREATE INDEX idx_access_log_time ON public.shared_canvas_access_log(accessed_at DESC);
CREATE INDEX idx_access_log_user ON public.shared_canvas_access_log(accessed_by) WHERE accessed_by IS NOT NULL;

-- Enable RLS
ALTER TABLE public.shared_canvas_access_log ENABLE ROW LEVEL SECURITY;

-- Only allow authenticated users to view their own access logs
CREATE POLICY "access_log_select_own"
    ON public.shared_canvas_access_log
    FOR SELECT
    USING (accessed_by = auth.uid());

-- System can insert logs (via server actions)
CREATE POLICY "access_log_insert_system"
    ON public.shared_canvas_access_log
    FOR INSERT
    WITH CHECK (true);

-- Grant permissions
GRANT SELECT ON public.shared_canvas_access_log TO authenticated;
GRANT INSERT ON public.shared_canvas_access_log TO authenticated, anon;

COMMENT ON TABLE public.shared_canvas_access_log IS 'Audit log of all shared canvas access attempts';

-- ============================================================================
-- HELPER FUNCTION: Log Access Attempt
-- ============================================================================

CREATE OR REPLACE FUNCTION public.log_shared_canvas_access(
    p_share_token TEXT,
    p_success BOOLEAN,
    p_error_reason TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    INSERT INTO public.shared_canvas_access_log (
        share_token,
        accessed_by,
        success,
        error_reason
    ) VALUES (
        p_share_token,
        auth.uid(), -- NULL if anonymous
        p_success,
        p_error_reason
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_shared_canvas_access(TEXT, BOOLEAN, TEXT) TO anon, authenticated;

COMMENT ON FUNCTION public.log_shared_canvas_access IS 'Log access attempts to shared canvases';
