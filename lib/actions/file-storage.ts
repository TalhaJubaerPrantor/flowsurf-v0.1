/**
 * FILE STORAGE ACTIONS - Handle file uploads to Supabase Storage
 * 
 * Key Responsibilities:
 * - Upload files to Supabase Storage buckets
 * - Generate file paths per user/canvas/node
 * - Delete files when nodes are removed
 * - Get signed URLs for file access
 * 
 * Storage Structure:
 * - Bucket: canvas-files
 * - Path: {userId}/{canvasId}/{nodeId}/{filename}
 * 
 * Dependencies: Supabase Storage
 * Used by: FileNode component
 */

'use server'

import { createClient } from '@/lib/supabase/server'

/**
 * Upload a file to Supabase Storage
 * 
 * WHAT: Uploads files to Supabase Storage bucket
 * WHY: Server action for direct file upload from client
 * HOW: Converts ArrayBuffer to Blob, uploads to user-specific path
 * 
 * FILE SIZE LIMITS:
 * - Next.js Server Action: 50MB (configured in next.config.ts)
 * - Supabase Free Tier: 1GB total storage
 * - Supabase Pro: 100GB total storage
 * 
 * STORAGE PATH: {userId}/{canvasId}/{nodeId}/{filename}
 * SECURITY: RLS policies ensure users can only access their own files
 * 
 * @param fileData - File as ArrayBuffer (from file.arrayBuffer())
 * @param fileName - Original filename
 * @param fileType - MIME type (e.g., 'application/pdf')
 * @param canvasId - Canvas ID for organization
 * @param nodeId - Node ID (document node that owns this file)
 * @returns Public URL and path of uploaded file
 * 
 * @throws Error if user not authenticated or upload fails
 */
export async function uploadFile(
  fileData: ArrayBuffer,
  fileName: string,
  fileType: string,
  canvasId: string,
  nodeId: string
) {
  const supabase = await createClient()
  
  // AUTHENTICATION: Verify user is logged in
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  
  if (userError || !user) {
    console.error('Upload failed: User not authenticated', userError)
    throw new Error('User not authenticated')
  }

  try {
    // VALIDATION: Check file size (client-side should also validate)
    const fileSizeMB = fileData.byteLength / (1024 * 1024)
    if (fileSizeMB > 50) {
      throw new Error(`File too large: ${fileSizeMB.toFixed(2)}MB (max 50MB)`)
    }

    // STORAGE PATH: Organize by user/canvas/node for easy management
    // Example: 123e4567-e89b-12d3-a456-426614174000/canvas-1/node-2/document.pdf
    const filePath = `${user.id}/${canvasId}/${nodeId}/${fileName}`
    
    console.log(`Uploading file: ${fileName} (${fileSizeMB.toFixed(2)}MB) to ${filePath}`)
    
    // UPLOAD: Convert ArrayBuffer to Blob for upload
    // WHY: Supabase storage expects Blob or File, not ArrayBuffer
    const blob = new Blob([fileData], { type: fileType })
    
    const { data, error } = await supabase.storage
      .from('canvas-files')
      .upload(filePath, blob, {
        contentType: fileType,
        upsert: true, // BEHAVIOR: Replace file if already exists
        cacheControl: '3600', // Cache for 1 hour
      })

    if (error) {
      console.error('Supabase storage error:', error)
      throw new Error(`Failed to upload file: ${error.message}`)
    }

    // PUBLIC URL: Get public URL for file access
    // WHY: We need this URL for document processing and display
    const { data: publicUrlData } = supabase.storage
      .from('canvas-files')
      .getPublicUrl(filePath)

    console.log(`✓ File uploaded successfully: ${publicUrlData.publicUrl}`)

    return {
      path: data.path,
      publicUrl: publicUrlData.publicUrl,
    }
  } catch (error) {
    console.error('Error uploading file:', error)
    
    // ENHANCED ERROR MESSAGE: Help debug upload issues
    if (error instanceof Error) {
      if (error.message.includes('413')) {
        throw new Error('File too large for upload. Maximum size is 50MB.')
      }
      if (error.message.includes('timeout')) {
        throw new Error('Upload timeout. Please check your internet connection.')
      }
    }
    
    throw error
  }
}

/**
 * Delete a file from Supabase Storage
 * 
 * @param canvasId - Canvas ID
 * @param nodeId - Node ID
 */
export async function deleteFile(canvasId: string, nodeId: string) {
  const supabase = await createClient()
  
  // Get current user
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  
  if (userError || !user) {
    throw new Error('User not authenticated')
  }

  try {
    // List all files for this node
    const { data: files, error: listError } = await supabase.storage
      .from('canvas-files')
      .list(`${user.id}/${canvasId}/${nodeId}`)

    if (listError) {
      throw listError
    }

    if (!files || files.length === 0) {
      return // No files to delete
    }

    // Delete all files for this node
    const filePaths = files.map(
      file => `${user.id}/${canvasId}/${nodeId}/${file.name}`
    )

    const { error: deleteError } = await supabase.storage
      .from('canvas-files')
      .remove(filePaths)

    if (deleteError) {
      console.error('Error deleting files:', deleteError)
      throw deleteError
    }

    console.log(`Deleted ${filePaths.length} file(s) for node ${nodeId}`)
  } catch (error) {
    console.error('Error in deleteFile:', error)
    throw error
  }
}

/**
 * Delete all files for a canvas
 * 
 * @param canvasId - Canvas ID
 */
export async function deleteCanvasFiles(canvasId: string) {
  const supabase = await createClient()
  
  // Get current user
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  
  if (userError || !user) {
    throw new Error('User not authenticated')
  }

  try {
    // List all files for this canvas
    const { data: files, error: listError } = await supabase.storage
      .from('canvas-files')
      .list(`${user.id}/${canvasId}`, {
        limit: 1000,
        sortBy: { column: 'name', order: 'asc' },
      })

    if (listError) {
      throw listError
    }

    if (!files || files.length === 0) {
      return // No files to delete
    }

    // Delete all files recursively
    const filePaths = files.map(
      file => `${user.id}/${canvasId}/${file.name}`
    )

    const { error: deleteError } = await supabase.storage
      .from('canvas-files')
      .remove(filePaths)

    if (deleteError) {
      console.error('Error deleting canvas files:', deleteError)
      throw deleteError
    }

    console.log(`Deleted ${filePaths.length} file(s) for canvas ${canvasId}`)
  } catch (error) {
    console.error('Error in deleteCanvasFiles:', error)
    throw error
  }
}

/**
 * Get file URL from storage
 * 
 * @param filePath - File path in storage
 * @returns Public URL
 */
export async function getFileUrl(filePath: string) {
  const supabase = await createClient()
  
  const { data } = supabase.storage
    .from('canvas-files')
    .getPublicUrl(filePath)

  return data.publicUrl
}

/**
 * List all uploaded files for the current user
 * Queries the database for file and screenshot nodes with file URLs
 * 
 * @returns Array of file information
 */
export async function listUserFiles() {
  const supabase = await createClient()
  
  // Get current user
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  
  if (userError || !user) {
    throw new Error('User not authenticated')
  }

  try {
    // Query all file and screenshot nodes from the database
    // We'll filter for files with URLs in the processing step
    // This is more reliable than trying to recursively list from storage
    const { data: fileNodes, error: queryError } = await supabase
      .from('canvas_nodes')
      .select('id, canvas_id, node_type, file_url, file_name, file_type, node_data, created_at, updated_at')
      .eq('user_id', user.id)
      .in('node_type', ['file', 'screenshot'])
      .order('updated_at', { ascending: false })
      .limit(1000)

    if (queryError) {
      console.error('Error querying user files from database:', queryError)
      throw queryError
    }

    if (!fileNodes || fileNodes.length === 0) {
      console.log('No file or screenshot nodes found for user')
      return []
    }

    console.log(`Found ${fileNodes.length} file/screenshot nodes, filtering for those with file URLs...`)

    console.log(`Found ${fileNodes.length} file/screenshot nodes, filtering for those with file URLs...`)

    // Helper function to get MIME type from filename
    const getMimeType = (filename: string | null, fileType: string | null): string => {
      if (fileType) return fileType
      if (!filename) return 'application/octet-stream'
      const ext = filename.split('.').pop()?.toLowerCase()
      const mimeTypes: Record<string, string> = {
        'pdf': 'application/pdf',
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'png': 'image/png',
        'gif': 'image/gif',
        'webp': 'image/webp',
        'txt': 'text/plain',
        'csv': 'text/csv',
        'json': 'application/json',
        'js': 'text/javascript',
        'py': 'text/x-python',
        'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      }
      return mimeTypes[ext || ''] || 'application/octet-stream'
    }

    // Transform database records to file list format
    const allFiles: Array<{
      path: string
      name: string
      url: string
      size: number
      created_at: string
      updated_at: string
      metadata: Record<string, any>
      canvasId?: string
      nodeId?: string
    }> = []

    for (const node of fileNodes) {
      const nodeData = (node.node_data || {}) as Record<string, any>
      
      // Get file URL from various possible locations
      // Priority: file_url column > node_data.fileUrl > node_data.previewUrl
      let fileUrl: string | null = null
      
      // Check file_url column first
      if (node.file_url && typeof node.file_url === 'string') {
        fileUrl = node.file_url
      }
      // Then check node_data
      else if (nodeData) {
        fileUrl = nodeData.fileUrl || nodeData.file_url || nodeData.previewUrl || nodeData.preview_url || null
      }
      
      // Skip if no file URL found
      if (!fileUrl) {
        continue
      }
      
      const fileName = (node.file_name as string) || nodeData?.fileName || nodeData?.file_name || 'Untitled'
      const fileType = (node.file_type as string) || nodeData?.fileType || nodeData?.file_type || null
      
      const finalUrl = fileUrl
      const mimeType = getMimeType(fileName, fileType)
      
      // Extract path from URL if possible, or construct from node info
      let filePath = finalUrl
      try {
        const urlObj = new URL(finalUrl)
        // Extract path from Supabase storage URL
        const pathMatch = urlObj.pathname.match(/\/storage\/v1\/object\/public\/canvas-files\/(.+)/)
        if (pathMatch) {
          filePath = pathMatch[1]
        }
      } catch {
        // If URL parsing fails, use a constructed path
        filePath = `${user.id}/${node.canvas_id}/${node.id}/${fileName}`
      }

      allFiles.push({
        path: filePath,
        name: fileName,
        url: finalUrl,
        size: nodeData.size || nodeData.fileSize || 0,
        created_at: node.created_at || new Date().toISOString(),
        updated_at: node.updated_at || node.created_at || new Date().toISOString(),
        metadata: {
          mimetype: mimeType,
          ...nodeData,
        },
        canvasId: node.canvas_id,
        nodeId: node.id,
      })
    }

    console.log(`Successfully loaded ${allFiles.length} files from database`)
    return allFiles
  } catch (error) {
    console.error('Error in listUserFiles:', error)
    throw error
  }
}

/**
 * Delete a file directly from storage by file URL
 * 
 * @param fileUrl - Public URL of the file to delete
 * @returns Success status
 */
export async function deleteFileByUrl(fileUrl: string) {
  const supabase = await createClient()
  
  // Get current user
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  
  if (userError || !user) {
    throw new Error('User not authenticated')
  }

  try {
    // Extract file path from Supabase storage URL
    // Format: https://{project}.supabase.co/storage/v1/object/public/canvas-files/{path}
    const urlObj = new URL(fileUrl)
    const pathMatch = urlObj.pathname.match(/\/storage\/v1\/object\/public\/canvas-files\/(.+)/)
    
    if (!pathMatch) {
      throw new Error('Invalid file URL format')
    }

    const filePath = pathMatch[1]
    
    // Verify the file belongs to the current user (security check)
    if (!filePath.startsWith(`${user.id}/`)) {
      throw new Error('Access denied: File does not belong to current user')
    }

    // Delete the file from storage
    const { error: deleteError } = await supabase.storage
      .from('canvas-files')
      .remove([filePath])

    if (deleteError) {
      console.error('Error deleting file from storage:', deleteError)
      throw deleteError
    }

    console.log(`Successfully deleted file from storage: ${filePath}`)
    return { success: true }
  } catch (error) {
    console.error('Error in deleteFileByUrl:', error)
    throw error
  }
}

/**
 * Delete a file node from the database and storage
 * 
 * @param nodeId - Node ID to delete
 * @param canvasId - Canvas ID (optional, will be fetched if not provided)
 * @returns Success status
 */
export async function deleteFileNode(nodeId: string, canvasId?: string) {
  const supabase = await createClient()
  
  // Get current user
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  
  if (userError || !user) {
    throw new Error('User not authenticated')
  }

  try {
    // First, get the node to find canvasId and file info
    const { data: node, error: nodeError } = await supabase
      .from('canvas_nodes')
      .select('id, canvas_id, node_type, file_url, file_name')
      .eq('id', nodeId)
      .eq('user_id', user.id)
      .single()

    if (nodeError || !node) {
      throw new Error('Node not found or access denied')
    }

    const finalCanvasId = canvasId || node.canvas_id

    // Delete file from storage if it exists
    if (node.file_url || node.node_type === 'file' || node.node_type === 'screenshot') {
      try {
        // Try deleting by nodeId first (standard method)
        await deleteFile(finalCanvasId, nodeId)
      } catch (storageError) {
        // If that fails, try deleting by file URL if available
        if (node.file_url && typeof node.file_url === 'string') {
          try {
            console.log('Falling back to delete by URL:', node.file_url)
            await deleteFileByUrl(node.file_url)
          } catch (urlError) {
            // Log but don't fail if storage deletion fails (file might already be deleted)
            console.warn('Failed to delete file from storage by URL:', urlError)
          }
        } else {
          // Log but don't fail if storage deletion fails (file might already be deleted)
          console.warn('Failed to delete file from storage:', storageError)
        }
      }
    }

    // Delete the node from database
    const { error: deleteError } = await supabase
      .from('canvas_nodes')
      .delete()
      .eq('id', nodeId)
      .eq('user_id', user.id)

    if (deleteError) {
      console.error('Error deleting node from database:', deleteError)
      throw deleteError
    }

    console.log(`Successfully deleted node ${nodeId} from database`)
    return { success: true }
  } catch (error) {
    console.error('Error in deleteFileNode:', error)
    throw error
  }
}

