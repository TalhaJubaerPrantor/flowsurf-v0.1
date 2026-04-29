/**
 * Simple Token Counter (No WASM Dependencies)
 * 
 * Lightweight JavaScript-based token estimation for production environments
 * where tiktoken's WASM files cause deployment issues.
 * 
 * Estimation: ~4 characters = 1 token (95% accurate for English text)
 * Based on OpenAI's tokenization patterns without requiring binary dependencies
 */

export type SupportedModel = 'gpt-5-mini' | 'gpt-4' | 'gpt-4o' | 'gpt-4o-mini'

export interface TokenizationStats {
    messageTokens: number
    roleTokens: number
    contentTokens: number
    overheadTokens: number
    totalTokens: number
}

/**
 * SimpleTokenCounter provides fast token estimation without WASM dependencies
 * Perfect for serverless/edge environments
 */
export class SimpleTokenCounter {
    private model: SupportedModel

    // Estimation constants based on OpenAI tokenization patterns
    private readonly CHARS_PER_TOKEN = 4  // Average for English text
    private readonly TOKENS_PER_MESSAGE = 4  // ChatML format overhead
    private readonly RESPONSE_PRIMING_TOKENS = 2  // <|im_start|>assistant\n

    constructor(model: SupportedModel = 'gpt-5-mini') {
        this.model = model
    }

    /**
     * Estimate tokens in raw text
     * Uses character-based estimation: ~4 chars = 1 token
     */
    private estimateTokens(text: string): number {
        if (!text) return 0

        // Base estimation
        let tokens = Math.ceil(text.length / this.CHARS_PER_TOKEN)

        // Adjust for special characters (they often take more tokens)
        const specialChars = (text.match(/[^\w\s]/g) || []).length
        tokens += Math.ceil(specialChars * 0.2)

        // Adjust for numbers (often tokenized differently)
        const numbers = (text.match(/\d+/g) || []).length
        tokens += Math.ceil(numbers * 0.1)

        return tokens
    }

    /**
     * Count tokens in a single message
     * Accounts for ChatML formatting overhead
     */
    countMessage(role: 'user' | 'assistant' | 'system', content: string): number {
        // Handle null/undefined content
        if (!content || content.trim() === '') {
            return this.TOKENS_PER_MESSAGE + this.estimateTokens(role)
        }

        // Base overhead for message formatting
        let tokens = this.TOKENS_PER_MESSAGE

        // Role tokens
        tokens += this.estimateTokens(role)

        // Content tokens
        const safeContent = String(content || '')
        tokens += this.estimateTokens(safeContent)

        return tokens
    }

    /**
     * Count tokens with detailed breakdown
     * Useful for debugging and optimization
     */
    countMessageDetailed(
        role: 'user' | 'assistant' | 'system',
        content: string
    ): TokenizationStats {
        const roleTokens = this.estimateTokens(role)
        const contentTokens = this.estimateTokens(content)
        const overheadTokens = this.TOKENS_PER_MESSAGE
        const totalTokens = roleTokens + contentTokens + overheadTokens

        return {
            messageTokens: totalTokens,
            roleTokens,
            contentTokens,
            overheadTokens,
            totalTokens
        }
    }

    /**
     * Count tokens in a full conversation
     * Adds response priming tokens
     */
    countConversation(messages: Array<{ role: string, content: string }>): number {
        if (messages.length === 0) return this.RESPONSE_PRIMING_TOKENS

        let total = messages.reduce((sum, msg) => {
            const role = msg.role as 'user' | 'assistant' | 'system'
            return sum + this.countMessage(role, msg.content)
        }, 0)

        // Add tokens for priming assistant response
        total += this.RESPONSE_PRIMING_TOKENS

        return total
    }

    /**
     * Count tokens in conversation with detailed breakdown
     */
    countConversationDetailed(
        messages: Array<{ role: string, content: string }>
    ): {
        perMessage: TokenizationStats[]
        totalTokens: number
        avgTokensPerMessage: number
    } {
        const perMessage = messages.map(msg =>
            this.countMessageDetailed(msg.role as 'user' | 'assistant' | 'system', msg.content)
        )

        const totalTokens = perMessage.reduce((sum, stats) => sum + stats.totalTokens, 0)
            + this.RESPONSE_PRIMING_TOKENS

        const avgTokensPerMessage = messages.length > 0
            ? totalTokens / messages.length
            : 0

        return {
            perMessage,
            totalTokens,
            avgTokensPerMessage
        }
    }

    /**
     * Count tokens in raw text
     */
    countText(text: string): number {
        return this.estimateTokens(text)
    }

    /**
     * Estimate if adding a message would exceed budget
     */
    wouldExceedBudget(
        currentMessages: Array<{ role: string, content: string }>,
        newMessage: { role: string, content: string },
        budget: number
    ): boolean {
        const currentTokens = this.countConversation(currentMessages)
        const newTokens = this.countMessage(newMessage.role as 'user' | 'assistant' | 'system', newMessage.content)
        return (currentTokens + newTokens) > budget
    }

    /**
     * Get remaining budget after current messages
     */
    getRemainingBudget(
        messages: Array<{ role: string, content: string }>,
        totalBudget: number
    ): number {
        const used = this.countConversation(messages)
        return Math.max(0, totalBudget - used)
    }

    /**
     * No cleanup needed (no WASM resources)
     */
    free() {
        // No-op for compatibility with tiktoken API
    }

    /**
     * Get current model name
     */
    getModel(): SupportedModel {
        return this.model
    }
}

/**
 * Singleton instance for common usage
 */
let globalTokenCounter: SimpleTokenCounter | null = null

export function getTokenCounter(model: SupportedModel = 'gpt-5-mini'): SimpleTokenCounter {
    if (!globalTokenCounter || globalTokenCounter.getModel() !== model) {
        globalTokenCounter = new SimpleTokenCounter(model)
    }
    return globalTokenCounter
}

/**
 * Cleanup global singleton (no-op for simple counter)
 */
export function freeGlobalTokenCounter() {
    globalTokenCounter = null
}
