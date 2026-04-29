-- Add archived_at column to canvases for soft archiving flows
ALTER TABLE IF EXISTS canvases
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

-- Index for quick lookups of non-archived canvases
CREATE INDEX IF NOT EXISTS idx_canvases_archived_at
  ON canvases(archived_at);
