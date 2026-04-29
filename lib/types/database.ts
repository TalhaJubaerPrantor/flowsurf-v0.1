/**
 * DATABASE TYPE DEFINITIONS
 * 
 * TypeScript types for Supabase database tables
 * These match the SQL schema in /database/migrations/
 * 
 * NOTE: We use Supabase directly (no ORM)
 * Schema is defined in SQL files: /database/migrations/001_initial_schema.sql
 */

// =====================================================
// PROFILE TYPES
// =====================================================
export interface Profile {
  id: string // UUID
  email: string
  full_name: string | null
  avatar_url: string | null
  created_at: string // timestamptz
  updated_at: string // timestamptz
  plan?: 'legacy_free' | 'monthly' | 'annual'
  billing_cycle_start?: string | null
  billing_cycle_interval_days?: number | null
  usage_alert_level?: string | null
  usage_cap_override?: number | null
}

export interface NewProfile {
  id: string // UUID
  email: string
  full_name?: string | null
  avatar_url?: string | null
}

// =====================================================
// CANVAS TYPES
// =====================================================
export interface Canvas {
  id: string // UUID
  user_id: string // UUID
  title: string
  content: Record<string, unknown> | null // JSONB
  created_at: string // timestamptz
  updated_at: string // timestamptz
  archived_at?: string | null // timestamptz
}

export interface NewCanvas {
  user_id: string // UUID
  title?: string
  content?: Record<string, unknown> | null // JSONB
}

// =====================================================
// CANVAS FILE TYPES
// =====================================================
export interface CanvasFile {
  id: string // UUID
  canvas_id: string // UUID
  node_id: string
  file_name: string
  file_type: string // 'pdf' | 'document' | 'image' | 'code' | 'unknown'
  file_size: number // bigint
  file_data: Buffer | null // bytea
  file_url: string | null
  metadata: Record<string, unknown> | null // JSONB
  created_at: string | null // timestamptz
  updated_at: string | null // timestamptz
}

export interface NewCanvasFile {
  canvas_id: string // UUID
  node_id: string
  file_name: string
  file_type: string
  file_size: number
  file_data?: Buffer | null
  file_url?: string | null
  metadata?: Record<string, unknown>
}

// =====================================================
// CANVAS EVENT TYPES (Event Sourcing)
// =====================================================
export interface CanvasEvent {
  id: string // UUID
  canvas_id: string // UUID
  event_type: string // 'node_added' | 'node_moved' | 'node_updated' | 'node_deleted' | 'edge_added' | 'edge_deleted' | 'title_changed'
  event_data: Record<string, unknown> // JSONB - specific change data
  user_id: string | null // UUID
  created_at: string // timestamptz
}

export interface NewCanvasEvent {
  canvas_id: string // UUID
  event_type: string
  event_data: Record<string, unknown>
  user_id?: string | null
}

// =====================================================
// CANVAS HISTORY TYPES (Legacy - for backward compatibility)
// =====================================================
export interface CanvasHistory {
  id: string // UUID
  canvas_id: string // UUID
  version_number: number
  content: Record<string, unknown> // JSONB - full canvas state
  title: string
  change_description: string | null
  created_at: string | null // timestamptz
  created_by: string | null // UUID
}

export interface NewCanvasHistory {
  canvas_id: string // UUID
  version_number: number
  content: Record<string, unknown>
  title: string
  change_description?: string | null
  created_by?: string | null
}

// =====================================================
// CANVAS BOOKMARK TYPES
// =====================================================
export interface CanvasBookmark {
  id: string // UUID
  user_id: string // UUID
  canvas_id: string // UUID
  node_id: string
  node_type: string
  title: string | null
  content: string
  metadata: Record<string, unknown> | null
  created_at: string // timestamptz
  updated_at: string // timestamptz
}

export interface NewCanvasBookmark {
  canvas_id: string
  node_id: string
  node_type: string
  content: string
  title?: string | null
  metadata?: Record<string, unknown> | null
}

// =====================================================
// HELPER TYPES
// =====================================================

// File types enum
export type FileType = 'pdf' | 'document' | 'image' | 'code' | 'unknown'

// Canvas event types enum
export type CanvasEventType = 
  | 'node_added'
  | 'node_moved'
  | 'node_updated'
  | 'node_deleted'
  | 'edge_added'
  | 'edge_deleted'
  | 'title_changed'

// Database table names
export type TableName = 
  | 'profiles'
  | 'canvases'
  | 'canvas_files'
  | 'canvas_events'
  | 'canvas_history'
  | 'canvas_bookmarks'
