/**
 * Query Classifier Service
 * 
 * Classifies user queries to determine:
 * 1. Query complexity (simple, moderate, complex)
 * 2. Whether retrieval is needed
 * 3. Optimal retrieval strategy
 * 
 * This reduces unnecessary retrieval for simple queries like
 * "thanks", "ok", or conversational acknowledgments.
 */

export type QueryComplexity = 'simple' | 'moderate' | 'complex';
export type QueryIntent =
    | 'acknowledgment'      // "thanks", "ok", "got it"
    | 'follow_up'           // "tell me more", "what about..."
    | 'clarification'       // "what do you mean", "can you explain"
    | 'factual'             // "what is", "who is", "when did"
    | 'analytical'          // "compare", "analyze", "how does X relate to Y"
    | 'summary'             // "summarize", "overview", "key points"
    | 'conversational'      // General chat, greetings
    | 'document_specific';  // Explicit document reference

export interface QueryClassification {
    complexity: QueryComplexity;
    intent: QueryIntent;
    shouldRetrieve: boolean;
    retrievalStrategy: 'none' | 'light' | 'moderate' | 'comprehensive';
    confidence: number;
    chunkCount: number;
    reason: string;
}

// Patterns for different query types
const ACKNOWLEDGMENT_PATTERNS = [
    /^(ok|okay|thanks|thank you|got it|understood|i see|great|nice|cool|sure|yes|no|alright|right)\.?$/i,
    /^(that's|that is) (great|helpful|good|perfect|clear)\.?$/i,
];

const FOLLOW_UP_PATTERNS = [
    /^(tell me more|continue|go on|and then|what else|more details)\.?$/i,
    /^(what about|how about|and what|can you also)/i,
];

const CLARIFICATION_PATTERNS = [
    /^(what do you mean|can you explain|i don't understand|clarify|elaborate)/i,
    /^(what is|what are|what's) (that|this|it)\??$/i,
];

const SUMMARY_PATTERNS = [
    /\b(summarize|summary|overview|key points|main ideas|tldr|tl;dr)\b/i,
    /^(give me a|provide a|what is the) (summary|overview|gist)/i,
];

const ANALYTICAL_PATTERNS = [
    /\b(compare|contrast|analyze|analysis|difference|similar|relate|relationship)\b/i,
    /\b(pros and cons|advantages|disadvantages|evaluate)\b/i,
    /how does .+ (compare|relate|differ)/i,
];

const DOCUMENT_SPECIFIC_PATTERNS = [
    /\b(in the document|in the paper|in the file|according to|the text says)\b/i,
    /\b(page \d+|section|chapter|figure|table)\b/i,
    /\b(document|paper|file|pdf|uploaded)\b/i,
];

const CONVERSATIONAL_PATTERNS = [
    /^(hi|hello|hey|good morning|good afternoon|good evening)\.?$/i,
    /^(how are you|what's up|greetings)\.?$/i,
];

/**
 * Classify a query to determine complexity and retrieval strategy
 */
export function classifyQuery(
    query: string,
    hasDocuments: boolean,
    conversationLength: number = 0
): QueryClassification {
    const normalizedQuery = query.trim().toLowerCase();

    // Check for acknowledgment (skip retrieval)
    if (matchesAny(normalizedQuery, ACKNOWLEDGMENT_PATTERNS)) {
        return {
            complexity: 'simple',
            intent: 'acknowledgment',
            shouldRetrieve: false,
            retrievalStrategy: 'none',
            confidence: 0.95,
            chunkCount: 0,
            reason: 'Acknowledgment detected - no retrieval needed',
        };
    }

    // Check for conversational/greetings (skip retrieval)
    if (matchesAny(normalizedQuery, CONVERSATIONAL_PATTERNS)) {
        return {
            complexity: 'simple',
            intent: 'conversational',
            shouldRetrieve: false,
            retrievalStrategy: 'none',
            confidence: 0.9,
            chunkCount: 0,
            reason: 'Conversational greeting - no retrieval needed',
        };
    }

    // Check for follow-up questions (light retrieval if docs exist)
    if (matchesAny(normalizedQuery, FOLLOW_UP_PATTERNS)) {
        return {
            complexity: 'simple',
            intent: 'follow_up',
            shouldRetrieve: hasDocuments,
            retrievalStrategy: hasDocuments ? 'light' : 'none',
            confidence: 0.85,
            chunkCount: hasDocuments ? 5 : 0,
            reason: 'Follow-up question - light retrieval',
        };
    }

    // Check for clarification requests (use conversation context primarily)
    if (matchesAny(normalizedQuery, CLARIFICATION_PATTERNS)) {
        return {
            complexity: 'simple',
            intent: 'clarification',
            shouldRetrieve: hasDocuments && conversationLength > 0,
            retrievalStrategy: hasDocuments ? 'light' : 'none',
            confidence: 0.85,
            chunkCount: hasDocuments ? 3 : 0,
            reason: 'Clarification request - minimal retrieval',
        };
    }

    // Check for summary requests (comprehensive retrieval)
    if (matchesAny(normalizedQuery, SUMMARY_PATTERNS)) {
        return {
            complexity: 'complex',
            intent: 'summary',
            shouldRetrieve: hasDocuments,
            retrievalStrategy: 'comprehensive',
            confidence: 0.9,
            chunkCount: 25,
            reason: 'Summary request - comprehensive retrieval',
        };
    }

    // Check for analytical queries (comprehensive retrieval)
    if (matchesAny(normalizedQuery, ANALYTICAL_PATTERNS)) {
        return {
            complexity: 'complex',
            intent: 'analytical',
            shouldRetrieve: hasDocuments,
            retrievalStrategy: 'comprehensive',
            confidence: 0.85,
            chunkCount: 20,
            reason: 'Analytical query - comprehensive retrieval',
        };
    }

    // Check for document-specific queries (moderate to comprehensive)
    if (matchesAny(normalizedQuery, DOCUMENT_SPECIFIC_PATTERNS)) {
        return {
            complexity: 'moderate',
            intent: 'document_specific',
            shouldRetrieve: hasDocuments,
            retrievalStrategy: 'moderate',
            confidence: 0.9,
            chunkCount: 10,
            reason: 'Document-specific query - moderate retrieval',
        };
    }

    // Default: factual query with moderate retrieval
    const wordCount = normalizedQuery.split(/\s+/).length;
    // Question mark detection available: normalizedQuery.includes('?')

    // Short queries without documents - might be general knowledge
    if (wordCount < 5 && !hasDocuments) {
        return {
            complexity: 'simple',
            intent: 'factual',
            shouldRetrieve: false,
            retrievalStrategy: 'none',
            confidence: 0.7,
            chunkCount: 0,
            reason: 'Short query without documents - using AI knowledge',
        };
    }

    // Default classification based on query length and document presence
    const complexity: QueryComplexity = wordCount > 15 ? 'complex' : wordCount > 7 ? 'moderate' : 'simple';
    const chunkCount = complexity === 'complex' ? 15 : complexity === 'moderate' ? 10 : 5;

    return {
        complexity,
        intent: 'factual',
        shouldRetrieve: hasDocuments,
        retrievalStrategy: hasDocuments ? (complexity === 'simple' ? 'light' : 'moderate') : 'none',
        confidence: 0.7,
        chunkCount: hasDocuments ? chunkCount : 0,
        reason: `Default classification: ${complexity} query`,
    };
}

/**
 * Check if query matches any of the patterns
 */
function matchesAny(query: string, patterns: RegExp[]): boolean {
    return patterns.some(pattern => pattern.test(query));
}

/**
 * Analyze query for potential improvements
 */
export function analyzeQueryQuality(query: string): {
    isVague: boolean;
    hasPronounAmbiguity: boolean;
    suggestions: string[];
} {
    const suggestions: string[] = [];

    // Check for vague queries
    const isVague = query.length < 10 || /^(what|how|why|tell me)\s*$/i.test(query.trim());
    if (isVague) {
        suggestions.push('Query is too vague - consider being more specific');
    }

    // Check for pronoun ambiguity
    const pronouns = ['it', 'this', 'that', 'they', 'them', 'he', 'she'];
    const hasPronounAmbiguity = pronouns.some(p => {
        const regex = new RegExp(`\\b${p}\\b`, 'i');
        return regex.test(query);
    });
    if (hasPronounAmbiguity) {
        suggestions.push('Query contains pronouns that may need resolution');
    }

    return { isVague, hasPronounAmbiguity, suggestions };
}

/**
 * Determine if query should use hybrid search (vector + keyword)
 */
export function shouldUseHybridSearch(query: string): boolean {
    // Use hybrid search for:
    // 1. Queries with specific terms, names, or numbers
    // 2. Longer queries (more keywords to match)
    // 3. Queries with quoted phrases

    const hasQuotedPhrase = /"[^"]+"/.test(query);
    const hasNumbers = /\d+/.test(query);
    const hasProperNouns = /[A-Z][a-z]+/.test(query);
    const wordCount = query.split(/\s+/).length;

    return hasQuotedPhrase || hasNumbers || hasProperNouns || wordCount > 5;
}

export default classifyQuery;
