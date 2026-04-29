/**
 * Frontend utilities for document processing with streaming updates
 *
 * These utilities provide a clean interface for handling document processing
 * with real-time progress updates and immediate chat availability.
 */

export interface ProcessingStatus {
  node_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  error_message?: string;
  chunks_available: number;
  chat_available: boolean;
  timestamp: string;
}

export interface StreamingUpdate {
  type: 'status' | 'chunks_available' | 'progress' | 'complete' | 'error';
  message: string;
  progress: number;
  chunks_available?: number;
  total_chunks?: number;
  chat_available?: boolean;
}

/**
 * Check document processing status
 */
export async function checkProcessingStatus(nodeId: string): Promise<ProcessingStatus> {
  try {
    const response = await fetch(`/api/document-processing-status/${nodeId}`);

    if (!response.ok) {
      throw new Error(`Failed to check status: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error checking processing status:', error);
    throw error;
  }
}

/**
 * Start document processing with streaming updates
 */
export async function startDocumentProcessingWithStream(
  nodeId: string,
  fileUrl: string,
  fileName: string,
  fileType: string,
  userId: string,
  canvasId: string,
  onUpdate: (update: StreamingUpdate) => void,
  onError: (error: Error) => void,
  onComplete: () => void,
  isLowCostMode?: boolean
): Promise<void> {
  try {
    // Start the background processing via Inngest
    const response = await fetch('/api/process-document', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        node_id: nodeId,
        file_url: fileUrl,
        file_name: fileName,
        file_type: fileType,
        user_id: userId,
        canvas_id: canvasId,
        is_low_cost_mode: isLowCostMode,
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to start processing: ${response.status}`);
    }

    // Start polling for status updates
    pollProcessingStatus(nodeId, onUpdate, onError, onComplete);
  } catch (error) {
    console.error('Error starting document processing:', error);
    onError(error instanceof Error ? error : new Error('Unknown error'));
  }
}

/**
 * Poll processing status with real-time updates
 */
function pollProcessingStatus(
  nodeId: string,
  onUpdate: (update: StreamingUpdate) => void,
  onError: (error: Error) => void,
  onComplete: () => void
): void {
  const pollInterval = 1000; // Poll every second
  const maxPollTime = 300000; // 5 minutes max
  let pollCount = 0;
  const maxPolls = maxPollTime / pollInterval;

  const poll = async () => {
    try {
      const status = await checkProcessingStatus(nodeId);

      // Create update based on status
      const update: StreamingUpdate = {
        type: 'status',
        message: getStatusMessage(status),
        progress: getProgressPercentage(status),
        chunks_available: status.chunks_available,
        chat_available: status.chat_available,
      };

      onUpdate(update);

      // Check if processing is complete
      if (status.status === 'completed') {
        onUpdate({
          type: 'complete',
          message: 'Document processing completed!',
          progress: 100,
          chunks_available: status.chunks_available,
          chat_available: true,
        });
        onComplete();
        return;
      }

      // Check if processing failed
      if (status.status === 'failed') {
        onError(new Error(status.error_message || 'Processing failed'));
        return;
      }

      // Continue polling if still processing
      if (status.status === 'processing' && pollCount < maxPolls) {
        pollCount++;
        setTimeout(poll, pollInterval);
      } else if (pollCount >= maxPolls) {
        onError(new Error('Processing timeout'));
      }
    } catch (error) {
      console.error('Error polling processing status:', error);
      onError(error instanceof Error ? error : new Error('Unknown error'));
    }
  };

  // Start polling
  poll();
}

/**
 * Get user-friendly status message
 */
function getStatusMessage(status: ProcessingStatus): string {
  switch (status.status) {
    case 'pending':
      return 'Document processing is starting...';
    case 'processing':
      return status.chunks_available > 0
        ? `Processing... ${status.chunks_available} chunks available`
        : 'Processing document...';
    case 'completed':
      return `Document processed successfully! ${status.chunks_available} chunks available.`;
    case 'failed':
      return `Processing failed: ${status.error_message || 'Unknown error'}`;
    default:
      return 'Processing status unknown';
  }
}

/**
 * Calculate progress percentage based on status
 */
function getProgressPercentage(status: ProcessingStatus): number {
  switch (status.status) {
    case 'pending':
      return 0;
    case 'processing':
      // If we have chunks, assume we're making progress
      return status.chunks_available > 0 ? 50 + status.chunks_available * 2 : 25;
    case 'completed':
      return 100;
    case 'failed':
      return 0;
    default:
      return 0;
  }
}

/**
 * Document processing state interface for React components
 */
export interface DocumentProcessingState {
  isProcessing: boolean;
  progress: number;
  status: string;
  chunksAvailable: number;
  chatAvailable: boolean;
  error: string | null;
}

/**
 * Create a document processing handler for React components
 * This returns functions that can be used with React hooks
 */
export function createDocumentProcessingHandler() {
  return {
    startProcessing: startDocumentProcessingWithStream,
    checkStatus: checkProcessingStatus,
  };
}

// Note: React hooks import should be in the component file that uses this utility
