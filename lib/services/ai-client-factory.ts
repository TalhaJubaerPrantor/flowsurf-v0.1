import OpenAI from 'openai';

// Lazy singleton instances
let openAIInstance: OpenAI | null = null;
let deepSeekInstance: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
  if (!openAIInstance) {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY is not configured');
    }
    openAIInstance = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }
  return openAIInstance;
}

export function getDeepSeekClient(): OpenAI {
  if (!deepSeekInstance) {
    if (!process.env.DEEPSEEK_API_KEY) {
      console.warn('DEEPSEEK_API_KEY is not configured, falling back to OpenAI');
      return getOpenAIClient();
    }
    deepSeekInstance = new OpenAI({
      baseURL: 'https://api.deepseek.com',
      apiKey: process.env.DEEPSEEK_API_KEY,
    });
  }
  return deepSeekInstance;
}

/**
 * Get the appropriate AI client based on the low cost mode flag.
 */
export function getAIClient(isLowCostMode: boolean = false): OpenAI {
  if (isLowCostMode) {
    try {
      return getDeepSeekClient();
    } catch (e) {
      console.warn('Failed to initialize DeepSeek client, falling back to OpenAI', e);
      return getOpenAIClient();
    }
  }
  return getOpenAIClient();
}

/**
 * Get the appropriate model name based on the mode.
 * If in low cost mode, maps standard OpenAI models to DeepSeek equivalents.
 */
export function getAIModel(originalModel: string, isLowCostMode: boolean = false): string {
  if (!isLowCostMode) {
    return originalModel;
  }

  // DeepSeek Mapping
  // deepseek-chat (V3) is their main versatile model
  // deepseek-reasoner (R1) is their reasoning model

  // If the user asks for a reasoning model (o1, o3), map to deepseek-reasoner?
  // For now, let's map everything to deepseek-chat for safety/generic use,
  // unless we specifically want reasoning.

  if (
    originalModel.includes('reasoner') ||
    originalModel.includes('o1') ||
    originalModel.includes('o3')
  ) {
    return 'deepseek-reasoner';
  }

  return 'deepseek-chat';
}

/**
 * Helper to determine if we should use standard completion parameters.
 * DeepSeek often prefers standard 'max_tokens' while newer OpenAI uses 'max_completion_tokens'.
 */
export function getCompletionParams(isLowCostMode: boolean) {
  return isLowCostMode ? { useMaxTokens: true } : { useMaxTokens: false };
}
