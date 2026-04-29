-- =====================================================
-- CLEANUP: Remove Failed Embeddings and Retry
-- 
-- WHAT: Cleans up failed document processing attempts
-- WHY: Document processing failed due to bugs, need fresh start
-- HOW: Delete failed embeddings so document can be re-processed
-- =====================================================

-- Step 1: Show current status
SELECT 
  node_id,
  processing_status,
  COUNT(*) as chunk_count,
  MAX(created_at) as last_attempt
FROM document_embeddings
GROUP BY node_id, processing_status
ORDER BY last_attempt DESC;

-- Step 2: Delete all existing embeddings for failed nodes
-- This allows clean re-processing
DELETE FROM document_embeddings
WHERE node_id IN (
  SELECT DISTINCT node_id
  FROM document_embeddings
  WHERE processing_status IN ('failed', 'pending', 'processing')
);

-- Step 3: Verify cleanup
SELECT 
  node_id,
  processing_status,
  COUNT(*) as remaining_chunks
FROM document_embeddings
GROUP BY node_id, processing_status;

-- =====================================================
-- After running this, re-upload your document to trigger
-- fresh processing with all the bug fixes applied
-- =====================================================

