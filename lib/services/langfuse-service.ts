import { Langfuse } from "langfuse";

// Initialize Langfuse globally
// Ensure these env vars are set: LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL
const langfuse = new Langfuse({
    publicKey: process.env.LANGFUSE_PUBLIC_KEY,
    secretKey: process.env.LANGFUSE_SECRET_KEY,
    baseUrl: process.env.LANGFUSE_BASE_URL || "https://cloud.langfuse.com",
});

export class LangfuseService {
    private static instance: LangfuseService;

    private constructor() { }

    public static getInstance(): LangfuseService {
        if (!LangfuseService.instance) {
            LangfuseService.instance = new LangfuseService();
        }
        return LangfuseService.instance;
    }

    /**
     * Get the underlying Langfuse client
     */
    public getClient(): Langfuse {
        return langfuse;
    }

    /**
     * Fetch a system prompt from Langfuse
     * @param name Prompt name
     * @param version Optional version (defaults to production/latest)
     * @param variables Variables to compile the prompt with
     */
    public async getSystemPrompt(
        name: string,
        variables: Record<string, any> = {},
        version?: number
    ): Promise<string> {
        try {
            // Fetch prompt
            const prompt = await langfuse.getPrompt(name, version);

            // Compile with variables
            const compiled = prompt.compile(variables);

            console.log(`🎭 [Langfuse] Fetched prompt "${name}" (v${prompt.version})`);
            return compiled;
        } catch (error: any) {
            if (error.message?.includes("Prompt not found") || error.message?.includes("not found")) {
                console.warn(`⚠️ [Langfuse] Prompt "${name}" not found (Production). Using local fallback.`);
                return "";
            }
            console.error(`❌ [Langfuse] Failed to fetch prompt "${name}":`, error);
            // Return empty string or throw depending on how we want to handle failures
            // For now, let's return null so the caller can handle fallback
            throw error;
        }
    }

    /**
     * Helper to create a unified trace for a RAG Query
     */
    public createTrace(params: {
        id?: string;
        name: string;
        userId: string;
        sessionId?: string;
        metadata?: Record<string, any>;
        input?: any;
    }) {
        return langfuse.trace({
            id: params.id,
            name: params.name,
            userId: params.userId,
            sessionId: params.sessionId,
            metadata: params.metadata,
            input: params.input,
        });
    }

    /**
     * Flush all events (useful for serverless/shutdown)
     */
    public async flush() {
        await langfuse.flush();
    }
}

// Export singleton instance
export const langfuseService = LangfuseService.getInstance();
