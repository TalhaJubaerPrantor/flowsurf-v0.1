/**
 * Example component showing how to integrate streaming document processing
 * with file upload functionality
 */

'use client'

import React, { useState } from 'react'
import DocumentProcessingStatus from './DocumentProcessingStatus'
import { Spinner } from './Spinner'

interface FileUploadWithProcessingProps {
  userId: string
  canvasId: string
  onFileProcessed?: (nodeId: string) => void
}

export function FileUploadWithProcessing({
  userId,
  canvasId,
  onFileProcessed
}: FileUploadWithProcessingProps) {
  const [uploadedFile, setUploadedFile] = useState<{
    nodeId: string
    fileUrl: string
    fileName: string
    fileType: string
  } | null>(null)

  const [isUploading, setIsUploading] = useState(false)

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    setIsUploading(true)

    try {
      // Here you would typically upload the file to Supabase Storage
      // and get back the file URL and node ID
      // For this example, we'll simulate the upload
      
      const formData = new FormData()
      formData.append('file', file)
      
      // Simulate upload to your file upload endpoint
      const uploadResponse = await fetch('/api/upload-file', {
        method: 'POST',
        body: formData
      })
      
      if (!uploadResponse.ok) {
        throw new Error('Upload failed')
      }
      
      const uploadResult = await uploadResponse.json()
      
      setUploadedFile({
        nodeId: uploadResult.nodeId,
        fileUrl: uploadResult.fileUrl,
        fileName: file.name,
        fileType: file.type
      })
      
    } catch (error) {
      console.error('File upload failed:', error)
      alert('File upload failed. Please try again.')
    } finally {
      setIsUploading(false)
    }
  }

  const handleChatAvailable = () => {
    console.log('Chat is now available! User can start asking questions.')
    // You could show a notification or enable chat UI here
  }

  const handleProcessingComplete = () => {
    console.log('Document processing completed!')
    if (onFileProcessed && uploadedFile) {
      onFileProcessed(uploadedFile.nodeId)
    }
  }

  return (
    <div className="space-y-4">
      {/* File Upload */}
      <div className="border-2 border-dashed border-gray-300 rounded-lg p-6">
        <div className="text-center">
          <svg className="mx-auto h-12 w-12 text-gray-400" stroke="currentColor" fill="none" viewBox="0 0 48 48">
            <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="mt-4">
            <label htmlFor="file-upload" className="cursor-pointer">
              <div className="mt-2 flex items-center justify-center gap-2 text-sm font-medium text-gray-900">
                {isUploading ? (
                  <>
                    <Spinner size={16} />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <span>Upload a PDF document</span>
                )}
              </div>
              <input
                id="file-upload"
                name="file-upload"
                type="file"
                accept=".pdf"
                className="sr-only"
                onChange={handleFileUpload}
                disabled={isUploading}
              />
            </label>
            <p className="mt-1 text-xs text-gray-500">
              PDF files up to 10MB
            </p>
          </div>
        </div>
      </div>

      {/* Processing Status */}
      {uploadedFile && (
        <DocumentProcessingStatus
          nodeId={uploadedFile.nodeId}
          fileUrl={uploadedFile.fileUrl}
          fileName={uploadedFile.fileName}
          fileType={uploadedFile.fileType}
          userId={userId}
          canvasId={canvasId}
          onChatAvailable={handleChatAvailable}
          onProcessingComplete={handleProcessingComplete}
        />
      )}
    </div>
  )
}

export default FileUploadWithProcessing
