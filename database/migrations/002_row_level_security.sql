-- =====================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Ensures users can only access their own data
-- =====================================================
-- Run this after 001_initial_schema.sql
-- =====================================================

-- =====================================================
-- PROFILES RLS
-- =====================================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own profile" 
ON profiles
FOR ALL 
USING (id = auth.uid());

-- =====================================================
-- CANVAS FILES RLS
-- =====================================================
ALTER TABLE canvas_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can access their own canvas files" 
ON canvas_files
FOR ALL 
USING (
  canvas_id IN (
    SELECT id FROM canvases WHERE user_id = auth.uid()
  )
);

-- =====================================================
-- CANVAS HISTORY RLS
-- =====================================================
ALTER TABLE canvas_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can access their own canvas history" 
ON canvas_history
FOR ALL 
USING (
  canvas_id IN (
    SELECT id FROM canvases WHERE user_id = auth.uid()
  )
);

-- =====================================================
-- CANVAS EVENTS RLS
-- =====================================================
ALTER TABLE canvas_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can access their own canvas events" 
ON canvas_events
FOR ALL 
USING (
  canvas_id IN (
    SELECT id FROM canvases WHERE user_id = auth.uid()
  )
);

-- =====================================================
-- CANVASES RLS
-- =====================================================
ALTER TABLE canvases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own canvases" 
ON canvases
FOR ALL 
USING (user_id = auth.uid());

