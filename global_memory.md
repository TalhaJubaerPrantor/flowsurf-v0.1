Global Memory System Implementation Plan
Goal Description
Upgrade the memory management system from a strictly canvas-isolated approach to a "Global Memory" system. This will allow the AI to recall facts, preferences, and context across different canvases and chat sessions, similar to ChatGPT's memory or Claude's project artifacts. The memory will be stored using vector embeddings and intelligent extraction pipelines.

User Review Required
IMPORTANT

Privacy Consideration: Making memory global means sensitive information discussed in one "private" canvas might be recalled in another. To manage this, we will implement Incognito Mode. When enabled for a canvas, no new memories will be extracted or stored, though existing memories can still be accessed (optional isolation).

WARNING

Database Changes: We will need to ensure the memories or conversation_turns tables support efficient cross-canvas vector search. We assume Supabase pgvector is already set up. Also need to add is_incognito flag to Canvas or context.

Proposed Changes
1. Database Schema Updates
We need to ensure we have a structure to store global semantic memories separate from the raw chat logs.

New Table/Structure: Verify or create a global_memories table (or similar) that stores:
content: The fact/preference text.
embedding: Vector embedding.
metadata: JSON (source canvas, timestamp, type: 'fact'|'preference'|'question', confidence_score: 0-100).
user_id: For global scoping.
status: 'active', 'archived', 'deleted'.
is_user_verified: Boolean (Manual Override).
usage_count: Integer (for decay).
last_accessed_at: Timestamp (for decay).
2. Memory Extraction Pipeline (lib/services/global-memory-service.ts)
Create a new service dedicated to extracting high-value memories from keeping everything.

Action Classifier: Analyze inputs to decide "Is this worth remembering?"
Layer 1 - Confidence Thresholds (The Gatekeeper):
Semantic Validation: Assign a "certainty score" (0-100%).
Low (<50%): Store as temporary note/draft.
High (>80%): Commit to permanent store.
Contradiction Detection: Before storing, search for conflicting memories.
If conflict found (e.g., "Hate coffee" vs "Love lattes"), trigger Clarification Loop via notify_user or chat.
Extraction Logic: Extract strict types: Facts, Preferences, Connections, Questions.
Storage: Store in the vector database with user_id scope (namespace user_{id}_global).
Incognito Check: BEFORE processing, check if canvas.is_incognito is true. If yes, ABORT extraction.
3. Service Layer Updates
[MODIFY] 
lib/services/mem0-chat-integration.ts
Current State: Uses strictly isolated namespace: ${userId}|${canvasId}|${chatNodeId}.
Change: Add methods to search the global user namespace (${userId}_global).
Hybrid Strategy: When getting context, query matching specific node context (high weight) + global context (medium weight).
Incognito Logic:
In 
recordChatTurn
: Check isIncognito. If true, SKIP recording to Mem0.
In 
getContextForChat
: Support an isolationLevel. If incognito & isolated, skip global memory retrieval.
[MODIFY] 
lib/services/intelligent-rag-service-SIMPLIFIED.ts
Update 
queryWithContext
 to include the global memory context in the prompt construction.
Inject "Smart Nudges" based on global overlap (e.g., "You explored this topic in Canvas B").
Pass isIncognito status to the RAG pipeline to ensure no traces are left in long-term indexes.
[MODIFY] 
lib/services/unified-memory.ts
Integrate the GlobalMemoryService into the pipeline.
Ensure that when 
recordChatTurn
 happens, we also trigger the Global Extraction Pipeline (background process).
Privacy Gate: If canvas.is_incognito, strictly bypass the Global Extraction Pipeline.
4. Strategic Forgetting & Maintenance (lib/services/memory-maintenance.ts)
Layer 3 - Automated "Pruning":

Usage-Based Decay:
Track last_accessed_at and usage_count.
Memories not retrieved for long periods (e.g., 2 years) are moved from "Active RAM" to "Deep Archive".
Deep Archive: Excluded from standard queries unless explicitly requested or widely relevant.
Semantic Merging (Background Job):
Periodically (e.g., nightly) query for clusters of highly similar memories (e.g., 50 facts about "Italian food").
Use LLM to Merge them into a single high-level fact ("User loves Italian cuisine") and archive the constituent granular memories.
5. User Curation (The Manual Override)
Layer 2 - User Control:

Memory Vault API: Create endpoints for key CRUD operations to support a future UI.
GET /api/memory: List memories by category (Preferences, Work, Personal).
DELETE /api/memory/:id: User manual deletion.
PATCH /api/memory/:id: Edit or "Verify" a memory (is_user_verified = true).
Feedback Loops:
Implement "Thumbs Up/Down" feedback on memory-based responses.
Thumbs Down -> Flag memory/topic as "low value" -> faster decay.
5. Smart Nudges & Proactive Suggestions
Implement the logic to check newly uploaded files/notes against the global vector store.
If a high similarity match is found from a different canvas, generate a "Proactive Suggestion".
Verification Plan
Automated Tests
Extraction Test: Feed sample conversation text and verify correct facts/preferences are extracted.
Global Recall Test:
Add a unique fact in Canvas A (e.g., "My favorite color is #FF5733").
Start a new Chat in Canvas B.
Ask "What is my favorite color?"
Verify response contains the fact.
Isolation Test: Ensure user A cannot access user B's global memory.
Manual Verification
Use the Global Memory dashboard (if UI is built) or console logs to watch memory accumulation.
Chat in one canvas, switch to another, and verify context carry-over.