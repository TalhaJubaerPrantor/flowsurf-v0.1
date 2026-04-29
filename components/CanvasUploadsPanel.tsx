'use client'

import { useCallback, useEffect, useState, useRef, type DragEvent, type HTMLAttributes } from 'react'
import { useCanvasWorkspaceStore, type CanvasUploadItem } from '@/lib/stores/canvas-workspace-store'
import { listUserFiles, deleteFileNode, deleteFileByUrl } from '@/lib/actions/file-storage'
import { File, Import, MoreVertical, Trash2 } from 'lucide-react'
import { nanoid } from 'nanoid'
import type { Node } from 'reactflow'
import { Spinner } from './Spinner'

interface UserFile {
  path: string
  name: string
  url: string
  size: number
  created_at: string
  updated_at: string
  metadata: Record<string, any>
  canvasId?: string
  nodeId?: string
}

type FilterType = 'all' | 'images' | 'files'

interface CanvasUploadsPanelProps {
  canvasId?: string
  userId?: string
}

export default function CanvasUploadsPanel({ canvasId, userId }: CanvasUploadsPanelProps = {}) {
  const currentUploads = useCanvasWorkspaceStore((state) => state.uploads)
  const setUploads = useCanvasWorkspaceStore((state) => state.setUploads)
  const [allFiles, setAllFiles] = useState<UserFile[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<FilterType>('all')
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null)
  const menuRefs = useRef<Record<string, HTMLDivElement | null>>({})

  const fetchAllFiles = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const files = await listUserFiles()
      setAllFiles(files)
    } catch (err) {
      console.error('Failed to fetch user files:', err)
      setError(err instanceof Error ? err.message : 'Failed to load files')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAllFiles()
  }, [fetchAllFiles])

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (openMenuId) {
        const menuElement = menuRefs.current[openMenuId]
        if (menuElement && !menuElement.contains(event.target as HTMLElement)) {
          setOpenMenuId(null)
        }
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [openMenuId])

  const handleDragStart = useCallback((event: DragEvent<HTMLElement>, upload: CanvasUploadItem | UserFile) => {
    event.dataTransfer.effectAllowed = 'copy'

    try {
      // Handle both CanvasUploadItem and UserFile types
      const isUserFile = 'url' in upload
      const payload = isUserFile
        ? {
            id: `file-${upload.path}`,
            nodeId: upload.nodeId || null,
            nodeType: upload.metadata?.mimetype?.startsWith('image/') ? 'screenshot' : 'file',
            label: upload.name,
            fileName: upload.name,
            fileType: upload.metadata?.mimetype || 'application/octet-stream',
            fileUrl: upload.url,
            previewUrl: upload.metadata?.mimetype?.startsWith('image/') ? upload.url : null,
            processingStatus: 'uploaded',
            processingMessage: null,
            width: null,
            height: null,
          }
        : {
            id: upload.id,
            nodeId: upload.nodeId,
            nodeType: upload.nodeType,
            label: upload.label,
            fileName: upload.fileName,
            fileType: upload.fileType,
            fileUrl: upload.fileUrl,
            previewUrl: upload.previewUrl,
            processingStatus: upload.processingStatus,
            processingMessage: upload.processingMessage,
            width: upload.width,
            height: upload.height,
          }
      event.dataTransfer.setData('application/x-canvas-upload', JSON.stringify(payload))
      if (isUserFile && upload.name) {
        event.dataTransfer.setData('text/plain', upload.name)
      } else if (!isUserFile && upload.fileName) {
        event.dataTransfer.setData('text/plain', upload.fileName)
      }
    } catch (error) {
      console.error('Failed to serialise upload drag payload', error)
    }
  }, [])

  const handleDeleteFile = useCallback(async (file: CanvasUploadItem | UserFile) => {
    const isUserFile = 'url' in file
    const fileNodeId = isUserFile ? (file as UserFile).nodeId : (file as CanvasUploadItem).nodeId
    const fileCanvasId = isUserFile ? (file as UserFile).canvasId : canvasId
    const fileName = isUserFile ? (file as UserFile).name : (file as CanvasUploadItem).fileName || 'File'
    const fileUrl = isUserFile ? (file as UserFile).url : (file as CanvasUploadItem).fileUrl

    // Confirm deletion
    if (!confirm(`Are you sure you want to delete "${fileName}"? This action cannot be undone.`)) {
      return
    }

    const deleteId = fileNodeId || fileUrl || 'unknown'
    setDeletingFileId(deleteId)
    
    try {
      // If we have a nodeId, try deleting the node (which will delete from DB and storage)
      if (fileNodeId && fileCanvasId) {
        try {
          await deleteFileNode(fileNodeId, fileCanvasId)
        } catch (nodeError) {
          // If node deletion fails, try deleting directly from storage by URL
          if (fileUrl) {
            console.log('Node deletion failed, trying to delete file directly from storage:', nodeError)
            await deleteFileByUrl(fileUrl)
          } else {
            throw nodeError
          }
        }
      } else if (fileUrl) {
        // If no nodeId, try deleting directly from storage by URL
        await deleteFileByUrl(fileUrl)
      } else {
        throw new Error('Cannot delete: File node ID and URL not found')
      }
      
      // Also remove from workspace store if it's a current upload
      if (!isUserFile && 'id' in file) {
        const uploadId = (file as CanvasUploadItem).id
        const currentUploadsState = useCanvasWorkspaceStore.getState().uploads
        const updatedUploads = currentUploadsState.filter(upload => upload.id !== uploadId)
        setUploads(updatedUploads)
      }
      
      // Refresh the list
      await fetchAllFiles()
      
      setOpenMenuId(null)
    } catch (error) {
      console.error('Failed to delete file:', error)
      alert(`Failed to delete file: ${error instanceof Error ? error.message : 'Unknown error'}`)
    } finally {
      setDeletingFileId(null)
    }
  }, [canvasId, fetchAllFiles, setUploads])

  const handleImportFile = useCallback((file: CanvasUploadItem | UserFile) => {
    const instance = window.reactFlowInstance
    if (!instance) {
      console.warn('React Flow instance not available')
      alert('Unable to import file: Canvas not ready')
      return
    }

    if (!canvasId || !userId) {
      console.warn('Missing canvasId or userId')
      alert('Unable to import file: Missing canvas information')
      return
    }

    try {
      // Get file information
      const isUserFile = 'url' in file
      const fileUrl = isUserFile ? (file as UserFile).url : (file as CanvasUploadItem).fileUrl
      const fileName = isUserFile ? (file as UserFile).name : (file as CanvasUploadItem).fileName || 'File'
      const fileType = isUserFile 
        ? (file as UserFile).metadata?.mimetype || 'application/octet-stream'
        : (file as CanvasUploadItem).fileType || 'application/octet-stream'
      const previewUrl = isUserFile 
        ? (fileType.startsWith('image/') ? (file as UserFile).url : null)
        : (file as CanvasUploadItem).previewUrl

      // Determine node type: image -> screenshot, PDF -> file, others -> file
      const isPdf = fileType === 'application/pdf'
      const nodeType = fileType.startsWith('image/') ? 'screenshot' : 'file'

      // Get center position of viewport
      const centerPosition = instance.screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      })

      // Calculate node dimensions
      let nodeWidth = 360
      let nodeHeight = 240
      const isImage = fileType.startsWith('image/')

      if (isImage && previewUrl) {
        // For images, try to get dimensions or use default
        const TARGET_WIDTH = 500
        const TARGET_HEIGHT_CAP = 500
        // We'll use default dimensions and let the node handle image sizing
        nodeWidth = TARGET_WIDTH
        nodeHeight = TARGET_HEIGHT_CAP + 120 // Add padding for header
      } else if (isPdf) {
        // Default file node size
        nodeWidth = 700
        nodeHeight = 600
      }

      const newNodeId = nanoid()
      const timestamp = new Date().toISOString()

      // Calculate z-index: get max from existing nodes and add 1
      const existingNodes = instance.getNodes()
      const currentMaxZIndex = Math.max(0, ...existingNodes.map(node => (node.data as any)?.zIndex || 0))
      const nextZIndex = currentMaxZIndex + 1

      const newNode: Node = {
        id: newNodeId,
        type: nodeType,
        data: {
          label: fileName,
          canvasId,
          userId,
          nodeType,
          fileName,
          fileType,
          fileUrl,
          previewUrl,
          processingStatus: 'uploaded',
          processingMessage: null,
          width: nodeWidth,
          height: nodeHeight,
          createdAt: timestamp,
          zIndex: nextZIndex,
        },
        position: {
          x: centerPosition.x - nodeWidth / 2,
          y: centerPosition.y - nodeHeight / 2,
        },
        connectable: true,
        selected: true,
        width: nodeWidth,
        height: nodeHeight,
      }

      // Add node to canvas
      instance.setNodes((existingNodes) => {
        const deselectedNodes = existingNodes.map((n) => ({ ...n, selected: false }))
        return [...deselectedNodes, newNode]
      })

      // Center view on new node
      instance.setCenter(centerPosition.x, centerPosition.y, { zoom: 1.1, duration: 500 })
    } catch (error) {
      console.error('Error importing file:', error)
      alert('Failed to import file. Please try again.')
    }
  }, [canvasId, userId])

  const handleDownload = (fileUrl?: string | null, fileName?: string) => {
    if (!fileUrl) {
      console.warn('No file URL provided for download')
      return
    }
    
    try {
      // Create a temporary anchor element to trigger download
      const link = document.createElement('a')
      link.href = fileUrl
      link.download = fileName || 'download'
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      
      // Append to body, click, and remove
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } catch (error) {
      console.error('Error downloading file:', error)
      // Fallback to opening in new tab if download fails
      window.open(fileUrl, '_blank', 'noopener,noreferrer')
    }
  }

  // Helper functions
  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i]
  }

  const getFileType = (file: CanvasUploadItem | UserFile) => {
    if ('fileType' in file) return file.fileType
    const userFile = file as UserFile
    return userFile.metadata?.mimetype || 'application/octet-stream'
  }

  const getFileName = (file: CanvasUploadItem | UserFile) => {
    if ('fileName' in file) return file.fileName || file.label || 'File'
    const userFile = file as UserFile
    return userFile.name
  }

  const getFileUrl = (file: CanvasUploadItem | UserFile) => {
    if ('fileUrl' in file) return file.fileUrl
    const userFile = file as UserFile
    return userFile.url
  }

  const getPreviewUrl = (file: CanvasUploadItem | UserFile) => {
    if ('previewUrl' in file) return file.previewUrl
    const userFile = file as UserFile
    const fileType = getFileType(file)
    return fileType.startsWith('image/') ? userFile.url : null
  }

  const _isImage = (file: CanvasUploadItem | UserFile) => {
    const fileType = getFileType(file)
    return fileType.startsWith('image/')
  }

  // Combine current canvas uploads with all user files
  const allDisplayFiles = [
    ...currentUploads.map(u => ({ type: 'current' as const, data: u })),
    ...allFiles
      .filter(file => !currentUploads.some(u => u.fileUrl === file.url))
      .map(f => ({ type: 'previous' as const, data: f }))
  ]

  // Separate into images and other files
  const imageFiles = allDisplayFiles.filter(item => {
    const file = item.data
    const fileType = getFileType(file)
    return fileType.startsWith('image/')
  })

  const otherFiles = allDisplayFiles.filter(item => {
    const file = item.data
    const fileType = getFileType(file)
    return !fileType.startsWith('image/')
  })

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-col gap-3 px-2 py-3 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400">All previously uploaded files and images</p>
          </div>
        </div>
        {/* Filter Tabs */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              filter === 'all'
                ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            All ({allDisplayFiles.length})
          </button>
          <button
            onClick={() => setFilter('images')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              filter === 'images'
                ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            Images ({imageFiles.length})
          </button>
          <button
            onClick={() => setFilter('files')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              filter === 'files'
                ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            Files ({otherFiles.length})
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="p-4 flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <Spinner size={16} />
            <span>Loading files...</span>
          </div>
        ) : error ? (
          <div className="p-4 text-sm text-red-500 dark:text-red-400 text-center">
            {error}
          </div>
        ) : allDisplayFiles.length === 0 ? (
          <div className="p-4 text-sm text-gray-500 dark:text-gray-400">
            No uploaded files yet. Upload files or images to see them here.
          </div>
        ) : (
          <div className="flex flex-col gap-6 p-4">
            {/* Images Section */}
            {(filter === 'all' || filter === 'images') && imageFiles.length > 0 && (
              <div>
                {filter === 'all' && (
                  <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide mb-3">
                    Images ({imageFiles.length})
                  </h3>
                )}
                <div className="grid grid-cols-3 gap-3">
                  {imageFiles.map((item, index) => {
                    const upload = item.data
                    const fileUrl = getFileUrl(upload)
                    const previewUrl = getPreviewUrl(upload)
                    const fileName = getFileName(upload)
                    const fileType = getFileType(upload)
                    const isDraggable = Boolean(fileUrl)
                    const draggableProps: Partial<HTMLAttributes<HTMLDivElement>> = isDraggable
                      ? {
                          draggable: true,
                          onDragStart: (event: DragEvent<HTMLDivElement>) => handleDragStart(event, upload),
                        }
                      : {
                          draggable: false,
                        }

                    const fileSize = 'size' in upload ? upload.size : 0
                    const uploadId = item.type === 'current' && 'id' in upload ? upload.id : ('path' in upload ? upload.path : `file-${index}`)

                    const menuId = `menu-${uploadId}`
                    const isMenuOpen = openMenuId === menuId

                    return (
                      <div
                        key={uploadId}
                        className={`relative bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-3 flex flex-col gap-2 ${
                          isDraggable ? 'cursor-grab active:cursor-grabbing hover:shadow-md' : 'opacity-70'
                        } ${item.type === 'previous' ? 'bg-gray-50/50 dark:bg-gray-800/50' : ''} transition-shadow`}
                        {...draggableProps}
                      >
                        {/* Three-dot menu button */}
                        <div className="absolute top-2 right-2 z-10" ref={(el) => { menuRefs.current[menuId] = el }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenMenuId(isMenuOpen ? null : menuId)
                            }}
                            className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                            title="More options"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          
                          {/* Dropdown menu */}
                          {isMenuOpen && (() => {
                            const isUserFile = 'url' in upload
                            const fileNodeId = isUserFile ? (upload as UserFile).nodeId : (upload as CanvasUploadItem).nodeId
                            const isDeleting = deletingFileId === fileNodeId
                            
                            return (
                              <div className="absolute top-8 right-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md shadow-lg py-1 min-w-[120px] z-20">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleDeleteFile(upload)
                                  }}
                                  disabled={isDeleting}
                                  className="w-full px-3 py-2 text-left text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {isDeleting ? (
                                    <>
                                      <Spinner size={12} />
                                      Deleting...
                                    </>
                                  ) : (
                                    <>
                                      <Trash2 className="w-3 h-3" />
                                      Delete
                                    </>
                                  )}
                                </button>
                              </div>
                            )
                          })()}
                        </div>

                        {/* Image Preview */}
                        {previewUrl && (
                          <div className="w-full aspect-square overflow-hidden rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
                            <img
                              src={previewUrl}
                              alt={fileName}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}

                        {/* File Name */}
                        <div className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate" title={fileName}>
                          {fileName}
                        </div>

                        {/* File Type Badge */}
                        <div className="text-[10px] text-gray-500 dark:text-gray-400 uppercase truncate">
                          {fileType.split('/')[1] || 'Unknown'}
                        </div>

                        {/* File Size or Status */}
                        {item.type === 'previous' && fileSize > 0 && (
                          <div className="text-[10px] text-gray-400 dark:text-gray-500">
                            {formatFileSize(fileSize)}
                          </div>
                        )}
                        {item.type === 'current' && 'processingStatus' in upload && (
                          <div className="text-[10px] text-gray-400 dark:text-gray-500">
                            {upload.processingStatus || 'idle'}
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div className="flex items-center gap-2 mt-auto pt-2 border-t border-gray-200 dark:border-gray-700">
                          {fileUrl && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleDownload(fileUrl, fileName)
                              }}
                              className="flex-1 text-[10px] text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 hover:underline"
                              title="Download"
                            >
                              Download
                            </button>
                          )}
                          {fileUrl && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleImportFile(upload)
                              }}
                              className="flex-1 text-[10px] text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300 hover:underline flex items-center justify-center gap-1"
                              title="Import to canvas"
                            >
                              <Import className="w-3 h-3" />
                              Import
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Other Files Section */}
            {(filter === 'all' || filter === 'files') && otherFiles.length > 0 && (
              <div>
                {filter === 'all' && (
                  <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide mb-3">
                    Files ({otherFiles.length})
                  </h3>
                )}
                <div className="grid grid-cols-3 gap-3">
                  {otherFiles.map((item, index) => {
                    const upload = item.data
                    const fileUrl = getFileUrl(upload)
                    const _previewUrl = getPreviewUrl(upload)
                    const fileName = getFileName(upload)
                    const fileType = getFileType(upload)
                    const isDraggable = Boolean(fileUrl)
                    const draggableProps: Partial<HTMLAttributes<HTMLDivElement>> = isDraggable
                      ? {
                          draggable: true,
                          onDragStart: (event: DragEvent<HTMLDivElement>) => handleDragStart(event, upload),
                        }
                      : {
                          draggable: false,
                        }

                    const fileSize = 'size' in upload ? upload.size : 0
                    const baseId = item.type === 'current' && 'id' in upload 
                      ? upload.id 
                      : ('path' in upload ? (upload as UserFile).path : `file-${index}`)
                    const uploadId = `${item.type}-${baseId}` // Include type to ensure uniqueness
                    const menuId = `menu-${uploadId}`
                    const isMenuOpen = openMenuId === menuId

                    return (
                      <div
                        key={uploadId}
                        className={`relative bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-3 flex flex-col gap-2 ${
                          isDraggable ? 'cursor-grab active:cursor-grabbing hover:shadow-md' : 'opacity-70'
                        } ${item.type === 'previous' ? 'bg-gray-50/50 dark:bg-gray-800/50' : ''} transition-shadow`}
                        {...draggableProps}
                      >
                        {/* Three-dot menu button */}
                        <div className="absolute top-2 right-2 z-10" ref={(el) => { menuRefs.current[menuId] = el }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenMenuId(isMenuOpen ? null : menuId)
                            }}
                            className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                            title="More options"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          
                          {/* Dropdown menu */}
                          {isMenuOpen && (() => {
                            const isUserFile = 'url' in upload
                            const fileNodeId = isUserFile ? (upload as UserFile).nodeId : (upload as CanvasUploadItem).nodeId
                            const isDeleting = deletingFileId === fileNodeId
                            
                            return (
                              <div className="absolute top-8 right-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md shadow-lg py-1 min-w-[120px] z-20">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleDeleteFile(upload)
                                  }}
                                  disabled={isDeleting}
                                  className="w-full px-3 py-2 text-left text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {isDeleting ? (
                                    <>
                                      <Spinner size={12} />
                                      Deleting...
                                    </>
                                  ) : (
                                    <>
                                      <Trash2 className="w-3 h-3" />
                                      Delete
                                    </>
                                  )}
                                </button>
                              </div>
                            )
                          })()}
                        </div>

                        {/* File Icon */}
                        <div className="w-full aspect-square flex items-center justify-center rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
                          <File className="w-8 h-8 text-gray-400 dark:text-gray-500" />
                        </div>

                        {/* File Name */}
                        <div className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate" title={fileName}>
                          {fileName}
                        </div>

                        {/* File Type Badge */}
                        <div className="text-[10px] text-gray-500 dark:text-gray-400 uppercase truncate">
                          {fileType.split('/')[1] || 'Unknown'}
                        </div>

                        {/* File Size or Status */}
                        {item.type === 'previous' && fileSize > 0 && (
                          <div className="text-[10px] text-gray-400 dark:text-gray-500">
                            {formatFileSize(fileSize)}
                          </div>
                        )}
                        {item.type === 'current' && 'processingStatus' in upload && (
                          <div className="text-[10px] text-gray-400 dark:text-gray-500">
                            {upload.processingStatus || 'idle'}
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div className="flex items-center gap-2 mt-auto pt-2 border-t border-gray-200 dark:border-gray-700">
                          {fileUrl && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleDownload(fileUrl, fileName)
                              }}
                              className="flex-1 text-[10px] text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 hover:underline"
                              title="Download"
                            >
                              Download
                            </button>
                          )}
                          {fileUrl && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleImportFile(upload)
                              }}
                              className="flex-1 text-[10px] text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300 hover:underline flex items-center justify-center gap-1"
                              title="Import to canvas"
                            >
                              <Import className="w-3 h-3" />
                              Import
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
