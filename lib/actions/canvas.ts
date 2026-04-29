/**
 * CANVAS ACTIONS - Server actions for canvas operations
 *
 * Key Responsibilities:
 * - Handle canvas creation, reading, updating, and deletion
 * - Manage user's canvas projects
 * - Provide type-safe database operations
 *
 * Dependencies: drizzle-orm, Supabase auth
 * Used by: Canvas dashboard, canvas editor
 */

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { syncNodesToDatabase, syncEdgesToDatabase } from "./canvas-nodes";

interface GetCanvasOptions {
  includeArchived?: boolean;
  limit?: number;
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("User not authenticated");
  }

  return { supabase, user };
}

export async function getCanvases(options: GetCanvasOptions = {}) {
  const { supabase, user } = await requireUser();
  const { includeArchived = false, limit } = options;

  try {
    let query = supabase
      .from("canvases")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (!includeArchived) {
      query = query.is("archived_at", null);
    }

    if (limit) {
      query = query.limit(limit);
    }

    const { data: userCanvases, error } = await query;

    if (error) {
      console.error("Supabase error fetching canvases:", error);
      throw new Error("Failed to fetch canvases");
    }

    return userCanvases || [];
  } catch (error) {
    console.error("Error fetching canvases:", error);
    throw new Error("Failed to fetch canvases");
  }
}

export async function getUserCanvases() {
  const startTime = Date.now();
  const { supabase, user } = await requireUser();
  console.log(`[getUserCanvases] Auth check: ${Date.now() - startTime}ms`);

  try {
    const queryStart = Date.now();
    // Only select minimal fields needed for canvas selection modal
    // Avoid fetching the heavy 'content' JSONB column
    const { data: userCanvases, error } = await supabase
      .from("canvases")
      .select("id, title, updated_at")
      .eq("user_id", user.id)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(100); // Limit to most recent 100 canvases

    console.log(`[getUserCanvases] Database query: ${Date.now() - queryStart}ms`);
    console.log(`[getUserCanvases] Total time: ${Date.now() - startTime}ms`);
    console.log(`[getUserCanvases] Canvases count: ${userCanvases?.length || 0}`);

    if (error) {
      console.error("Supabase error fetching user canvases:", error);
      return { success: false, error: "Failed to fetch canvases" };
    }

    return { success: true, canvases: userCanvases || [] };
  } catch (error) {
    console.error("Error getting user canvases:", error);
    return { success: false, error: "Failed to fetch canvases" };
  }
}

async function createCanvasRecord(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  title: string
) {
  const { data: newCanvas, error } = await supabase
    .from("canvases")
    .insert({
      user_id: userId,
      title,
      content: "{}",
    })
    .select()
    .single();

  if (error) {
    console.error("Supabase error creating canvas:", error);
    throw new Error("Failed to create canvas");
  }

  return newCanvas;
}

export async function createCanvas(formData: FormData) {
  const titleFromForm = (formData.get("title") as string) || "Untitled";
  const { supabase, user } = await requireUser();

  try {
    const canvas = await createCanvasRecord(supabase, user.id, titleFromForm);
    revalidatePath("/");
    return canvas;
  } catch (error) {
    console.error("Error creating canvas:", error);
    throw new Error("Failed to create canvas");
  }
}

export async function createCanvasWithTitle(title = "Untitled") {
  const { supabase, user } = await requireUser();

  const normalizedTitle = title.trim() || "Untitled";

  try {
    const canvas = await createCanvasRecord(supabase, user.id, normalizedTitle);
    revalidatePath("/");
    return canvas;
  } catch (error) {
    console.error("Error creating canvas with title:", error);
    throw new Error("Failed to create canvas");
  }
}

export async function updateCanvas(
  canvasId: string,
  title: string,
  content: string
) {
  const { supabase, user } = await requireUser();

  try {
    // Parse content string to JSON for JSONB column
    const parsedContent = JSON.parse(content);

    // Update canvas using Supabase client
    const { data: updatedCanvas, error } = await supabase
      .from("canvases")
      .update({
        title: title,
        content: parsedContent, // Store as JSON object, not string
        updated_at: new Date().toISOString(),
      })
      .eq("id", canvasId)
      .eq("user_id", user.id) // Ensure user owns the canvas
      .select()
      .single();

    if (error) {
      console.error("Supabase error updating canvas:", error);
      throw new Error("Failed to update canvas");
    }

    // Sync nodes and edges to relational tables for better querying
    // This maintains both JSONB (for React Flow) and relational data (for analytics)
    try {
      if (parsedContent.nodes && Array.isArray(parsedContent.nodes)) {
        await syncNodesToDatabase(canvasId, parsedContent.nodes);
      }
      if (parsedContent.edges && Array.isArray(parsedContent.edges)) {
        await syncEdgesToDatabase(canvasId, parsedContent.edges, user.id);
      }
    } catch (syncError) {
      console.error("Error syncing nodes/edges to database:", syncError);
      // Don't fail the entire update if sync fails - the main canvas update succeeded
    }

    revalidatePath("/");
    return updatedCanvas;
  } catch (error) {
    console.error("Error updating canvas:", error);
    throw new Error("Failed to update canvas");
  }
}

export async function deleteCanvas(canvasId: string) {
  const { supabase, user } = await requireUser();

  try {
    // Soft delete canvas by setting archived_at timestamp (moves to trash)
    const { error } = await supabase
      .from("canvases")
      .update({
        archived_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", canvasId)
      .eq("user_id", user.id); // Ensure user owns the canvas

    if (error) {
      console.error("Supabase error deleting canvas:", error);
      throw new Error("Failed to delete canvas");
    }

    revalidatePath("/");
  } catch (error) {
    console.error("Error deleting canvas:", error);
    throw new Error("Failed to delete canvas");
  }
}

export async function getCanvas(canvasId: string) {
  const { supabase, user } = await requireUser();

  try {
    // Get specific canvas using Supabase client
    const { data: canvas, error } = await supabase
      .from("canvases")
      .select("*")
      .eq("id", canvasId)
      .eq("user_id", user.id) // Ensure user owns the canvas
      .single();

    if (error) {
      console.error("Supabase error fetching canvas:", error);
      throw new Error("Canvas not found");
    }

    return canvas;
  } catch (error) {
    console.error("Error fetching canvas:", error);
    throw new Error("Failed to fetch canvas");
  }
}

export async function renameCanvas(canvasId: string, title: string) {
  const normalizedTitle = title.trim();
  if (!normalizedTitle) {
    throw new Error("Title cannot be empty");
  }

  const { supabase, user } = await requireUser();

  try {
    const { data, error } = await supabase
      .from("canvases")
      .update({
        title: normalizedTitle,
        updated_at: new Date().toISOString(),
      })
      .eq("id", canvasId)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) {
      console.error("Supabase error renaming canvas:", error);
      throw new Error("Failed to rename canvas");
    }

    revalidatePath("/");
    return data;
  } catch (error) {
    console.error("Error renaming canvas:", error);
    throw error;
  }
}

export async function archiveCanvas(canvasId: string) {
  const { supabase, user } = await requireUser();

  try {
    const { data, error } = await supabase
      .from("canvases")
      .update({
        archived_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", canvasId)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) {
      console.error("Supabase error archiving canvas:", error);
      throw new Error("Failed to archive canvas");
    }

    revalidatePath("/");
    return data;
  } catch (error) {
    console.error("Error archiving canvas:", error);
    throw error;
  }
}

export async function restoreCanvas(canvasId: string) {
  const { supabase, user } = await requireUser();

  try {
    const { data, error } = await supabase
      .from("canvases")
      .update({
        archived_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", canvasId)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) {
      console.error("Supabase error restoring canvas:", error);
      throw new Error("Failed to restore canvas");
    }

    revalidatePath("/");
    return data;
  } catch (error) {
    console.error("Error restoring canvas:", error);
    throw error;
  }
}

export async function getTrashedCanvases() {
  const { supabase, user } = await requireUser();

  try {
    const { data: trashedCanvases, error } = await supabase
      .from("canvases")
      .select("*")
      .eq("user_id", user.id)
      .not("archived_at", "is", null)
      .order("archived_at", { ascending: false });

    if (error) {
      console.error("Supabase error fetching trashed canvases:", error);
      throw new Error("Failed to fetch trashed canvases");
    }

    return trashedCanvases || [];
  } catch (error) {
    console.error("Error fetching trashed canvases:", error);
    throw new Error("Failed to fetch trashed canvases");
  }
}

export async function permanentlyDeleteOldTrashedCanvases() {
  const { supabase, user } = await requireUser();

  try {
    // Calculate date 15 days ago
    const fifteenDaysAgo = new Date();
    fifteenDaysAgo.setDate(fifteenDaysAgo.getDate() - 15);
    const cutoffDate = fifteenDaysAgo.toISOString();

    // Permanently delete canvases archived more than 15 days ago
    const { error } = await supabase
      .from("canvases")
      .delete()
      .eq("user_id", user.id)
      .not("archived_at", "is", null)
      .lt("archived_at", cutoffDate);

    if (error) {
      console.error("Supabase error permanently deleting old canvases:", error);
      throw new Error("Failed to permanently delete old canvases");
    }

    revalidatePath("/");
  } catch (error) {
    console.error("Error permanently deleting old canvases:", error);
    throw error;
  }
}

export async function ensureLatestCanvas() {
  const { supabase, user } = await requireUser();

  try {
    const { data: latestCanvas, error } = await supabase
      .from("canvases")
      .select("*")
      .eq("user_id", user.id)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Supabase error fetching latest canvas:", error);
      throw new Error("Failed to fetch latest canvas");
    }

    if (latestCanvas) {
      return latestCanvas;
    }

    // Create default canvas if none exists
    const defaultTitle = "Untitled Flow";
    const canvas = await createCanvasRecord(supabase, user.id, defaultTitle);
    return canvas;
  } catch (error) {
    console.error("Error ensuring latest canvas:", error);
    throw error;
  }
}
