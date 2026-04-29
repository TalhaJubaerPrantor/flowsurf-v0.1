/**
 * Unified Memory & Context Integration
 *
 * Complete pipeline that orchestrates:
 * 1. Intent classification
 * 2. Message enrichment (embedding, summary, importance)
 * 3. Context retrieval (Mem0 + documents with intent-weighted fusion)
 * 4. System prompt injection with context weights
 * 5. Response generation with proper context framing
 *
 * NOTE: RAG is now handled by LightRAG service (python-services/lightrag-service)
 */

// import { createServiceRoleClient } from '@/lib/supabase/server';
import { getIntentClassifierService, type IntentCategory } from './intent-classifier';
// import { getMessageEnrichmentService } from './message-enrichment';
import { getContextOrchestratorService, ContextOrchestratorService } from './context-orchestrator';
import { mem0ChatIntegration } from './mem0-chat-integration';
import { getHybridContextRetrieval } from './hybrid-context-retrieval';
// import { computeContextWeights, fuseContextSources } from './weighted-context-fusion';

// // NEW: 3-Layer Architecture Integration
// import { getMemoryOrchestrator } from './memory-orchestrator';
import { getGlobalMemoryService } from './global-memory-service';

export interface ChatWithMemoryParams {
  userId: string;
  canvasId: string;
  chatNodeId: string;
  userQuery: string;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  isLowCostMode?: boolean;
}

export interface ChatWithMemoryResponse {
  intent: IntentCategory;
  contextWeights: { memory: number; documents: number };
  systemPrompt: string;
  contextSummary: {
    memoryContextProvided: boolean;
    documentContextProvided: boolean;
    memoryCount: number;
    documentCount: number;
  };
  messages: Array<{ role: string; content: string }>;
}

export class UnifiedMemoryService {
  private intentClassifier = getIntentClassifierService();
  // private enrichment = getMessageEnrichmentService(); // Missing module
  private contextOrchestrator = getContextOrchestratorService();
  private hybridRetrieval = getHybridContextRetrieval();

  // // NEW: 3-Layer Architecture
  // private orchestrator = getMemoryOrchestrator(); // Missing module
  private globalMemory = getGlobalMemoryService();

  // Initialize session for context management
  constructor() {
    // LightRAG handles RAG; this service handles memory orchestration
  }

  /**
   * Complete chat pipeline (SIMPLIFIED)
   *
   * RAG is now handled by LightRAG service.
   * This method focuses on:
   * 1. Intent classification
   * 2. Memory retrieval from Mem0
   * 3. Building system prompt with context
   */
  async prepareContextForChat(params: ChatWithMemoryParams): Promise<ChatWithMemoryResponse> {
    const { userId, canvasId, chatNodeId, userQuery } = params;

    try {
      console.log(`\n🧠 === UNIFIED MEMORY CONTEXT ===`);
      console.log(`   User: ${userId.substring(0, 8)}...`);
      console.log(`   Canvas: ${canvasId.substring(0, 8)}...`);
      console.log(`   Node: ${chatNodeId}`);
      console.log(`   Query: ${userQuery.substring(0, 80)}...`);

      // Step 1: Classify intent
      console.log(`\n📍 === INTENT CLASSIFICATION ===`);
      const intent = await this.intentClassifier.classifyIntent(userQuery);
      console.log(`   Intent: ${intent}`);

      // Step 2: Get context from context orchestrator (which uses Mem0 internally)
      console.log(`\n📍 === CONTEXT RETRIEVAL ===`);
      const contextResult = await this.contextOrchestrator.getContextForQuery({
        userId,
        canvasId,
        chatNodeId,
        query: userQuery,
        intent,
        maxMemoryTokens: 1500,
        maxDocumentTokens: 2000,
      });

      console.log(`   Memory context: ${contextResult.metadata.memoryCount} items`);
      console.log(`   Document context: ${contextResult.metadata.documentCount} items`);

      // Step 3: Build system prompt
      console.log(`\n📍 === SYSTEM PROMPT ===`);
      const systemPrompt = await this.contextOrchestrator.getSystemPromptWithIntent(intent);
      console.log(`   ✅ System prompt configured for intent: ${intent}`);

      // Step 4: Build messages
      const messages = this.buildMessages({
        systemPrompt,
        intent,
        contextResult,
        contextFromOrchestrator: contextResult.memoryContext || "",
        userQuery,
        conversationHistory: params.conversationHistory,
      });

      console.log(`\n✅ === PIPELINE COMPLETE ===`);
      console.log(`   Total messages: ${messages.length}`);

      return {
        intent,
        contextWeights: contextResult.weights,
        systemPrompt,
        contextSummary: {
          memoryContextProvided: contextResult.metadata.memoryCount > 0,
          documentContextProvided: contextResult.metadata.documentCount > 0,
          memoryCount: contextResult.metadata.memoryCount,
          documentCount: contextResult.metadata.documentCount,
        },
        messages,
      };
    } catch (error) {
      console.error('Unified memory pipeline failed:', error);
      throw error;
    }
  }

  /**
   * Record a completed chat turn (user + assistant)
   *
   * SIMPLIFIED: Only records to Mem0 without heavy processing to avoid delay.
   * Entity extraction is disabled to improve response time.
   */
  async recordChatTurn(params: {
    userId: string;
    canvasId: string;
    chatNodeId: string;
    userMessage: string;
    assistantMessage: string;
    isLowCostMode?: boolean;
  }): Promise<void> {
    try {
      // Record to Mem0 via chat integration (fast, no heavy processing)
      await mem0ChatIntegration.recordChatTurn({
        userId: params.userId,
        canvasId: params.canvasId,
        chatNodeId: params.chatNodeId,
        userMessage: params.userMessage,
        assistantMessage: params.assistantMessage,
      });

      console.log(`   ✅ Chat turn recorded to Mem0`);
    } catch (error) {
      console.error('Failed to record chat turn:', error);
      // Don't throw — recording failure shouldn't block chat
    }
  }

  /**
   * Build message array for LLM with proper framing
   * Now uses weighted context fusion for dynamic prioritization
   */
  private buildMessages(params: {
    systemPrompt: string;
    intent: IntentCategory;
    contextResult: Awaited<
      ReturnType<InstanceType<typeof ContextOrchestratorService>['getContextForQuery']>
    >;
    contextFromOrchestrator: string;
    globalContext?: string; // New param
    userQuery: string;
    conversationHistory?: Array<{
      role: 'user' | 'assistant';
      content: string;
    }>;
  }): Array<{ role: string; content: string }> {
    const {
      systemPrompt,
      intent,
      contextResult,
      contextFromOrchestrator,
      globalContext,
      userQuery,
      conversationHistory,
    } = params;

    const messages: Array<{ role: string; content: string }> = [];

    // 1. System prompt (defines behavior + context weights)
    messages.push({
      role: 'system',
      content: systemPrompt,
    });

    // 2. Context weights metadata (helps model understand weighting)
    messages.push({
      role: 'system',
      content: `Context Priority for "${intent}" Intent:\n- Memory: ${(
        contextResult.weights.memory * 100
      ).toFixed(0)}%\n- Documents: ${(contextResult.weights.documents * 100).toFixed(0)}%`,
    });

    // 3. Inject orchestrator's curated context window
    if (contextFromOrchestrator) {
      messages.push({
        role: "assistant",
        content: `## 🧠 Retrieved Context\n\n${contextFromOrchestrator}`,
      });
    }

    if (globalContext) {
      messages.push({
        role: 'system',
        content: `## 🌍 Global Memory (Context from other canvases)\nUse this context if relevant, but prioritize current conversion:\n${globalContext}`,
      });
    }

    // 4. Conversation history (if provided)
    if (conversationHistory && conversationHistory.length > 0) {
      for (const turn of conversationHistory) {
        messages.push({
          role: turn.role,
          content: turn.content,
        });
      }
    }

    // 5. Current user query
    messages.push({
      role: 'user',
      content: userQuery,
    });

    return messages;
  }
}

// Singleton instance
let instance: UnifiedMemoryService | null = null;

export function getUnifiedMemoryService(): UnifiedMemoryService {
  if (!instance) {
    instance = new UnifiedMemoryService();
  }
  return instance;
}

export default UnifiedMemoryService;
