/**
 * Canvas Sharing Types
 * 
 * Defines the schema for exporting, importing, and sharing canvases.
 * Supports versioning for backward compatibility.
 */

import type { Node, Edge, Viewport } from 'reactflow'

/**
 * Canvas export format version
 * Increment when making breaking changes to the schema
 */
export const CANVAS_EXPORT_VERSION = '1.0.0'

/**
 * Metadata about the canvas export
 */
export interface CanvasMetadata {
  version: string
  exportedAt: string  // ISO timestamp
  exportedBy?: string // User ID or name
  canvasId: string
  canvasName?: string
  description?: string
  tags?: string[]
}

/**
 * Complete canvas export format
 * This is the root object that gets serialized to JSON
 */
export interface CanvasExport {
  metadata: CanvasMetadata
  nodes: Node[]
  edges: Edge[]
  viewport: Viewport
  settings?: CanvasSettings
}

/**
 * Optional canvas settings
 */
export interface CanvasSettings {
  snapToGrid?: boolean
  gridSize?: number
  theme?: 'light' | 'dark'
  miniMapEnabled?: boolean
}

/**
 * Share link configuration
 */
export interface ShareConfig {
  includeFileContent?: boolean    // Include file/upload node content
  expiresIn?: number              // Hours until expiration (null = never)
  permissions?: 'view' | 'clone'  // View-only or allow cloning
  password?: string               // Optional password protection
}

/**
 * Shared canvas record (stored in database)
 */
export interface SharedCanvas {
  id: string
  canvasId: string
  shareToken: string              // Unique URL-safe token
  canvasData: CanvasExport       // Snapshot of canvas at share time
  permissions: 'view' | 'clone'
  expiresAt: string | null       // ISO timestamp or null for no expiration
  passwordHash?: string          // Bcrypt hash if password-protected
  createdAt: string
  createdBy: string
  viewCount?: number
}

/**
 * Canvas template for quick-start
 */
export interface CanvasTemplate {
  id: string
  name: string
  description: string
  category: 'research' | 'meeting' | 'code' | 'data' | 'general'
  thumbnail?: string             // Base64 or URL to preview image
  canvasData: CanvasExport
  featured?: boolean
  usageCount?: number
  createdAt: string
}

/**
 * Import/Export validation result
 */
export interface ValidationResult {
  valid: boolean
  errors?: string[]
  warnings?: string[]
  migrationsApplied?: string[]   // List of migrations that were applied
}

/**
 * Export options
 */
export interface ExportOptions {
  includeFileContent?: boolean   // Include file/upload node content
  includeResponses?: boolean     // Include prompt node responses
  format?: 'json' | 'compressed' // Future: support compression
  fileName?: string
}

/**
 * Import options
 */
export interface ImportOptions {
  preserveIds?: boolean          // Keep original node IDs or generate new ones
  centerViewport?: boolean       // Center viewport on imported nodes
  clearExisting?: boolean        // Clear existing nodes before import
  mergeMode?: 'replace' | 'append' // Replace all or append to existing
}
