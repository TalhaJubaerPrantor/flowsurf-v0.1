import { getAIClient, getAIModel } from '@/lib/services/ai-client-factory';
import { createServiceRoleClient } from '@/lib/supabase/server';

export interface ExtractedMemory {
  content: string;
  type: 'fact' | 'preference' | 'question' | 'connection' | 'general';
  confidence: number; // 0-100
  metadata: Record<string, any>;
}

// Map LLM-returned types to database-valid types
function mapMemoryType(llmType: string): 'fact' | 'preference' | 'question' | 'connection' | 'general' {
  const lowerType = (llmType || '').toLowerCase().trim();
  if (lowerType === 'note' || lowerType === 'summary' || lowerType === 'annotation') return 'fact';
  if (lowerType === 'preference' || lowerType === 'prefer') return 'preference';
  if (lowerType === 'question' || lowerType === 'query') return 'question';
  if (lowerType === 'connection' || lowerType === 'relation') return 'connection';
  return 'general';
}

export class GlobalMemoryService {
  // Removed private openai property

  constructor() {
    // Empty constructor
  }

  /**
   * Main Pipeline: Extract and store high-value memories from a conversation turn
   */
  async processTurnForGlobalMemory(params: {
    userId: string;
    canvasId: string;
    content: string;
    role: 'user' | 'assistant';
    isLowCostMode?: boolean;
  }): Promise<void> {
    const { userId, canvasId, content, role, isLowCostMode = false } = params;

    // 1. Incognito Check
    const supabase = createServiceRoleClient();
    const { data: canvas, error: canvasError } = await supabase
      .from('canvases')
      .select('is_incognito')
      .eq('id', canvasId)
      .single();

    if (canvasError) {
      console.warn(
        `   ⚠️ Error checking incognito status for canvas ${canvasId}:`,
        canvasError.message
      );
      // Proceed with caution, or return? Let's proceed assuming public for now, or return?
      // Default is false in DB, so maybe proceed.
    }

    if (canvas?.is_incognito) {
      console.log(`🕶️ Skipping memory extraction for Incognito Canvas: ${canvasId}`);
      return;
    } else {
      console.log(`   ✅ Canvas ${canvasId} is NOT incognito. Proceeding.`);
    }

    // 2. Action Classifier: Is this worth remembering?
    // Quick heuristic check to save LLM calls
    if (content.length < 15 || role === 'assistant') {
      console.log(
        `   ⏩ Skipping: Content too short (${content.length} chars) or role is assistant.`
      );
      return;
    }

    // 3. Extraction Pipeline (LLM)
    const memories = await this.extractMemories(content, userId, isLowCostMode);

    if (memories.length > 0) {
      console.log(`🧠 Extracted ${memories.length} potential global memories`);

      // 4. Store Valid Memories
      for (const mem of memories) {
        if (mem.confidence >= 80) {
          await this.storeGlobalMemory({
            userId,
            canvasId,
            memory: mem,
          });
        } else {
          console.log(
            `   Values confidence too low (${mem.confidence}%), discarding: "${mem.content}"`
          );
        }
      }
    }
  }

  /**
   * Pipeline for Document Extraction
   */
  async processDocumentForGlobalMemory(params: {
    userId: string;
    canvasId?: string;
    documentId: string;
    fileName: string;
    content?: string;
    imageUrl?: string;
  }): Promise<void> {
    const { userId, canvasId, content, fileName, imageUrl } = params;

    // 1. Incognito Check (if canvas provided)
    if (canvasId) {
      const supabase = createServiceRoleClient();
      const { data: canvas } = await supabase
        .from('canvases')
        .select('is_incognito')
        .eq('id', canvasId)
        .single();

      if (canvas?.is_incognito) {
        console.log(`🕶️ Skipping Document Memory extraction for Incognito Canvas: ${canvasId}`);
        return;
      }
    }

    // 2. Truncate content to safe limit (~50k chars for now to be fast/safe)
    // GPT-4o-mini has 128k context, but let's be efficient.
    const safeContent = content ? content.substring(0, 100000) : '';

    console.log(
      `📄 Processing document "${fileName}" for global memory (Content: ${safeContent.length} chars, Image: ${!!imageUrl})`
    );

    // 3. Extraction
    const memories = await this.extractDocumentMemories(safeContent, fileName, imageUrl);

    // 4. Store
    if (memories.length > 0) {
      console.log(`🧠 Extracted ${memories.length} facts from document "${fileName}"`);
      for (const mem of memories) {
        await this.storeGlobalMemory({
          userId,
          canvasId: canvasId || 'global-upload',
          memory: mem,
        });
      }
    }
  }

  /**
   * Extract facts from documents
   */
  private async extractDocumentMemories(
    content: string | undefined,
    fileName: string,
    imageUrl?: string,
    isLowCostMode: boolean = false
  ): Promise<ExtractedMemory[]> {
    try {
      const systemPrompt = `You are a knowledge extractor. Analyze the document/image provided.
Extract key "Long-Term Memories" that would be useful for the user in the future.

Input: '${fileName}'

Target Categories:
- **FACT**: Key findings, data points, or specific claims.
- **NOTE**: Important annotations, instructions, or handwritten notes.
- **SUMMARY**: A one-sentence high-level summary of what this file is about.

Output JSON:
{
  "memories": [
    { "content": "string", "type": "fact|note|summary", "confidence": number }
  ]
}
If nothing important found, return {"memories": []}.`;

      const messages: any[] = [{ role: 'system', content: systemPrompt }];

      const userContent: any[] = [];
      if (imageUrl) {
        userContent.push({
          type: 'image_url',
          image_url: { url: imageUrl },
        });
        userContent.push({
          type: 'text',
          text: 'Extract key facts, data, or notes from this image.',
        });
      } else if (content) {
        userContent.push({ type: 'text', text: `Document Content:\n${content}` });
      }

      if (userContent.length === 0) return [];

      messages.push({ role: 'user', content: userContent });

      console.log(
        `   🧠 Sending extraction request (Image: ${!!imageUrl}, TextLen: ${content?.length || 0})`
      );

      const client = getAIClient(isLowCostMode);
      const model = getAIModel('gpt-5-mini', isLowCostMode);

      const response = await client.chat.completions.create({
        model: model,
        messages: messages as any,
        temperature: 0.2, // Low temp for factual extraction
        // response_format: { type: 'json_object' }, // DeepSeek supports this
        ...(isLowCostMode
          ? { max_tokens: 4000, response_format: { type: 'json_object' } }
          : { response_format: { type: 'json_object' } }),
      });

      const contentStr = response.choices[0].message.content || '{"memories": []}';
      const result = JSON.parse(contentStr);
      const memories = Array.isArray(result) ? result : result.memories || [];
      // Map and validate memory types before returning
      return memories.map((mem: any) => ({
        ...mem,
        type: mapMemoryType(mem.type)
      }));
    } catch (error) {
      console.error('Error extracting document memories:', error);
      return [];
    }
  }

  /**
   * Use GPT-5-mini to extract semantic facts
   */
  private async extractMemories(
    content: string,
    userId: string,
    isLowCostMode: boolean = false
  ): Promise<ExtractedMemory[]> {
    try {
      const systemPrompt = `You are a memory manager. extract "long-term memories" from the user's message.
Only extract information that is useful for FUTURE conversations.

Target Categories:
- **FACT**: Specific facts ("I live in London", "My goal is weight loss", "The server IP is 10.0.0.5")
- **PREFERENCE**: User likes/dislikes ("I hate concise answers", "Use Python", "I prefer dark mode")
- **CONNECTION**: Relationships or dependencies between two distinct concepts, projects, or entities.
  - Examples: "Project Alpha depends on Q3 Budget", "My Health Goal relies on the Waitlist", "Sarah leads the Marketing Team".
- **QUESTION**: Major unresolved questions ("Still need to figure out the auth migration")

Confidence Score (0-100):
- 90-100: Explicit, direct statements.
- 70-89: Strongly implied.
- <50: Vague/Hypothetical -> IGNORE.

Output valid JSON:
{
  "memories": [
    { "content": "storing the exact claim or relationship", "type": "fact|preference|connection|question", "confidence": number }
  ]
}
If nothing worth remembering, return { "memories": [] }.`;

      console.log(`   🧠 Extraction Prompt sent to LLM.`);

      const client = getAIClient(isLowCostMode);
      const model = getAIModel('gpt-4o-mini', isLowCostMode);

      const response = await client.chat.completions.create({
        model: model, // Fast & cheap for extraction
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content },
        ],
        response_format: { type: 'json_object' },
        ...(isLowCostMode ? { max_tokens: 2000 } : {}),
      });

      console.log(`   📩 LLM Response received. Content:`, response.choices[0].message.content);
      const contentStr = response.choices[0].message.content || '{"memories": []}';
      const result = JSON.parse(contentStr);

      // Handle case where LLM returns raw array or wrapped object
      const memories = Array.isArray(result) ? result : result.memories || [];
      
      // Map and validate memory types before returning
      const validatedMemories = memories.map((mem: any) => ({
        ...mem,
        type: mapMemoryType(mem.type)
      }));

      console.log(`   🔍 Parsed Memories (${validatedMemories.length}):`, JSON.stringify(validatedMemories));
      return validatedMemories;
    } catch (error) {
      console.error('Error extracting global memories:', error);
      return [];
    }
  }

  /**
   * Embed and store the memory in Postgres
   */
  private async storeGlobalMemory(params: {
    userId: string;
    canvasId: string;
    memory: ExtractedMemory;
  }): Promise<void> {
    const { userId, canvasId, memory } = params;
    const supabase = createServiceRoleClient();

    // Generate Embedding (Always OpenAI for compatibility)
    const client = getAIClient(false);
    const embeddingResponse = await client.embeddings.create({
      model: 'text-embedding-3-large',
      input: memory.content,
      dimensions: 1536,
    });
    const embedding = embeddingResponse.data[0].embedding;

    // Insert
    const { error } = await supabase.from('global_memories').insert({
      user_id: userId,
      content: memory.content,
      embedding,
      memory_type: memory.type.toLowerCase(), // Ensure lowercase for DB enum/check
      confidence_score: Math.round(memory.confidence > 1 ? memory.confidence : memory.confidence * 100), // Convert 0-1 to 0-100
      source_canvas_id: canvasId,
      metadata: memory.metadata || {},
      status: 'active',
    });

    if (error) {
      console.error('Failed to store global memory:', error);
    } else {
      console.log(`   ✅ Stored global memory: [${memory.type}] ${memory.content}`);
    }
  }

  /**
   * Search for global memories (for RAG context)
   */
  async searchGlobalContext(userId: string, query: string): Promise<string> {
    try {
      // Embedding (Always OpenAI)
      const client = getAIClient(false);
      const embeddingResponse = await client.embeddings.create({
        model: 'text-embedding-3-large',
        input: query,
        dimensions: 1536,
      });
      const queryEmbedding = embeddingResponse.data[0].embedding;

      const supabase = createServiceRoleClient();

      // Use the RPC function we defined in migration
      const { data: memories, error } = await supabase.rpc('search_global_memories', {
        p_user_id: userId,
        p_query_embedding: queryEmbedding,
        p_match_threshold: 0.4, // Lowered from 0.5 to catch "other name" (score ~0.46)
        p_match_count: 5,
        p_min_confidence: 60,
      });

      if (error || !memories || memories.length === 0) return '';

      // Reinforce accessed memories (Background/Async)
      memories.forEach((m: any) => {
        supabase
          .rpc('reinforce_global_memory', { p_memory_id: m.id, p_user_id: userId })
          .then(() => {}); // Fire & forget
      });

      // Format for LLM context
      return memories
        .map((m: any) => `- [Global Memory] ${m.content} (${m.memory_type})`)
        .join('\n');
    } catch (error) {
      console.error('Error searching global context:', error);
      return '';
    }
  }
}

// Singleton
let instance: GlobalMemoryService | null = null;
export function getGlobalMemoryService(): GlobalMemoryService {
  if (!instance) instance = new GlobalMemoryService();
  return instance;
}
