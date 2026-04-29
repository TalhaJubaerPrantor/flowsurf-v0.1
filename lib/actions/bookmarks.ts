/**
 * CANVAS BOOKMARK ACTIONS
 *
 * Server actions for managing user bookmarks stored in Supabase.
 * Bookmarks capture text selections from canvas nodes so they can be reused later.
 */

'use server'

import { revalidatePath } from 'next/cache'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import type { CanvasBookmark, NewCanvasBookmark } from '@/lib/types/database'
import type { BookmarkMetadata } from '@/lib/types/bookmarks'

interface RequireUserResult {
  supabase: Awaited<ReturnType<typeof createClient>>
  user: User
}

async function requireUser(): Promise<RequireUserResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    throw new Error('User not authenticated')
  }

  return { supabase, user }
}

interface GetBookmarksOptions {
  canvasId?: string
}

export async function getBookmarks(options: GetBookmarksOptions = {}): Promise<CanvasBookmark[]> {
  const { supabase, user } = await requireUser()
  const { canvasId } = options

  let query = supabase
    .from('canvas_bookmarks')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (canvasId) {
    query = query.eq('canvas_id', canvasId)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error loading bookmarks:', error)
    throw new Error('Failed to load bookmarks')
  }

  return data ?? []
}

type CreateBookmarkInput = Omit<NewCanvasBookmark, 'metadata'> & {
  metadata?: BookmarkMetadata | Record<string, unknown> | null
}

export async function createBookmark(input: CreateBookmarkInput): Promise<CanvasBookmark> {
  const { supabase, user } = await requireUser()

  const payload: NewCanvasBookmark = {
    canvas_id: input.canvas_id,
    node_id: input.node_id,
    node_type: input.node_type,
    content: input.content,
    title: input.title ?? null,
    metadata: input.metadata
      ? JSON.parse(JSON.stringify(input.metadata))
      : null,
  }

  const { data, error } = await supabase
    .from('canvas_bookmarks')
    .insert({
      ...payload,
      user_id: user.id,
    })
    .select()
    .single()

  if (error || !data) {
    console.error('Error creating bookmark:', error)
    throw new Error('Failed to create bookmark')
  }

  revalidatePath(`/canvas/${payload.canvas_id}`)
  return data
}

export async function deleteBookmark(bookmarkId: string): Promise<void> {
  const { supabase } = await requireUser()

  const { error } = await supabase
    .from('canvas_bookmarks')
    .delete()
    .eq('id', bookmarkId)

  if (error) {
    console.error('Error deleting bookmark:', error)
    throw new Error('Failed to delete bookmark')
  }
}
