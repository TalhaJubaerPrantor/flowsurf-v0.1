/**
 * Backfill Graph Embeddings Script
 * 
 * This script generates embeddings and positional encodings for existing canvas nodes
 * that don't have them yet. It can be run on-demand or scheduled.
 * 
 * Usage:
 *   npm run backfill-embeddings -- --canvas-id=<canvasId>  # Single canvas
 *   npm run backfill-embeddings -- --all                   # All canvases
 *   npm run backfill-embeddings -- --user-id=<userId>      # User's canvases
 */

import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { triggerNodeEmbeddingGeneration, triggerCommunityUpdate } from '../lib/inngest/client';

// Load environment variables
config({ path: '.env.local' });

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

interface BackfillOptions {
    canvasId?: string;
    userId?: string;
    all?: boolean;
    batchSize?: number;
    dryRun?: boolean;
}

interface BackfillStats {
    totalNodes: number;
    nodesWithoutEmbeddings: number;
    nodesProcessed: number;
    nodesFailed: number;
    canvasesProcessed: number;
}

async function backfillEmbeddings(options: BackfillOptions): Promise<BackfillStats> {
    const { canvasId, userId, all, batchSize = 50, dryRun = false } = options;

    console.log('🚀 Starting Graph Embeddings Backfill');
    console.log('Options:', { canvasId, userId, all, batchSize, dryRun });

    const stats: BackfillStats = {
        totalNodes: 0,
        nodesWithoutEmbeddings: 0,
        nodesProcessed: 0,
        nodesFailed: 0,
        canvasesProcessed: 0,
    };

    try {
        // Step 1: Fetch canvases to process
        let canvasQuery = supabase.from('canvases').select('id, user_id, name');

        if (canvasId) {
            canvasQuery = canvasQuery.eq('id', canvasId);
        } else if (userId) {
            canvasQuery = canvasQuery.eq('user_id', userId);
        } else if (!all) {
            throw new Error('Must specify --canvas-id, --user-id, or --all');
        }

        const { data: canvases, error: canvasError } = await canvasQuery;

        if (canvasError) {
            throw new Error(`Failed to fetch canvases: ${canvasError.message}`);
        }

        if (!canvases || canvases.length === 0) {
            console.log('✅ No canvases found to process');
            return stats;
        }

        console.log(`📊 Found ${canvases.length} canvas(es) to process\n`);

        // Step 2: Process each canvas
        for (const canvas of canvases) {
            console.log(`\n📁 Processing canvas: ${canvas.name} (${canvas.id})`);

            // Fetch nodes without embeddings
            const { data: nodes, error: nodesError } = await supabase
                .from('canvas_nodes')
                .select('id, node_type, label')
                .eq('canvas_id', canvas.id)
                .is('embedding', null);

            if (nodesError) {
                console.error(`❌ Error fetching nodes for canvas ${canvas.id}:`, nodesError);
                continue;
            }

            if (!nodes || nodes.length === 0) {
                console.log(`✅ No nodes need processing in this canvas`);
                stats.canvasesProcessed++;
                continue;
            }

            stats.totalNodes += nodes.length;
            stats.nodesWithoutEmbeddings += nodes.length;

            console.log(`🔍 Found ${nodes.length} nodes without embeddings`);

            if (dryRun) {
                console.log(`🏃 DRY RUN: Would process ${nodes.length} nodes`);
                continue;
            }

            // Step 3: Trigger background jobs in batches
            for (let i = 0; i < nodes.length; i += batchSize) {
                const batch = nodes.slice(i, i + batchSize);
                console.log(`\n📦 Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(nodes.length / batchSize)} (${batch.length} nodes)`);

                const promises = batch.map(async (node) => {
                    try {
                        await triggerNodeEmbeddingGeneration(
                            node.id,
                            canvas.user_id,
                            canvas.id,
                            false // Don't force if already exists
                        );
                        stats.nodesProcessed++;
                        console.log(`  ✅ Triggered: ${node.label || node.node_type} (${node.id.slice(0, 8)}...)`);
                    } catch (error) {
                        stats.nodesFailed++;
                        console.error(`  ❌ Failed: ${node.id}`, error);
                    }
                });

                await Promise.allSettled(promises);

                // Small delay between batches to avoid overwhelming the system
                if (i + batchSize < nodes.length) {
                    console.log('⏳ Waiting 2s before next batch...');
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
            }

            // Step 4: Trigger community detection for this canvas
            try {
                console.log('\n🔗 Triggering community detection...');
                await triggerCommunityUpdate(canvas.id, undefined, 'manual');
                console.log('✅ Community detection triggered');
            } catch (error) {
                console.error('❌ Failed to trigger community detection:', error);
            }

            stats.canvasesProcessed++;
        }

        // Final summary
        console.log('\n' + '='.repeat(60));
        console.log('📊 Backfill Complete!');
        console.log('='.repeat(60));
        console.log(`Canvases processed: ${stats.canvasesProcessed}/${canvases.length}`);
        console.log(`Total nodes found: ${stats.totalNodes}`);
        console.log(`Nodes without embeddings: ${stats.nodesWithoutEmbeddings}`);
        console.log(`Nodes processed: ${stats.nodesProcessed}`);
        console.log(`Nodes failed: ${stats.nodesFailed}`);
        console.log('='.repeat(60));

        return stats;
    } catch (error) {
        console.error('❌ Backfill failed:', error);
        throw error;
    }
}

// Parse command line arguments
function parseArgs(): BackfillOptions {
    const args = process.argv.slice(2);
    const options: BackfillOptions = {};

    for (const arg of args) {
        if (arg.startsWith('--canvas-id=')) {
            options.canvasId = arg.split('=')[1];
        } else if (arg.startsWith('--user-id=')) {
            options.userId = arg.split('=')[1];
        } else if (arg === '--all') {
            options.all = true;
        } else if (arg.startsWith('--batch-size=')) {
            options.batchSize = parseInt(arg.split('=')[1], 10);
        } else if (arg === '--dry-run') {
            options.dryRun = true;
        }
    }

    return options;
}

// Run the script
if (require.main === module) {
    const options = parseArgs();
    backfillEmbeddings(options)
        .then(() => {
            console.log('\n✅ Script finished successfully');
            process.exit(0);
        })
        .catch((error) => {
            console.error('\n❌ Script failed:', error);
            process.exit(1);
        });
}

export { backfillEmbeddings, type BackfillOptions, type BackfillStats };
