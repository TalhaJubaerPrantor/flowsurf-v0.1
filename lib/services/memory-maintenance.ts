import { createServiceRoleClient } from '@/lib/supabase/server';
import OpenAI from 'openai';

export class MemoryMaintenanceService {
  private openai: OpenAI;

  constructor() {
    this.openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }

  /**
   * Run all maintenance tasks
   */
  async runMaintenance(userId: string) {
    console.log(`🧹 Starting Memory Maintenance for User: ${userId}`);
    await this.pruneOldMemories(userId);
    await this.consolidateMemories(userId);
    console.log(`✅ Memory Maintenance Complete`);
  }

  /**
   * Layer 3: Automated Pruning (Deep Archive)
   * Move memories not accessed in 2 years to archive
   */
  private async pruneOldMemories(userId: string) {
    const supabase = createServiceRoleClient();
    const twoYearsAgo = new Date();
    twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);

    const { data, error } = await supabase
      .from('global_memories')
      .update({ status: 'archived' })
      .eq('user_id', userId)
      .eq('status', 'active')
      .lt('last_accessed_at', twoYearsAgo.toISOString())
      .select('id');

    const count = data?.length || 0;

    if (error) {
      console.error('Failed to prune memories:', error);
    } else {
      console.log(`   🗃️ Archived ${count} old memories (Deep Archive)`);
    }
  }

  /**
   * Semantic Merging: Consolidate repetitive Facts/Preferences
   */
  private async consolidateMemories(userId: string) {
    // 1. Fetch active facts/preferences
    const supabase = createServiceRoleClient();
    const { data: memories } = await supabase
      .from('global_memories')
      .select('id, content, embedding, type:memory_type')
      .eq('user_id', userId)
      .eq('status', 'active')
      .in('memory_type', ['fact', 'preference'])
      .limit(500); // Process in batches

    if (!memories || memories.length < 5) return;

    // 2. Naive Clustering: Find groups with high cosine similarity
    // In a real localized embedding space, we'd use k-means, but here we can do a simplified pass
    // Pick a random memory, find all similar ones, merge, repeat.

    const processedIds = new Set<string>();

    for (const seedMemory of memories) {
      if (processedIds.has(seedMemory.id)) continue;

      // Find similar memories in this batch
      const cluster = memories.filter((m) => {
        if (m.id === seedMemory.id) return true;
        if (processedIds.has(m.id)) return false;

        // Simple cosine similarity check
        const similarity = this.cosineSimilarity(seedMemory.embedding, m.embedding);
        return similarity > 0.85; // High threshold for merging
      });

      // If we found a cluster of 3+, merge them
      if (cluster.length >= 3) {
        console.log(
          `   🔄 Merging cluster of ${cluster.length} memories: "${seedMemory.content.substring(0, 30)}..."`
        );

        const mergedContent = await this.generateMergedMemory(cluster.map((c) => c.content));

        if (mergedContent) {
          // Create new merged memory
          await this.createMergedMemory(userId, mergedContent, seedMemory.type);

          // Archive original memories
          const clusterIds = cluster.map((c) => c.id);
          await supabase
            .from('global_memories')
            .update({ status: 'archived', metadata: { merged_into: 'new_merged_memory' } })
            .in('id', clusterIds);

          console.log(`      ✨ Created: "${mergedContent}"`);
        }

        // Mark as processed
        cluster.forEach((c) => processedIds.add(c.id));
      }
    }
  }

  private cosineSimilarity(vecA: number[], vecB: number[]): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  private async generateMergedMemory(contents: string[]): Promise<string | null> {
    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content:
              'You are a memory consolidation engine. Merge the following related facts/preferences into a SINGLE concise, high-level statement. Retain key details but remove redundancy. If they are contradictory, note the conflict.',
          },
          { role: 'user', content: contents.join('\n- ') },
        ],
      });
      return response.choices[0].message.content;
    } catch (e) {
      console.error('Merge failed', e);
      return null;
    }
  }

  private async createMergedMemory(userId: string, content: string, type: string) {
    // Create embedding
    const empResponse = await this.openai.embeddings.create({
      model: 'text-embedding-3-large',
      input: content,
    });

    const supabase = createServiceRoleClient();
    await supabase.from('global_memories').insert({
      user_id: userId,
      content,
      memory_type: type,
      embedding: empResponse.data[0].embedding,
      confidence_score: 100,
      status: 'active', // "Active RAM"
      is_user_verified: false,
      metadata: { source: 'semantic_merge', original_count: 1 },
    });
  }
}

// Singleton
let instance: MemoryMaintenanceService | null = null;
export function getMemoryMaintenanceService(): MemoryMaintenanceService {
  if (!instance) instance = new MemoryMaintenanceService();
  return instance;
}
