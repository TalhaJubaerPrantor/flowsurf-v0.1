# Low Cost AI Mode: Comprehensive Documentation

## 1. Overview

**Low Cost Mode** is a feature designed to significantly reduce the operational costs of FlowSurf's AI capabilities by switching the generative AI provider from OpenAI (GPT-4o/GPT-5-mini) to **DeepSeek (DeepSeek-V3/R1)** for chat completions and background reasoning tasks.

While DeepSeek handles the input/output generation, **OpenAI** is retained for vector embeddings (`text-embedding-3-large`) to ensure compatibility with the existing vector database (Supabase/pgvector), preventing the need for a full database re-indexing.

---

## 2. Usage Guide

### Enabling Low Cost Mode

1.  **Frontend Interface**:
    - Navigate to the **AI Settings** menu in the FlowSurf application.
    - Toggle the **"Low Cost Mode"** switch to **ON**.
    - This setting is persisted locally in your browser (`localStorage`).

2.  **Verification**:
    - When enabled, a "Low Cost Mode Active" indicator (or similar feedback) confirms the switch.
    - All subsequent chat messages and background AI tasks will use DeepSeek.

### Disabling (Standard Mode)

- Toggle the switch to **OFF** to return to using OpenAI's standard models (`gpt-4o` / `gpt-5-mini`).

---

## 3. Technical Implementation

### Core Architecture: The AI Client Factory

The implementation relies on a **Factory Pattern** to centralize AI provider selection.

- **File**: `lib/services/ai-client-factory.ts`
- **Logic**:
  - `getAIClient(isLowCostMode)`: Returns a DeepSeek client (base URL `https://api.deepseek.com`) if true, otherwise returns the standard OpenAI client.
  - `getAIModel(model, isLowCostMode)`: Maps standard model names to DeepSeek equivalents.
    - `gpt-5-mini`, `gpt-4o` -> `deepseek-chat`

### Service-Level Integration

The `isLowCostMode` flag is propagated from the frontend API call down through the entire backend service stack.

#### 1. API Layer

- **Endpoint**: `/api/chat/stream`
- **Change**: Extracts `isLowCostMode` from the request body and passes it to the RAG service.

#### 2. Orchestration Layer

- **Service**: `IntelligentRAGService` & `UnifiedMemoryService`
- **Change**: Passes the flag to all sub-services during:
  - Chat generation (`aiClient.chat.completions`)
  - Memory recording (`recordChatTurn`)

#### 3. Background Intelligence Layers

The flag is threaded into these specific services to ensure _all_ generative costs are optimized, not just the final chat response:

| Service               | Function          | Implementation Details                                             |
| :-------------------- | :---------------- | :----------------------------------------------------------------- |
| **Intent Classifier** | `classifyIntent`  | Uses DeepSeek to classify user intent (Research, Coding, etc.).    |
| **Entity Extraction** | `extractEntities` | Uses DeepSeek to identify people, projects, and concepts.          |
| **Memory Enrichment** | `enrichMessage`   | Uses DeepSeek to generate summaries of chat turns.                 |
| **Agent Reasoning**   | `analyzeContext`  | Uses DeepSeek to decide whether to fetch documents or user memory. |
| **Global Memory**     | `processTurn`     | Uses DeepSeek to update cross-canvas long-term memory.             |

### Embeddings Strategy (Hybrid Approach)

- **Challenge**: Switching embedding models (e.g., to DeepSeek or open-source) changes the vector space, making all previously stored document vectors invalid.
- **Solution**: We explicitly **retain OpenAI (`text-embedding-3-large`)** for all embedding operations, even in Low Cost Mode.
- **Cost Impact**: Embeddings are extremely cheap ($0.13/1M tokens) compared to generation ($5.00+/1M tokens), so this hybrid approach captures 95%+ of the cost savings without technical debt.

---

## 4. Pros & Cons Analysis

### ✅ Pros (Advantages)

1.  **Massive Cost Reduction**:
    - DeepSeek-V3 is significantly cheaper than GPT-4o.
    - Input: ~$0.14/1M tokens vs ~$2.50/1M (OpenAI).
    - Output: ~$0.28/1M tokens vs ~$10.00/1M (OpenAI).
    - **Savings**: Approximately **10x - 20x cheaper** for heavy usage.
2.  **High Performance**:
    - DeepSeek-V3 and R1 models perform comparably to top-tier models (Claude 3.5 Sonnet, GPT-4o) on reasoning and coding benchmarks.
3.  **Seamless Integration**:
    - Uses OpenAI-compatible SDK, meaning no major rewrite of the prompt handling logic was required.
4.  **Zero Database Migration**:
    - By keeping OpenAI for embeddings, we avoided a painful and risky re-indexing of the user's knowledge base.

### ❌ Cons (Trade-offs & Risks)

1.  **Separate Billing**:
    - Users now need two active API keys and balances: one for OpenAI (embeddings) and one for DeepSeek (generation).
    - _Current Status_: The user encountered a `402 Insufficient Balance` error, highlighting this friction point.
2.  **API Reliability**:
    - DeepSeek is a newer provider compared to OpenAI. Latency and uptime might be less proven during peak loads.
3.  **Multimodal Limitations**:
    - DeepSeek's `deepseek-chat` is primarily text-based.
    - **Workaround**: The system automatically falls back to `gpt-4o` (OpenAI) if image inputs are detected, even in Low Cost Mode, to prevent errors. This reduces savings for image-heavy workflows.
4.  **Model Nuances**:
    - While benchmarks are high, prompt adherence (e.g., following complex JSON formatting rules in `AgentReasoning`) might vary slightly from OpenAI models, potentially requiring prompt tuning in the future.

---

## 5. Conclusion

The implementation provides a **robust, hybrid AI architecture**. It aggressively optimizes the most expensive part of the system (token generation) while preserving the stability of the most rigid part (vector storage). It transforms FlowSurf from a "premium-only" tool into one that is affordable for heavy, daily power-use.
