/**
 * Intent Classifier Service
 *
 * Classifies user queries/messages into intent categories:
 * - Idea: brainstorming, creative thinking
 * - Research: analytical, fact-seeking, grounded in evidence
 * - Coding: implementation, debugging, code-specific
 * - Creative: artistic, imaginative, non-technical
 * - Instruction: guidance, how-to, procedural
 * - General: conversational, unspecified intent
 *
 * Used by context orchestrator to weight memory vs document context.
 */

import { captureAIGeneration } from '@/lib/integrations/posthog-client';
import { getAIClient, getAIModel } from '@/lib/services/ai-client-factory';

// Helper function to generate unique trace IDs
function generateTraceId(): string {
  return `trace-${Date.now()}-${Math.random().toString(36).substring(7)}`;
}

const INTENT_CATEGORIES = [
  'Idea',
  'Research',
  'Coding',
  'Creative',
  'Instruction',
  'General',
] as const;
export type IntentCategory = (typeof INTENT_CATEGORIES)[number];

export class IntentClassifierService {
  constructor() {
    // No longer initialize fixed client in constructor
  }

  /**
   * Classify a message or query into an intent category
   * Uses OpenAI GPT-5-mini for zero-shot classification
   */
  async classifyIntent(
    text: string,
    userId?: string,
    isLowCostMode: boolean = false
  ): Promise<IntentCategory> {
    const traceId = generateTraceId();
    const startTime = Date.now();

    try {
      const prompt = `Classify this message into ONE of these categories: ${INTENT_CATEGORIES.join(', ')}\n\nMessage: "${text}"\n\nAnswer with ONLY the category name, nothing else.`;

      const client = getAIClient(isLowCostMode);
      const model = getAIModel('gpt-5-mini', isLowCostMode);

      try {
        const resp = await client.chat.completions.create({
          model: model,
          messages: [
            {
              role: 'system',
              content: 'You are a strict classifier. Respond with exactly one category name.',
            },
            { role: 'user', content: prompt },
          ],
          // Use max_tokens for DeepSeek compatibility
          ...(isLowCostMode ? { max_tokens: 50 } : { max_completion_tokens: 50 }),
        });

        const latency = Date.now() - startTime;
        const inputTokens = resp.usage?.prompt_tokens || Math.ceil(prompt.length / 4);
        const outputTokens = resp.usage?.completion_tokens || 10;

        // Calculate cost for gpt-5-mini (input: $0.25, output: $2.00 per 1M tokens)
        const cost = (inputTokens * 0.25 + outputTokens * 2.0) / 1_000_000;

        // Capture to PostHog if userId provided
        if (userId) {
          try {
            await captureAIGeneration(
              {
                $ai_model: model,
                $ai_input_tokens: inputTokens,
                $ai_output_tokens: outputTokens,
                $ai_latency: latency,
                $ai_total_cost_usd: cost,
                user_id: userId,
                trace_id: traceId,
                mode: 'intent-classification',
              },
              userId
            );
          } catch (error) {
            console.error('[IntentClassifier] Failed to capture event:', error);
          }
        }

        const response = resp.choices?.[0]?.message?.content?.trim() || '';
        const match = INTENT_CATEGORIES.find((cat) => response.toLowerCase() === cat.toLowerCase());
        if (match) return match;
      } catch (openaiErr) {
        console.warn(
          '⚠️ OpenAI classification failed, falling back to keyword heuristic:',
          openaiErr
        );
      }

      // Fallback heuristic if LLM attempt fails
      return this.classifyByKeywords(text);
    } catch (error) {
      console.error('Intent classification unexpected failure:', error);
      return 'General';
    }
  }

  /**
   * Fallback heuristic-based classification
   */
  private classifyByKeywords(text: string): IntentCategory {
    const lower = text.toLowerCase();

    if (
      /code|function|implement|debug|error|api|database|sql|javascript|python|typescript/i.test(
        lower
      )
    ) {
      return 'Coding';
    }

    if (
      /research|study|analyze|compare|evidence|paper|theory|experiment|data|hypothesis/i.test(lower)
    ) {
      return 'Research';
    }

    if (/how to|guide|instructions|steps|tutorial|process|procedure|setup|configure/i.test(lower)) {
      return 'Instruction';
    }

    if (/idea|imagine|creative|think|brainstorm|concept|propose|design|vision/i.test(lower)) {
      return 'Idea';
    }

    if (/art|music|story|poem|write|create|draw|imagine|aesthetic|design|style/i.test(lower)) {
      return 'Creative';
    }

    return 'General';
  }

  /**
   * Batch classify multiple texts
   */
  async classifyBatch(
    texts: string[],
    userId?: string,
    isLowCostMode: boolean = false
  ): Promise<Map<string, IntentCategory>> {
    const results = new Map<string, IntentCategory>();

    for (const text of texts) {
      const intent = await this.classifyIntent(text, userId, isLowCostMode);
      results.set(text, intent);
    }

    return results;
  }
}

// Singleton instance
let instance: IntentClassifierService | null = null;

export function getIntentClassifierService(): IntentClassifierService {
  if (!instance) {
    instance = new IntentClassifierService();
  }
  return instance;
}

export default IntentClassifierService;
