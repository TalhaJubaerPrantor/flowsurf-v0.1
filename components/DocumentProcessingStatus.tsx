/**
 * Document Processing Status Component
 * 
 * This component provides real-time updates on document processing
 * and allows users to start chatting as soon as chunks are available.
 */

'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  createDocumentProcessingHandler,
  DocumentProcessingState,
  StreamingUpdate
} from '@/lib/utils/document-processing'
import { useAISettingsStore } from '@/lib/stores/ai-settings-store'

interface DocumentProcessingStatusProps {
  nodeId: string
  fileUrl: string
  fileName: string
  fileType: string
  userId: string
  canvasId: string
  onChatAvailable?: () => void
  onProcessingComplete?: () => void
}

export function DocumentProcessingStatus({
  nodeId,
  fileUrl,
  fileName,
  fileType,
  userId,
  canvasId,
  onChatAvailable,
  onProcessingComplete
}: DocumentProcessingStatusProps) {
  const [state, setState] = useState<DocumentProcessingState>({
    isProcessing: false,
    progress: 0,
    status: '',
    chunksAvailable: 0,
    chatAvailable: false,
    error: null
  })

  const [hasStarted, setHasStarted] = useState(false)
  const processingHandler = createDocumentProcessingHandler()
  const { isLowCostMode } = useAISettingsStore()

  const startProcessing = useCallback((
    nodeId: string,
    fileUrl: string,
    fileName: string,
    fileType: string,
    userId: string,
    canvasId: string
  ) => {
    setState({
      isProcessing: true,
      progress: 0,
      status: 'Starting document processing...',
      chunksAvailable: 0,
      chatAvailable: false,
      error: null
    })

    processingHandler.startProcessing(
      nodeId,
      fileUrl,
      fileName,
      fileType,
      userId,
      canvasId,
      (update: StreamingUpdate) => {
        setState(prev => ({
          ...prev,
          progress: update.progress,
          status: update.message,
          chunksAvailable: update.chunks_available ?? prev.chunksAvailable,
          chatAvailable: update.chat_available ?? prev.chatAvailable
        }))
      },
      (error: Error) => {
        setState(prev => ({
          ...prev,
          error: error.message,
          isProcessing: false
        }))
      },
      () => {
        setState(prev => ({
          ...prev,
          isProcessing: false,
          progress: 100,
          status: 'Document processing completed!'
        }))
      },
      isLowCostMode
    )
  }, [processingHandler, isLowCostMode])

  // Start processing when component mounts
  useEffect(() => {
    if (!hasStarted) {
      setHasStarted(true)
      startProcessing(nodeId, fileUrl, fileName, fileType, userId, canvasId)
    }
  }, [nodeId, fileUrl, fileName, fileType, userId, canvasId, hasStarted, startProcessing])

  // Notify when chat becomes available
  useEffect(() => {
    if (state.chatAvailable && onChatAvailable) {
      onChatAvailable()
    }
  }, [state.chatAvailable, onChatAvailable])

  // Notify when processing completes
  useEffect(() => {
    if (!state.isProcessing && state.progress === 100 && onProcessingComplete) {
      onProcessingComplete()
    }
  }, [state.isProcessing, state.progress, onProcessingComplete])

  if (state.error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <div className="flex items-center">
          <div className="flex-shrink-0">
            <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
            </svg>
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-red-800">
              Processing Failed
            </h3>
            <div className="mt-2 text-sm text-red-700">
              {state.error}
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!state.isProcessing && state.progress === 100) {
    return (
      <div className="bg-green-50 border border-green-200 rounded-lg p-4">
        <div className="flex items-center">
          <div className="flex-shrink-0">
            <svg className="h-5 w-5 text-green-400" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-green-800">
              Processing Complete
            </h3>
            <div className="mt-2 text-sm text-green-700">
              {state.chunksAvailable} chunks available. You can now chat with your document!
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
      <div className="flex items-center">
        <div className="flex-shrink-0">
          {state.isProcessing ? (
            <svg className="animate-spin h-5 w-5 text-blue-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
          ) : (
            <svg className="h-5 w-5 text-blue-400" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
            </svg>
          )}
        </div>
        <div className="ml-3 flex-1">
          <h3 className="text-sm font-medium text-blue-800">
            {state.isProcessing ? 'Processing Document' : 'Processing Complete'}
          </h3>
          <div className="mt-2 text-sm text-blue-700">
            {state.status}
          </div>

          {/* Progress Bar */}
          <div className="mt-3">
            <div className="bg-blue-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${state.progress}%` }}
              ></div>
            </div>
            <div className="mt-1 text-xs text-blue-600">
              {state.progress}% complete
            </div>
          </div>

          {/* Chunks Available */}
          {state.chunksAvailable > 0 && (
            <div className="mt-2 text-sm text-blue-700">
              {state.chunksAvailable} chunks available
            </div>
          )}

          {/* Chat Available Badge */}
          {state.chatAvailable && (
            <div className="mt-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zM9 9h2v2H9V9z" clipRule="evenodd" />
                </svg>
                Chat Available
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default DocumentProcessingStatus
