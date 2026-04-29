-- =====================================================
-- CANVAS BOOKMARKS
-- Stores user-created bookmarks extracted from canvas nodes
-- =====================================================
-- Run after existing canvas migrations
-- =====================================================

CREATE TABLE IF NOT EXISTS canvas_bookmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL,
  node_type TEXT NOT NULL,
  title TEXT,
  content TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_canvas_bookmarks_user_canvas
  ON canvas_bookmarks (user_id, canvas_id);

CREATE INDEX IF NOT EXISTS idx_canvas_bookmarks_canvas_created_at
  ON canvas_bookmarks (canvas_id, created_at DESC);

ALTER TABLE canvas_bookmarks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own bookmarks"
ON canvas_bookmarks
FOR ALL
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

DROP TRIGGER IF EXISTS update_canvas_bookmarks_updated_at ON canvas_bookmarks;
CREATE TRIGGER update_canvas_bookmarks_updated_at
  BEFORE UPDATE ON canvas_bookmarks
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
