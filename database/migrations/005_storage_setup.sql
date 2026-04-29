-- =====================================================
-- STORAGE SETUP FOR CANVAS FILES
-- Creates Supabase Storage bucket for user file uploads
-- =====================================================

-- Create storage bucket for canvas files
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'canvas-files',
  'canvas-files',
  true,
  52428800, -- 50MB limit per file
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'text/plain',
    'text/csv',
    'application/json',
    'text/javascript',
    'text/x-python',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- STORAGE RLS POLICIES
-- Users can only access their own files
-- =====================================================

-- Allow users to upload files to their own folders
CREATE POLICY "Users can upload their own canvas files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'canvas-files' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow users to read their own files
CREATE POLICY "Users can read their own canvas files"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'canvas-files'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow users to update their own files
CREATE POLICY "Users can update their own canvas files"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'canvas-files'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Allow users to delete their own files
CREATE POLICY "Users can delete their own canvas files"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'canvas-files'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- =====================================================
-- NOTES
-- =====================================================
-- File Structure: {userId}/{canvasId}/{nodeId}/{filename}
-- Example: 123e4567-e89b-12d3-a456-426614174000/canvas-abc/node-123/report.pdf
-- 
-- Benefits:
-- - Easy to find files by user/canvas/node
-- - Automatic cleanup when user/canvas deleted (cascade)
-- - RLS ensures users can only access their own files
-- - Public URLs for easy access in React Flow nodes

