# 3-Layer Memory Architecture & Global Memory System

## Overview

This document outlines the cognitive memory architecture used in the application. The system is designed to provide AI with both **local context** (immediate conversation) and **global context** (user facts, preferences, and cross-canvas connections).

---

## 🏗️ 3-Layer Memory Architecture

The `UnifiedMemoryService` orchestrates three distinct layers of memory to construct the context for every AI response:

| Layer       | Component                       | Purpose                                                                             | Storage                                 |
| ----------- | ------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------- |
| **Layer 1** | **Agent Reasoning**             | Analyzes user intent to decide _what_ to retrieve (Memory vs Docs).                 | In-memory Logic                         |
| **Layer 2** | **Memory Orchestrator (Local)** | Retrieves conversational history & specific memories for the _current_ canvas/node. | `Mem0` (Vector DB)                      |
| **Layer 3** | **Session Management**          | Trims and summarizes potentially infinite conversation history.                     | `conversation_memory` (Postgres)        |
| **Layer 4** | **Global Memory**               | Retrieves cross-canvas facts, preferences, and connections.                         | `global_memories` (Postgres + pgvector) |

---

## 🌍 Global Memory System

Global Memory is the "Long-Term Memory" of the user, persisting across different chats and canvases.

### 1. Storage Schema (`global_memories`)

Memories are stored in a refined, structured format:

```sql
TABLE global_memories (
  id UUID PRIMARY KEY,
  user_id UUID,
  content TEXT,              -- The actual memory (e.g., "User lives in London")
  embedding VECTOR(1536),    -- Semantic vector for retrieval
  memory_type TEXT,          -- Types: 'fact', 'preference', 'connection', 'question'
  confidence_score INTEGER,  -- 0-100 (LLM confidence)
  status TEXT DEFAULT 'active'
);
```

### 2. Memory Types

- **FACT**: Hard data. _"My IP is 10.0.0.5"_, _"I live in Berlin"_.
- **PREFERENCE**: Likes/Dislikes. _"Use Python"_, _"I prefer dark mode"_.
- **CONNECTION**: Relationships. _"Project A depends on Q3 Budget"_.
- **NOTE/SUMMARY**: Derived from uploaded documents or notes.

---

## 🧠 The Extraction Pipeline (How We "Memoralize")

Memories are extracted **asynchronously** in the background. This ensures the UI remains snappy while the "brain" processes information.

### A. The 4 Triggers

| Source       | File / Component          | Trigger Logic                  | Mechanism                                               |
| :----------- | :------------------------ | :----------------------------- | :------------------------------------------------------ |
| **Chat**     | `UnifiedMemoryService.ts` | Every user message > 15 chars. | Sends text to `processTurnForGlobalMemory`.             |
| **PDF/Docs** | `usePDFChat.ts`           | On file upload success.        | Extracts full text -> `processDocumentForGlobalMemory`. |
| **Images**   | `CustomNodes.tsx`         | On image upload success.       | Sends **Image URL** -> Vision API extraction.           |
| **Notes**    | `CustomNodes.tsx`         | On blur/save, if > 10 chars.   | Sends note text -> `processDocumentForGlobalMemory`.    |

### B. The 3-Stage Filtering System

To prevent a "noisy" brain, we strictly filter what gets saved:

1.  **Code-Level Filter (Pre-Processing)**
    - **Length**: Text under 10-15 characters is ignored (unless specific Note update).
    - **Role**: Assistant outputs are ignored to prevent feedback loops.
    - **Privacy**: If `canvases.is_incognito` is TRUE, the entire pipeline is **skipped**.

2.  **LLM Evaluation (The "Brain")**
    - Input is sent to `GPT-4o-mini` (or Vision model for images).
    - **Instruction**: "Only extract information that is useful for FUTURE conversations."
    - **Categorization**: Must fit into FACT, PREFERENCE, CONNECTION, or NOTE.

3.  **Confidence Gate (Post-Processing)**
    - The LLM assigns a confidence score (0-100).
    - **The Rule**: We only store memories with **Confidence >= 80**.
    - Low-confidence outputs are discarded.

---

## 🔍 Retrieval Pipeline (How It "Remembers")

When you ask a question, the system retrieves memory _before_ generating an answer.

1.  **Vector Search**:
    - Your query is embedded (`text-embedding-3-large`).
    - We search `global_memories` for matches with **similarity > 0.40**.
    - Limit: Top 5 most relevant memories.

2.  **Context Injection**:
    - Memories are formatted: `- [Global Memory] User lives in Berlin (fact)`
    - They are injected into the **System Prompt** of the final LLM call.
    - The AI treats these as "known facts."

---

## 💻 Code Reference

### Core Service

`lib/services/global-memory-service.ts`

```typescript
// EXTRACT (Write)
await getGlobalMemoryService().processTurnForGlobalMemory({ userId, content });

// RETRIEVE (Read)
const globalContext = await getGlobalMemoryService().searchGlobalContext(userId, query);
```

### API Endpoint (For Notes/Images)

`app/api/memory/document/route.ts`

```typescript
// Receives { content, imageUrl } and triggers background processing
await getGlobalMemoryService().processDocumentForGlobalMemory({ ... });
```
