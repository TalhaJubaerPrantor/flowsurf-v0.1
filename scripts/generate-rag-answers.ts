import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

// 1. Load Environment Variables FIRST
dotenv.config();

// Minimal OpenAI client for embedding generation simulation
// Ensure key is present
if (!process.env.OPENAI_API_KEY) {
    console.error("❌ Error: OPENAI_API_KEY is missing from environment.");
    process.exit(1);
}
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function main() {
    console.log("🚀 Starting RAG Generation...");

    // 2. Dynamic Import of Service (DEPRECATED)
    // simplifiedRAGService has been removed from codebase
    // const { simplifiedRAGService } = await import("@/lib/services/intelligent-rag-service-SIMPLIFIED");
    
    console.log('⚠️ simplifiedRAGService has been removed from codebase')
    console.log('This script is deprecated and will not work')

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 3. Get User
    let userId = "cd2afc22-db95-4c35-98fe-1a55bc4a9f17";

    // Verify User Exists (Optional fallback)
    if (!userId) {
        const { data: users } = await supabase.from("profiles").select("id").limit(1);
        if (users?.[0]) userId = users[0].id;
        else throw new Error("No users found in database");
    }
    console.log(`👤 Using User ID: ${userId}`);

    // 4. Get Chat Node (Must be connected to files)
    const { data: nodes } = await supabase
        .from("canvas_nodes")
        .select("id, canvas_id")
        .eq("node_type", "chat")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(1);

    if (!nodes?.[0]) throw new Error("No chat nodes found for user");

    const chatNodeId = nodes[0].id;
    const canvasId = nodes[0].canvas_id;
    console.log(`💬 Using Chat Node: ${chatNodeId} (Canvas: ${canvasId})`);

    // 5. Load Dataset
    const datasetPath = path.resolve(process.cwd(), "test_dataset.json");
    const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf-8"));

    const results = [];

    // 6. Run RAG for each question
    for (let i = 0; i < dataset.length; i++) {
        const item = dataset[i];
        console.log(`\n[${i + 1}/${dataset.length}] Q: ${item.question}`);

        try {
            // A. Generate Answer - DEPRECATED
            // simplifiedRAGService.queryWithContext has been removed
            console.log('❌ Generator failed: simplifiedRAGService no longer exists')
            let fullAnswer = "";
            const contexts: string[] = [];

            // Placeholder for deprecated service
            // This script is no longer functional
            console.log('This script cannot run - simplifiedRAGService has been removed')
            console.log(`   ✅ Answer generated (${fullAnswer.length} chars)`);
            console.log(`   🔍 Contexts used: ${contexts.length}`);

            const embedding = await generateEmbedding(item.question);
            const { data: searchResults } = await supabase.rpc("hybrid_search", {
                search_query: item.question,
                query_embedding: embedding,
                match_count: 5,
                semantic_weight: 0.6,
                keyword_weight: 0.4,
                filter_node_ids: null,
                filter_canvas_id: canvasId,
            });

            const manualContexts = searchResults?.map((r: any) => r.content) || [];
            console.log(`   🔍 Contexts found (manual): ${manualContexts.length}`);

            results.push({
                question: item.question,
                answer: fullAnswer,
                contexts: contexts.length > 0 ? contexts : manualContexts,
                ground_truth: item.ground_truth
            });

        } catch (err: any) {
            console.error(`   ❌ Error: ${err.message}`);
            results.push({
                question: item.question,
                answer: "Error: Generation failed",
                contexts: [],
                ground_truth: item.ground_truth
            });
        }
    }

    // 7. Save Results
    const outputPath = path.resolve(process.cwd(), "rag_output.json");
    fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
    console.log(`\n📄 Saved results to: ${outputPath}`);
}

async function generateEmbedding(text: string) {
    try {
        const response = await openai.embeddings.create({
            model: "text-embedding-3-large",
            input: text,
            dimensions: 2000,
        });
        return response.data[0].embedding;
    } catch (e) {
        return [];
    }
}

main().catch(console.error);
