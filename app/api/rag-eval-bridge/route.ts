import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getLightRAGService } from "@/lib/services/intelligent-rag-lightrag";
import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function POST(request: NextRequest) {
    // Prevent production access
    if (process.env.NODE_ENV === "production") {
        return new Response(JSON.stringify({ error: "Dev only" }), { status: 403 });
    }

    try {
        const body = await request.json();
        const { query, chatNodeId: requestedChatNodeId } = body;

        if (!query) return new Response(JSON.stringify({ error: "Missing query" }), { status: 400 });

        const supabase = await createClient();

        // For Evaluation: Bypass auth.getUser() which requires a cookie.
        // Instead, FORCE select the first valid user in the DB.
        // This ensures the script runs as a "real" user who has data.
        let targetUser = null;

        const { data: users } = await supabase.from("profiles").select("id").limit(1);

        if (users && users.length > 0) {
            targetUser = { id: users[0].id } as any;
            console.log(`[RAG-EVAL] Running as forced user: ${targetUser.id}`);
        } else {
            // Fallback for empty DB scenario
            console.warn("[RAG-EVAL] No users found in DB. Using dummy UUID.");
            targetUser = { id: "00000000-0000-0000-0000-000000000000" } as any;
        }

        // Resolve Chat Node ID (Container for RAG context)
        let chatNodeId = requestedChatNodeId;
        let canvasId = "";

        if (!chatNodeId) {
            // Auto-select latest chat node
            const { data: nodes } = await supabase
                .from("canvas_nodes")
                .select("id, canvas_id")
                .eq("node_type", "chat")
                .eq("user_id", targetUser!.id)
                .limit(1);

            if (nodes?.[0]) {
                chatNodeId = nodes[0].id;
                canvasId = nodes[0].canvas_id;
            } else {
                // Just make up a canvas ID if we are in dummy mode, or return 404 if strict
                // If we are forcing a run, let's use a dummy ID
                if (targetUser?.id === "00000000-0000-0000-0000-000000000000") {
                    chatNodeId = "00000000-0000-0000-0000-000000000001";
                    canvasId = "00000000-0000-0000-0000-000000000002";
                } else {
                    return new Response(JSON.stringify({ error: "No chat nodes found" }), { status: 404 });
                }
            }
        } else {
            const { data: node } = await supabase
                .from("canvas_nodes")
                .select("canvas_id")
                .eq("id", chatNodeId)
                .single();
            if (node) canvasId = node.canvas_id;
        }

        // Run RAG Pipeline
        const generator = getLightRAGService().queryWithContext(
            query,
            chatNodeId,
            targetUser!.id,
            canvasId
        );

        let fullAnswer = "";
        for await (const chunk of generator) {
            if (typeof chunk === "string") fullAnswer += chunk;
            else if (chunk.type === "text") fullAnswer += chunk.content || "";
        }

        // Re-run search to get context chunks for evaluation
        const { data: searchResults } = await supabase.rpc("hybrid_search", {
            search_query: query,
            query_embedding: await generateEmbedding(query),
            match_count: 5,
            semantic_weight: 0.6,
            keyword_weight: 0.4,
            filter_node_ids: null,
            filter_canvas_id: canvasId,
        });

        return new Response(
            JSON.stringify({
                answer: fullAnswer,
                contexts: searchResults?.map((r: any) => r.content) || [],
                metadata: { chatNodeId, canvasId },
            }),
            { headers: { "Content-Type": "application/json" } }
        );
    } catch (error: any) {
        console.error("[RAG-EVAL] Error:", error);
        return new Response(JSON.stringify({ error: error.message }), { status: 500 });
    }
}

// Generate embedding for search
async function generateEmbedding(text: string) {
    try {
        const response = await openai.embeddings.create({
            model: "text-embedding-3-large",
            input: text,
            dimensions: 2000,
        });
        return response.data[0].embedding;
    } catch {
        return [];
    }
}
