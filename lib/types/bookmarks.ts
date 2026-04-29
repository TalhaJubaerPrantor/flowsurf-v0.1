/**
 * Bookmark Metadata Types
 *
 * Provides strongly-typed helpers for working with bookmark metadata stored
 * in Supabase. Metadata is stored as JSONB on the `canvas_bookmarks` table
 * and may describe either text selections or entire node snapshots.
 */

import type { CanvasBookmark } from './database'
import type { Node } from 'reactflow'

export type BookmarkKind = 'text-selection' | 'node'

export type BookmarkCategory =
  | 'all'
  | 'chat'
  | 'prompt'
  | 'research'
  | 'pdf'
  | 'image'
  | 'note'
  | 'text'

export interface BookmarkDimensions {
  width?: number | null
  height?: number | null
}

export interface BookmarkNodeSnapshot {
  /**
   * Semantic node type (e.g. chat, prompt, research, file, note, screenshot)
   */
  nodeType: string
  /**
   * React Flow node type (e.g. chat, prompt, file, note, screenshot, importPlaceholder)
   */
  reactFlowType: string
  /**
   * Raw React Flow node data (must remain serialisable)
   */
  data: Record<string, unknown>
  /**
   * Optional React Flow dimensions if they were explicitly set
   */
  dimensions?: BookmarkDimensions | null
  /**
   * Optional semantic size information stored inside node data
   */
  dataDimensions?: BookmarkDimensions | null
  /**
   * Any additional metadata that helps recreate node behaviour
   */
  extras?: Record<string, unknown> | null
}

export interface TextSelectionMetadata {
  kind: 'text-selection'
  html: string | null
  nodeLabel: string | null | undefined
  nodeType: string
  extractedAt: string
}

export interface NodeBookmarkMetadata {
  kind: 'node'
  nodeType: string
  nodeLabel: string | null | undefined
  savedAt: string
  nodeSnapshot: BookmarkNodeSnapshot
}

export type BookmarkMetadata = TextSelectionMetadata | NodeBookmarkMetadata

/**
 * Type guard to check if bookmark metadata is node-based.
 */
export const isNodeBookmarkMetadata = (
  metadata: unknown
): metadata is NodeBookmarkMetadata =>
  Boolean(
    metadata &&
      typeof metadata === 'object' &&
      (metadata as Record<string, unknown>).kind === 'node' &&
      (metadata as Record<string, unknown>).nodeSnapshot
  )

/**
 * Type guard for text selection metadata.
 */
export const isTextSelectionMetadata = (
  metadata: unknown
): metadata is TextSelectionMetadata =>
  Boolean(
    metadata &&
      typeof metadata === 'object' &&
      (metadata as Record<string, unknown>).kind === 'text-selection'
  )

/**
 * Helper to safely parse bookmark metadata, providing defaults when structure
 * differs from the latest schema.
 */
export const parseBookmarkMetadata = (
  bookmark: CanvasBookmark
): BookmarkMetadata | null => {
  const raw = bookmark.metadata
  if (!raw || typeof raw !== 'object') {
    return null
  }

  if (isNodeBookmarkMetadata(raw)) {
    return raw
  }

  if (isTextSelectionMetadata(raw)) {
    return raw
  }

  // Backwards compatibility: older metadata only stored html/nodeType/nodeLabel
  const legacy = raw as Record<string, unknown>
  if ('html' in legacy) {
    return {
      kind: 'text-selection',
      html: typeof legacy.html === 'string' ? legacy.html : null,
      nodeLabel:
        typeof legacy.nodeLabel === 'string' ? legacy.nodeLabel : null,
      nodeType: String(legacy.nodeType ?? bookmark.node_type ?? 'unknown'),
      extractedAt:
        typeof legacy.extractedAt === 'string'
          ? legacy.extractedAt
          : new Date(bookmark.created_at).toISOString(),
    }
  }

  if ('nodeSnapshot' in legacy) {
    const snapshot = legacy.nodeSnapshot as Record<string, unknown> | null
    return {
      kind: 'node',
      nodeType: String(
        legacy.nodeType ??
          bookmark.node_type ??
          snapshot?.nodeType ??
          snapshot?.reactFlowType ??
          'unknown'
      ),
      nodeLabel:
        typeof legacy.nodeLabel === 'string'
          ? legacy.nodeLabel
          : snapshot && typeof snapshot === 'object' && 'nodeLabel' in snapshot
            ? (snapshot.nodeLabel as string | null | undefined)
            : null,
      savedAt:
        typeof legacy.savedAt === 'string'
          ? legacy.savedAt
          : new Date(bookmark.created_at).toISOString(),
      nodeSnapshot: {
        nodeType: String(
          snapshot?.nodeType ??
            snapshot?.reactFlowType ??
            bookmark.node_type ??
            'unknown'
        ),
        reactFlowType: String(
          snapshot?.reactFlowType ?? bookmark.node_type ?? 'default'
        ),
        data:
          (snapshot?.data && typeof snapshot.data === 'object'
            ? (snapshot.data as Record<string, unknown>)
            : {}) ?? {},
        dimensions:
          (snapshot?.dimensions &&
            typeof snapshot.dimensions === 'object'
            ? (snapshot.dimensions as BookmarkDimensions)
            : undefined) ?? undefined,
        dataDimensions:
          (snapshot?.dataDimensions &&
            typeof snapshot.dataDimensions === 'object'
            ? (snapshot.dataDimensions as BookmarkDimensions)
            : undefined) ?? undefined,
        extras:
          (snapshot?.extras && typeof snapshot.extras === 'object'
            ? (snapshot.extras as Record<string, unknown>)
            : undefined) ?? undefined,
      },
    }
  }

  return null
}

/**
 * Serialisable snapshot built from a React Flow node.
 */
export const buildNodeSnapshot = (node: Node): BookmarkNodeSnapshot => {
  const { data, type, width, height, id } = node
  const serialisableData =
    data && typeof data === 'object'
      ? JSON.parse(JSON.stringify(data))
      : {}
  const semanticType =
    (typeof data === 'object' &&
      data !== null &&
      'nodeType' in data &&
      typeof (data as Record<string, unknown>).nodeType === 'string'
      ? ((data as Record<string, unknown>).nodeType as string)
      : type) ?? type

  const dimensions: BookmarkDimensions | undefined =
    typeof width === 'number' || typeof height === 'number'
      ? { width: width ?? null, height: height ?? null }
      : undefined

  const dataDimensions =
    typeof data === 'object' && data !== null && 'noteDimensions' in data
      ? ((data as Record<string, unknown>).noteDimensions as
          | BookmarkDimensions
          | undefined)
      : undefined

  return {
    nodeType: String(semanticType ?? 'unknown'),
    reactFlowType: String(type ?? 'default'),
    data: serialisableData as Record<string, unknown>,
    dimensions,
    dataDimensions,
    extras: { originalNodeId: id },
  }
}
