import type { CanvasBookmark } from '@/lib/types/database'
import {
  type BookmarkCategory,
  parseBookmarkMetadata,
  isNodeBookmarkMetadata,
  isTextSelectionMetadata,
  type BookmarkMetadata,
} from '@/lib/types/bookmarks'

const CATEGORIES: BookmarkCategory[] = [
  'all',
  'chat',
  'prompt',
  'research',
  'pdf',
  'image',
  'note',
  'text',
]

const CATEGORY_LABELS: Record<BookmarkCategory, string> = {
  all: 'All',
  chat: 'Chat',
  prompt: 'Prompt',
  research: 'Research',
  pdf: 'PDF',
  image: 'Image',
  note: 'Note',
  text: 'Text',
}

const normalizeString = (value: unknown) =>
  typeof value === 'string' ? value.toLowerCase() : ''

const detectCategoryFromNodeData = (
  nodeType: string,
  data: Record<string, unknown>
): BookmarkCategory => {
  const lowered = normalizeString(nodeType)

  if (lowered === 'chat') return 'chat'
  if (lowered === 'prompt') return 'prompt'
  if (lowered === 'research') return 'research'
  if (lowered === 'note' || lowered === 'text') return 'note'
  if (lowered === 'screenshot') return 'image'

  if (lowered === 'file') {
    const fileType = normalizeString(data.fileType)
    const mimeType = normalizeString(data.mimeType)
    const nodeLabel = normalizeString(data.label)
    const fileName = normalizeString(data.fileName)

    if (fileType.includes('pdf') || mimeType.includes('pdf') || fileName.endsWith('.pdf')) {
      return 'pdf'
    }

    if (
      fileType.includes('image') ||
      mimeType.startsWith('image/') ||
      nodeLabel.includes('image') ||
      fileName.match(/\.(png|jpg|jpeg|gif|webp)$/)
    ) {
      return 'image'
    }

    return 'note'
  }

  return 'text'
}

export const determineBookmarkCategory = (bookmark: CanvasBookmark): BookmarkCategory => {
  const metadata = parseBookmarkMetadata(bookmark)
  if (!metadata) {
    const fallbackType = normalizeString(bookmark.node_type)
    return detectCategoryFromNodeData(fallbackType, {})
  }

  if (isTextSelectionMetadata(metadata)) {
    return 'text'
  }

  if (isNodeBookmarkMetadata(metadata)) {
    return detectCategoryFromNodeData(metadata.nodeSnapshot.nodeType, metadata.nodeSnapshot.data)
  }

  const fallbackType = normalizeString(bookmark.node_type)
  return detectCategoryFromNodeData(fallbackType, {})
}

export const getBookmarkCategoryLabel = (category: BookmarkCategory) =>
  CATEGORY_LABELS[category]

export const getBookmarkCategories = () => CATEGORIES.slice()

export const metadataHasNodeSnapshot = (
  metadata: BookmarkMetadata | null
): metadata is Extract<BookmarkMetadata, { kind: 'node' }> =>
  Boolean(metadata && metadata.kind === 'node')
