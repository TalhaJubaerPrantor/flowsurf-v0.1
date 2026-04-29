"""
FlowSurf LightRAG Service - GCP Cloud Run Deployment

Knowledge graph-based RAG using LightRAG library.
Supports multi-mode queries (local, global, hybrid, mix).
Enhanced with pgvector + Graphiti for faster KG storage and retrieval.
"""

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, Dict, Any, List, Literal
import time
import os
import asyncio

import sys
from pathlib import Path

# Add gcp directory to path for local imports
# When running locally: main.py is in gcp/lightrag/, so parent is gcp/
# When running in Docker with volume mount: app is at /app/lightrag/, parent is /app/
script_dir = Path(__file__).parent
gcp_dir = script_dir.parent
if str(gcp_dir) not in sys.path:
    sys.path.insert(0, str(gcp_dir))
    print(f"Added to sys.path: {gcp_dir}")

# Also add current directory in case modules are copied into Docker image
if "." not in sys.path:
    sys.path.insert(0, ".")

try:
    from lightrag import LightRAG, QueryParam
    from lightrag.utils import EmbeddingFunc, compute_mdhash_id
    from lightrag.llm.openai import gpt_4o_mini_complete, openai_embed
except ImportError:
    LightRAG = object  # Fallback for type hinting if lib missing
    print("⚠️ LightRAG library not found. Service will fail to initialize.")

# Import new services with proper error handling
try:
    from supabase_pgvector import SupabasePgvectorStore
    print("✅ SupabasePgvectorStore imported")
except ImportError as e:
    print(f"⚠️ SupabasePgvectorStore import failed: {e}")
    SupabasePgvectorStore = None

try:
    from graphiti_kg_builder import GraphitiKGBuilder
    print("✅ GraphitiKGBuilder imported")
except ImportError as e:
    print(f"⚠️ GraphitiKGBuilder import failed: {e}")
    GraphitiKGBuilder = None

try:
    from unified_query_router import UnifiedQueryRouter
    print("✅ UnifiedQueryRouter imported")
except ImportError as e:
    print(f"⚠️ UnifiedQueryRouter import failed: {e}")
    UnifiedQueryRouter = None

# Initialize FastAPI app
app = FastAPI(
    title="FlowSurf LightRAG Service",
    description="Knowledge graph-based RAG using LightRAG",
    version="1.0.0"
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration from environment
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
LLM_MODEL = os.getenv("LLM_MODEL", "gpt-5-mini")
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "text-embedding-3-small")
EMBEDDING_DIMENSIONS = int(os.getenv("EMBEDDING_DIMENSIONS", "1536"))
WORKING_DIR = os.getenv("LIGHTRAG_WORKING_DIR", "/tmp/lightrag_data")
GRAPH_STORAGE = os.getenv("GRAPH_STORAGE", "Neo4JStorage")
COHERE_API_KEY = os.getenv("COHERE_API_KEY")
RERANK_MODEL = os.getenv("RERANK_MODEL", "rerank-v4.0-pro")
RERANK_MAX_TOKENS = int(os.getenv("RERANK_MAX_TOKENS", "32768"))

# NEW: Supabase pgvector configuration
SUPABASE_DATABASE_URL = os.getenv("SUPABASE_DATABASE_URL")

# NEW: Neo4j configuration for Graphiti
NEO4J_URI = os.getenv("NEO4J_URI")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD")

# Global LightRAG instance (lazy initialized)
_lightrag_instance = None
_init_lock = asyncio.Lock()

# NEW: Global service instances
_pgvector_store = None
_graphiti_builder = None
_query_router = None

# NEW: Service initialization helpers

async def get_pgvector_store() -> Optional[SupabasePgvectorStore]:
    """Get or create pgvector store instance"""
    global _pgvector_store
    
    if not SUPABASE_DATABASE_URL or not SupabasePgvectorStore:
        print("⚠️ Supabase pgvector not configured")
        return None
    
    if _pgvector_store is None:
        try:
            # Normalize Supabase environment variables
            supabase_url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL", "")
            supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_KEY", "")
            
            if not supabase_url or not supabase_key:
                print("⚠️ Supabase credentials not found in environment (SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/SUPABASE_KEY)")
                return None
            
            _pgvector_store = SupabasePgvectorStore(
                supabase_url=supabase_url,
                supabase_key=supabase_key,
                database_url=SUPABASE_DATABASE_URL,
                embedding_dimension=EMBEDDING_DIMENSIONS
            )
            await _pgvector_store.initialize()
            print("✅ Supabase pgvector store initialized")
        except Exception as e:
            print(f"❌ Failed to initialize pgvector: {e}")
            _pgvector_store = None
    
    return _pgvector_store


async def get_graphiti_builder() -> Optional[GraphitiKGBuilder]:
    """Get or create Graphiti KG builder instance"""
    global _graphiti_builder
    
    if not NEO4J_URI or not NEO4J_PASSWORD or not GraphitiKGBuilder:
        print("⚠️ Graphiti KG builder not configured")
        return None
    
    if _graphiti_builder is None:
        try:
            _graphiti_builder = GraphitiKGBuilder(
                neo4j_uri=NEO4J_URI,
                neo4j_user=NEO4J_USER,
                neo4j_pwd=NEO4J_PASSWORD,
                openai_api_key=OPENAI_API_KEY
            )
            print("✅ Graphiti KG builder initialized")
        except Exception as e:
            print(f"❌ Failed to initialize Graphiti: {e}")
            _graphiti_builder = None
    
    return _graphiti_builder


async def get_query_router() -> Optional[UnifiedQueryRouter]:
    """Get or create unified query router instance"""
    global _query_router
    
    if not UnifiedQueryRouter:
        print("⚠️ Unified query router not available")
        return None
    
    if _query_router is None:
        try:
            lightrag = await get_lightrag()
            pgvector = await get_pgvector_store()
            graphiti = await get_graphiti_builder()
            
            if not lightrag or not graphiti:
                print("⚠️ Cannot initialize query router: missing lightrag or graphiti")
                return None
            
            # Define a robust embedding function wrapper for the router
            # LightRAG's openai_embed takes a str, but the router might pass a list
            async def embedding_wrapper(texts: List[str]) -> List[List[float]]:
                if not texts:
                    return []
                # Check if it's a single string or a list
                if isinstance(texts, str):
                    texts = [texts]
                
                # Execute embeddings in parallel
                raw_embeddings = await asyncio.gather(*[
                    openai_embed(t, model=EMBEDDING_MODEL) for t in texts
                ])
                
                # Robustly flatten: openai_embed(t) might return [f1, f2...] or [[f1, f2...]]
                # We want a List[List[float]]
                final_embeddings = []
                for emb in raw_embeddings:
                    if isinstance(emb, list) and len(emb) > 0 and isinstance(emb[0], list):
                        final_embeddings.append(emb[0])
                    else:
                        final_embeddings.append(emb)
                
                return final_embeddings

            _query_router = UnifiedQueryRouter(
                lightrag_instance=lightrag,
                graphiti_kb_builder=graphiti,
                pgvector_store=pgvector,
                embedding_func=embedding_wrapper
            )
            print("✅ Unified query router initialized")
        except Exception as e:
            print(f"❌ Failed to initialize query router: {e}")
            _query_router = None
    
    return _query_router


def extract_chunks_from_content(content: str, chunk_size: int = 500) -> List[Dict[str, Any]]:
    """Extract chunks from content with metadata preservation"""
    chunks = []
    char_pos = 0
    
    # Split by paragraphs first, then by size
    paragraphs = content.split('\n\n')
    current_chunk = ""
    
    for para in paragraphs:
        if len(current_chunk) + len(para) > chunk_size and current_chunk:
            chunk_id = f"chunk-{char_pos}"
            chunks.append({
                "id": chunk_id,
                "content": current_chunk.strip(),
                "char_start": char_pos - len(current_chunk),
                "char_end": char_pos,
                "token_count": len(current_chunk) // 4  # Rough estimate
            })
            current_chunk = para
            char_pos += len(para)
        else:
            current_chunk += ("\n\n" if current_chunk else "") + para
            char_pos += len(para) + (2 if current_chunk else 0)
    
    if current_chunk:
        chunks.append({
            "id": f"chunk-{char_pos}",
            "content": current_chunk.strip(),
            "char_start": char_pos - len(current_chunk),
            "char_end": char_pos,
            "token_count": len(current_chunk) // 4
        })
    
    return chunks


class ExtendedLightRAG(LightRAG):
    """
    Extended LightRAG to support custom chunk insertion with metadata persistence.
    """
    async def ainsert_custom_chunks_with_metadata(
        self, full_text: str, text_chunks: List[Dict[str, Any]], doc_id: Optional[str] = None
    ) -> None:
        """
        Insert custom chunks while preserving all metadata in the chunks.
        """
        update_storage = False
        try:
            if doc_id is None:
                doc_id = compute_mdhash_id(full_text, prefix="doc-")

            # Insert full document reference
            # Note: We don't check existence here to ensure we update if content changed
            await self.full_docs.upsert({doc_id: {"content": full_text}})

            # Prepare chunks for insertion
            inserting_chunks = {}
            print(f"🧩 [LightRAG-Custom] Processing {len(text_chunks)} chunks for doc_id: {doc_id}")
            
            for i, chunk_data in enumerate(text_chunks):
                content = chunk_data.get("content")
                if not content:
                    continue
                
                # Log first few chunks for verification
                if i < 3:
                     print(f"   - Chunk #{i} sample: {content[:50]}... | Metadata: {chunk_data.keys()}")

                # Generate chunk ID based on content (consistent with LightRAG)
                chunk_id = compute_mdhash_id(content, prefix="chunk-")

                # Create payload with all metadata
                chunk_payload = {
                    "full_doc_id": doc_id,
                    "tokens": 0, # Default, will be updated by embedding/vdb if needed or ignored
                }
                # Update with user provided metadata (e.g. page_numbers, char_start)
                chunk_payload.update(chunk_data)
                
                # Ensure critical fields are set correct
                chunk_payload["content"] = content
                chunk_payload["full_doc_id"] = doc_id

                inserting_chunks[chunk_id] = chunk_payload

            if not inserting_chunks:
                return

            # Batch upsert chunks to VectorDB
            # This persists the metadata into the store (JSON/Chroma/etc)
            print(f"📝 Upserting {len(inserting_chunks)} chunks to vector database...")
            await self.chunks_vdb.upsert(inserting_chunks)
            print(f"✅ {len(inserting_chunks)} chunks stored in VectorDB")
            
            # Extract entities and relationships from these chunks
            # This triggers the LLM extraction process on the new chunks
            print(f"🔍 Extracting entities and relationships from {len(inserting_chunks)} chunks...")
            await self._process_extract_entities(inserting_chunks)
            print(f"✅ Entity/relation extraction complete")
            
            # CRITICAL FIX: Flush to Neo4j after entity extraction
            print(f"💾 Flushing entities/relations to storage backend...")
            try:
                storage_class_name = self.graph_storage.__class__.__name__ if hasattr(self, 'graph_storage') else "unknown"
                if "Neo4j" in storage_class_name:
                    print(f"📊 Detected Neo4JStorage, ensuring entities persist to Neo4j...")
                    if hasattr(self.entity_graph, '_flush_cache'):
                        await self.entity_graph._flush_cache()
                    if hasattr(self.relation_graph, '_flush_cache'):
                        await self.relation_graph._flush_cache()
                    # Also flush chunk storage
                    if hasattr(self.chunks_vdb, '_flush_cache'):
                        await self.chunks_vdb._flush_cache()
                        print(f"✅ Chunks flushed to Neo4j")
                else:
                    print(f"📊 Using {storage_class_name} backend")
            except Exception as flush_err:
                print(f"⚠️ Storage flush warning: {flush_err}")
            
            update_storage = True

        except Exception as e:
            print(f"❌ Error in ainsert_custom_chunks_with_metadata: {e}")
            import traceback
            traceback.print_exc()
            raise
        finally:
            if update_storage:
                try:
                    await self._insert_done()
                    print(f"✅ Document insertion complete - KG updated")
                    
                    # Verification: Check what was stored
                    try:
                        if hasattr(self, 'chunks_vdb'):
                            stored = await self.chunks_vdb.search("", top_k=100)
                            print(f"📊 Verification: {len(stored) if stored else 0} chunks now in vector DB")
                    except:
                        pass
                        
                except Exception as done_err:
                    print(f"⚠️ _insert_done error: {done_err}")

class InsertRequest(BaseModel):
    """Document insertion request"""
    content: str
    document_id: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None

class InsertCustomRequest(BaseModel):
    """Custom chunk insertion request"""
    content: str
    chunks: List[Dict[str, Any]]
    document_id: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None



class BatchInsertRequest(BaseModel):
    """Batch document insertion request"""
    documents: List[InsertRequest]


class QueryRequest(BaseModel):
    """Query request"""
    query: str
    mode: Literal["local", "global", "hybrid", "mix", "naive"] = "mix"
    top_k: int = 10
    enable_reranking: bool = True
    document_ids: Optional[List[str]] = None
    only_need_context: bool = False


async def grounded_synthesis(query: str, context: str) -> str:
    """
    Generate an answer grounded strictly in the provided context.
    Prevents information leakage from other documents.
    """
    if not context or context == "No results found":
        return "I couldn't find any information about that in the selected documents."
        
    system_prompt = (
        "You are a helpful assistant. Use ONLY the provided context below to answer the user's question. "
        "Your goal is to be highly accurate and cite specific pieces of context where possible (e.g. [1], [2]).\n\n"
        "If the answer is not contained within the provided context, clearly state that you do not "
        "have enough information in the current documents to answer that question.\n\n"
        f"CONTEXT:\n{context}"
    )
    
    try:
        from lightrag.llm.openai import gpt_4o_mini_complete
        print(f"   ✨ [Grounded Synthesis] Generating answer from {len(context)} chars of context...")
        answer = await gpt_4o_mini_complete(query, system_prompt=system_prompt)
        return answer
    except Exception as e:
        print(f"❌ [Grounded Synthesis] LLM error: {e}")
        return f"Error during synthesis: {str(e)}"

async def get_lightrag():
    """Lazy initialize LightRAG instance"""
    global _lightrag_instance
    
    async with _init_lock:
        if _lightrag_instance is None:
            try:
                # Imports already handled at top level
                
                neo4j_uri = os.environ.get("NEO4J_URI")
                neo4j_user = os.environ.get("NEO4J_USERNAME")
                neo4j_pwd = os.environ.get("NEO4J_PASSWORD")
                neo4j_db = os.environ.get("NEO4J_DATABASE", "neo4j")
                
                graph_storage_instance = "NetworkXStorage"
                if neo4j_uri and neo4j_user and neo4j_pwd:
                    print(f"🚀 Detected Neo4j configuration (Aura). Setting env for Neo4JStorage (DB: {neo4j_db})")
                    # Ensure environment variables are set for LightRAG's internal Neo4JStorage instantiation
                    os.environ["NEO4J_URI"] = neo4j_uri
                    os.environ["NEO4J_USERNAME"] = neo4j_user
                    os.environ["NEO4J_PASSWORD"] = neo4j_pwd
                    os.environ["NEO4J_DATABASE"] = neo4j_db
                    
                    graph_storage_instance = "Neo4JStorage"
                    
                    # Optional: Verify connectivity using the standard driver as suggested by docs
                    try:
                        from neo4j import GraphDatabase
                        print(f"🔍 Testing connectivity to Neo4j at {neo4j_uri}...")
                        with GraphDatabase.driver(neo4j_uri, auth=(neo4j_user, neo4j_pwd)) as driver:
                            driver.verify_connectivity()
                        print(f"✅ Neo4j connectivity verified")
                    except Exception as conn_err:
                        print(f"⚠️ Neo4j connectivity test warning: {conn_err}")
                else:
                    print(f"ℹ️ Using NetworkXStorage (Local) - No Neo4j envs found")
                
                # Setup Cohere Reranker if key is available
                rerank_func = None
                if COHERE_API_KEY:
                    print(f"🔍 [Cohere] Setting up high-precision reranker (v4.0-pro)...")
                    try:
                        import cohere
                        # Use ClientV2 for the latest features
                        co = cohere.ClientV2(api_key=COHERE_API_KEY)
                        
                        # Define a robust async wrapper for LightRAG
                        async def cohere_rerank_robust(query: str, documents: List[str], top_n: int = 10, **kwargs):
                            if not documents:
                                return []
                                
                            try:
                                # Use the latest pro model with 32k context window 
                                model = os.getenv("RERANK_MODEL", "rerank-v4.0-pro")
                                
                                # Run the sync SDK call in an executor to avoid blocking the event loop
                                loop = asyncio.get_event_loop()
                                response = await loop.run_in_executor(
                                    None,
                                    lambda: co.rerank(
                                        model=model,
                                        query=query,
                                        documents=documents,
                                        top_n=len(documents) # We rerank all candidates then return scores
                                    )
                                )
                                
                                # FIXED: Convert Cohere results to JSON-serializable dicts
                                # Each result: {"index": int, "relevance_score": float}
                                result_list = []
                                for result in response.results:
                                    result_list.append({
                                        "index": result.index,
                                        "relevance_score": float(result.relevance_score)
                                    })
                                print(f"📊 [Rerank] Retrieved {len(result_list)} rerank results (serialized)")
                                return result_list
                                
                            except Exception as rerank_err:
                                print(f"❌ [Cohere] Rerank API error: {rerank_err}")
                                import traceback
                                traceback.print_exc()
                                # Return empty list on failure - reranking will be skipped
                                return []

                        rerank_func = cohere_rerank_robust
                        print(f"✅ [Cohere] Robust reranker integrated (Model: {os.getenv('RERANK_MODEL', 'rerank-v4.0-pro')})")
                    except Exception as e:
                        print(f"❌ [Cohere] Failed to initialize official SDK: {e}. Falling back to default.")
                        
                # Ensure working directory exists
                os.makedirs(WORKING_DIR, exist_ok=True)
                
                print(f"🚀 Initializing LightRAG with model: {LLM_MODEL}")
                
                print(f"🚀 Initializing LightRAG with model: {LLM_MODEL}")
                
                try:
                    _lightrag_instance = ExtendedLightRAG(
                        working_dir=WORKING_DIR,
                        llm_model_func=gpt_4o_mini_complete,
                        # Late 2025: Override with GPT-5-mini
                        llm_model_name="gpt-5-mini",
                        embedding_func=EmbeddingFunc(
                            embedding_dim=EMBEDDING_DIMENSIONS,
                            max_token_size=8192,
                            func=openai_embed
                        ),
                        graph_storage=graph_storage_instance,
                        rerank_model_func=rerank_func
                    )
                    
                    # CRITICAL: Initialize storages and pipeline status as required by modern LightRAG
                    print(f"🧠 Initializing LightRAG storages...")
                    await _lightrag_instance.initialize_storages()
                    
                    try:
                        from lightrag.kg.shared_storage import initialize_pipeline_status
                        print(f"📊 Initializing pipeline status...")
                        await initialize_pipeline_status()
                    except ImportError:
                        print(f"⚠️ Could not import initialize_pipeline_status, skipping...")
                    except Exception as status_err:
                        print(f"⚠️ Pipeline status initialization error: {status_err}")

                except TypeError as tea:
                     # Check for unexpected keyword arguments again
                     print(f"❌ LightRAG init TypeError: {tea}")
                     # Attempt fallback without graph_storage if it's the culprit (unlikely if v1.0.0+)
                     raise

                storage_display = graph_storage_instance if isinstance(graph_storage_instance, str) else str(type(graph_storage_instance).__name__)
                print(f"✅ LightRAG initialized with storage: {storage_display}")
                
            except Exception as e:
                import traceback
                traceback.print_exc()
                print(f"❌ LightRAG initialization failed: {e}")
                raise HTTPException(status_code=503, detail=f"LightRAG init failed: {str(e)}")
    
    return _lightrag_instance


@app.get("/")
@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "service": "lightrag",
        "openai_configured": bool(OPENAI_API_KEY)
    }


@app.get("/stats")
async def get_stats():
    """Service statistics"""
    try:
        rag = await get_lightrag()
        return {
            "service": "lightrag",
            "version": "1.0.0",
            "llm_model": LLM_MODEL,
            "embedding_model": EMBEDDING_MODEL,
            "embedding_dimensions": EMBEDDING_DIMENSIONS,
            "graph_storage": GRAPH_STORAGE,
            "rerank_model": RERANK_MODEL,
            "working_dir": WORKING_DIR,
            "initialized": _lightrag_instance is not None
        }
    except:
        return {
            "service": "lightrag",
            "version": "1.0.0",
            "initialized": False
        }


@app.get("/debug/kg-status")
async def debug_kg_status():
    """Debug endpoint to check knowledge graph storage status"""
    try:
        rag = await get_lightrag()
        debug_info = {
            "timestamp": str(time.time()),
            "kg_stats": {}
        }
        
        # Check chunks in vector DB
        try:
            # Try to get all chunks
            if hasattr(rag, 'chunks_vdb'):
                all_chunks = []
                try:
                    # Search for all chunks using empty query
                    results = await rag.chunks_vdb.search("", top_k=10000)
                    all_chunks = results if results else []
                except:
                    pass
                debug_info["kg_stats"]["chunks_in_vdb"] = len(all_chunks)
                if len(all_chunks) > 0:
                    debug_info["kg_stats"]["chunk_sample"] = str(all_chunks[0])[:200]
        except Exception as e:
            debug_info["kg_stats"]["chunks_error"] = str(e)
        
        # Check entities
        try:
            if hasattr(rag, 'entity_graph'):
                entity_count = len(rag.entity_graph.key_to_index) if hasattr(rag.entity_graph, 'key_to_index') else 0
                debug_info["kg_stats"]["entities"] = entity_count
        except Exception as e:
            debug_info["kg_stats"]["entities_error"] = str(e)
        
        # Check relations
        try:
            if hasattr(rag, 'relation_graph'):
                relation_count = len(rag.relation_graph.key_to_index) if hasattr(rag.relation_graph, 'key_to_index') else 0
                debug_info["kg_stats"]["relations"] = relation_count
        except Exception as e:
            debug_info["kg_stats"]["relations_error"] = str(e)
        
        return debug_info
    except Exception as e:
        return {"error": str(e), "traceback": str(e.__traceback__)}


@app.post("/debug/search-chunks")
async def debug_search_chunks(query: dict):
    """Debug endpoint to test chunk retrieval"""
    try:
        rag = await get_lightrag()
        search_query = query.get("query", "course")
        top_k = query.get("top_k", 10)
        
        results = {
            "query": search_query,
            "top_k": top_k,
            "chunks_found": 0,
            "chunks": []
        }
        
        if hasattr(rag, 'chunks_vdb'):
            try:
                found_chunks = await rag.chunks_vdb.search(search_query, top_k=top_k)
                results["chunks_found"] = len(found_chunks) if found_chunks else 0
                if found_chunks:
                    results["chunks"] = [str(c)[:300] for c in found_chunks]
            except Exception as search_err:
                results["search_error"] = str(search_err)
        
        return results
    except Exception as e:
        return {"error": str(e)}


@app.post("/insert")
async def insert_document(request: InsertRequest):
    """
    Insert a document into the knowledge graph
    
    LightRAG will:
    - Extract entities and relationships
    - Build knowledge graph connections
    - Store embeddings for retrieval
    """
    start_time = time.time()
    
    try:
        rag = await get_lightrag()
        
        # Prepare content with optional metadata
        content = request.content
        if request.metadata:
            # Prepend metadata as context
            meta_str = "\n".join([f"{k}: {v}" for k, v in request.metadata.items()])
            content = f"---\n{meta_str}\n---\n\n{content}"
        
        # Insert into LightRAG
        await rag.ainsert(content)
        
        processing_time = (time.time() - start_time) * 1000
        
        return JSONResponse({
            "success": True,
            "document_id": request.document_id or "auto",
            "entities_extracted": 0,  # LightRAG doesn't return count directly
            "relations_extracted": 0,
            "chunks_created": 0,
            "processing_time_ms": processing_time
        })
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Insert error: {e}")
        return JSONResponse({
            "success": False,
            "document_id": request.document_id,
            "error": str(e),
            "processing_time_ms": (time.time() - start_time) * 1000
        }, status_code=500)


@app.post("/insert/batch")
async def insert_batch(request: BatchInsertRequest):
    """Insert multiple documents"""
    start_time = time.time()
    results = []
    
    for doc in request.documents:
        try:
            result = await insert_document(doc)
            results.append({"success": True, "document_id": doc.document_id})
        except Exception as e:
            results.append({"success": False, "document_id": doc.document_id, "error": str(e)})
    
    successful = sum(1 for r in results if r["success"])
    
    return JSONResponse({
        "success": successful == len(results),
        "total": len(results),
        "successful": successful,
        "failed": len(results) - successful,
        "results": results,
        "processing_time_ms": (time.time() - start_time) * 1000
    })


@app.post("/query")
async def query(request: QueryRequest):
    """
    Query the knowledge graph with smart routing.
    
    Modes:
    - local: Entity-centric search (specific facts)
    - global: Community-level summaries (broad themes)
    - hybrid: Both local and global
    - mix: KG + vector + reranking (highest quality)
    - naive: Plain vector search (fallback)
    
    NEW: Tries pgvector first (faster), falls back to LightRAG mix mode
    """
    start_time = time.time()
    
    try:
        rag = await get_lightrag()
        
        # NEW: Try smart routing first
        router = await get_query_router()
        if router:
            print(f"\n🔀 [SMART ROUTER] Attempting optimized routing...")
            try:
                router_result = await router.route_and_retrieve(
                    query=request.query,
                    top_k=request.top_k,
                    enable_reranking=request.enable_reranking,
                    document_ids=request.document_ids
                )
                
                if router_result and router_result.get("success"):
                    print(f"✅ [ROUTER] Used {router_result.get('backend_used', 'unknown')} ({router_result.get('retrieval_ms', 0)}ms)")
                    
                    # Extract context string from router result
                    # router_result["context"] is already the full context dict from _simple_vector_search()
                    router_context = router_result.get("context", {})
                    context_text = router_context.get("context", "") if isinstance(router_context, dict) else str(router_context)
                    
                    # Generate answer from retrieved context if not already present
                    answer = router_result.get("answer")
                    only_need_context = getattr(request, "only_need_context", False)
                    if not answer and context_text and not only_need_context:
                        # Use our new grounded synthesis to ensure strict scoping
                        print(f"   ✨ [Router] Using Grounded Synthesis for scoped answer...")
                        answer = await grounded_synthesis(request.query, context_text)
                    elif request.only_need_context:
                        answer = "" # Explicitly requested context only
                    
                    processing_time = (time.time() - start_time) * 1000
                    
                    return JSONResponse({
                        "success": True,
                        "answer": answer,
                        "context": context_text,
                        "metadata": {
                            "router": {
                                "route": router_result.get("route"),
                                "entities": router_result.get("entities"),
                                "retrieval_ms": router_result.get("retrieval_ms"),
                                "backend_used": router_result.get("backend_used"),
                                "retrieval_details": router_context
                            }
                        },
                        "mode": request.mode,
                        "processing_time_ms": processing_time,
                        "router_used": True
                    })
            except Exception as router_err:
                print(f"⚠️ Router error, falling back to LightRAG: {router_err}")
                import traceback
                traceback.print_exc()
        
        # FALLBACK: Use traditional LightRAG query
        print(f"\n🔍 LIGHTRAG QUERY INITIATED (FALLBACK)")
        print(f"   Query: {request.query[:100]}...")
        print(f"   Mode: {request.mode}")
        
        # QueryParam already imported at top of file
        
        # Check if reranker is configured
        can_rerank = hasattr(rag, 'rerank_model_func') and rag.rerank_model_func is not None
        should_rerank = request.enable_reranking and can_rerank
        
        print(f"   Reranking: {'✅ Enabled' if should_rerank else '❌ Disabled'}")
        
        param = QueryParam(
            mode=request.mode,
            only_need_context=False,
            enable_rerank=should_rerank,
            top_k=request.top_k
        )
        
        # Get context
        context_text = ""
        try:
            param_context = QueryParam(
                mode=request.mode, 
                only_need_context=True,
                enable_rerank=should_rerank,
                top_k=request.top_k
            )
            print(f"\n📊 RETRIEVAL STAGE 1: Fetching context...")
            context_text = await rag.aquery(request.query, param=param_context)
            if context_text is None:
                print(f"   ⚠️ Context is None, using empty string")
                context_text = ""
            else:
                print(f"   Context retrieved: {len(context_text)} characters")
                print(f"   Context preview: {context_text[:200]}...")
        except Exception as ctx_err:
            print(f"⚠️ Failed to retrieve context: {ctx_err}")
            context_text = ""
            import traceback
            traceback.print_exc()

        # Get answer
        print(f"\n📊 RETRIEVAL STAGE 2: Generating answer with retrieved context...")
        answer = await rag.aquery(request.query, param=param)
        
        # Handle None answer
        if answer is None:
            print(f"   ⚠️ Query returned None, using fallback message")
            answer = "Unable to generate answer from retrieved context."
        
        processing_time = (time.time() - start_time) * 1000
        
        print(f"\n✅ QUERY COMPLETED")
        print(f"   Answer length: {len(answer)} characters")
        print(f"   Total time: {processing_time:.2f}ms")
        print(f"--------------------------------------------\n")

        return JSONResponse({
            "success": True,
            "answer": answer,
            "context": context_text,
            "mode": request.mode,
            "processing_time_ms": processing_time,
            "router_used": False
        })
        
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        error_traceback = traceback.format_exc()
        print(f"\n❌ Query error occurred:")
        print(f"   Error: {e}")
        print(f"   Type: {type(e).__name__}")
        print(f"   Traceback:\n{error_traceback}")
        print(f"--------------------------------------------\n")
        return JSONResponse({
            "success": False,
            "error": str(e),
            "error_type": type(e).__name__
        }, status_code=500)


@app.post("/query/stream")
async def query_stream(request: QueryRequest):
    """Stream query results (SSE)"""
    
    async def generate():
        start_time = time.time()
        
        try:
            rag = await get_lightrag()
            
            # Check if reranker is actually configured
            can_rerank = hasattr(rag, 'rerank_model_func') and rag.rerank_model_func is not None
            should_rerank = request.enable_reranking and can_rerank
            
            param = QueryParam(
                mode=request.mode, 
                only_need_context=False,
                enable_rerank=should_rerank,
                top_k=request.top_k
            )
            
            # LightRAG doesn't have native streaming, simulate with full response
            answer = await rag.aquery(request.query, param=param)
            
            # Stream in chunks
            chunk_size = 50
            for i in range(0, len(answer), chunk_size):
                chunk = answer[i:i + chunk_size]
                yield f"data: {chunk}\n\n"
                await asyncio.sleep(0.01)
            
            yield "data: [DONE]\n\n"
            
        except Exception as e:
            yield f"data: Error: {str(e)}\n\n"
    
    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"}
    )


@app.delete("/document/{document_id}")
async def delete_document(document_id: str):
    """Delete a document (not fully supported by LightRAG)"""
    return JSONResponse({
        "success": False,
        "message": "Document deletion not supported in current LightRAG version"
    })


@app.post("/insert/custom")
async def insert_custom_document(request: InsertCustomRequest):
    """
    Insert a document with pre-computed chunks (e.g. from Kreuzberg).
    NOW: Parallel insertion into LightRAG + pgvector + Graphiti KG.
    """
    start_time = time.time()
    
    try:
        rag = await get_lightrag()
        if not isinstance(rag, ExtendedLightRAG):
             raise HTTPException(status_code=500, detail="LightRAG instance does not support customized insertion")

        # Prepare content with optional metadata
        content = request.content
        if request.metadata:
            meta_str = "\n".join([f"{k}: {v}" for k, v in request.metadata.items()])
            content = f"---\n{meta_str}\n---\n\n{content}"
        
        # NORMALIZE CHUNK METADATA
        normalized_chunks = []
        for i, chunk_data in enumerate(request.chunks):
            normalized_chunk = dict(chunk_data)
            
            # Normalize page_numbers
            if "page_numbers" in normalized_chunk:
                page_nums = normalized_chunk["page_numbers"]
                if isinstance(page_nums, list) and len(page_nums) > 0:
                    normalized_chunk["first_page"] = page_nums[0]
                    normalized_chunk["last_page"] = page_nums[-1]
                    normalized_chunk["page_numbers_list"] = page_nums
                elif isinstance(page_nums, int):
                    normalized_chunk["first_page"] = page_nums
                    normalized_chunk["last_page"] = page_nums
            
            # Normalize token_count
            if "token_count" in normalized_chunk:
                try:
                    normalized_chunk["token_count"] = int(normalized_chunk["token_count"])
                except (ValueError, TypeError):
                    normalized_chunk["token_count"] = 0
            
            # Normalize char positions
            for field in ["char_start", "char_end", "byte_start", "byte_end"]:
                if field in normalized_chunk:
                    try:
                        normalized_chunk[field] = int(normalized_chunk[field])
                    except (ValueError, TypeError):
                        pass
            
            normalized_chunks.append(normalized_chunk)
        
        print(f"✅ Normalized {len(normalized_chunks)} chunks from Kreuzberg for Neo4j storage")
        
        # === NEW: PARALLEL SERVICE INSERTION ===
        insertion_tasks = [
            # Task 1: LightRAG (traditional)
            rag.ainsert_custom_chunks_with_metadata(
                full_text=content,
                text_chunks=normalized_chunks,
                doc_id=request.document_id
            )
        ]
        
        # Task 2: Graphiti KG builder (if available)
        graphiti = await get_graphiti_builder()
        if graphiti:
            insertion_tasks.append(
                graphiti.add_document_episodes(
                    doc_id=request.document_id,
                    doc_title=request.document_id or "Document",
                    chunks=normalized_chunks,
                    metadata=request.metadata or {}
                )
            )
            print("🚀 Graphiti KG insertion queued")
        
        # Task 3: Supabase pgvector (if available)
        pgvector = await get_pgvector_store()
        if pgvector:
            # Extract embeddings for pgvector using OpenAI directly
            try:
                import openai
                from openai import AsyncOpenAI
                
                client = AsyncOpenAI(api_key=OPENAI_API_KEY)
                
                # Batch embed all chunk contents
                texts = [chunk['content'] for chunk in normalized_chunks]
                print(f"📊 Embedding {len(texts)} chunks for pgvector...")
                
                emb_response = await client.embeddings.create(
                    model=EMBEDDING_MODEL,
                    input=texts,
                    dimensions=EMBEDDING_DIMENSIONS
                )
                
                embeddings = [item.embedding for item in emb_response.data]
                print(f"✅ Embeddings generated: {len(embeddings)} x {len(embeddings[0])} dims")
                
                insertion_tasks.append(
                    pgvector.upsert_chunks(
                        chunks=normalized_chunks,
                        embeddings=embeddings,
                        doc_id=request.document_id
                    )
                )
                print("🚀 pgvector insertion queued")
            except Exception as e:
                print(f"⚠️ Could not embed for pgvector: {e}")
                import traceback
                traceback.print_exc()
        
        # Execute all insertions in parallel
        print(f"🔄 Executing {len(insertion_tasks)} parallel insertions...")
        results = await asyncio.gather(*insertion_tasks, return_exceptions=True)
        
        # Parse results
        kg_stats = {"entities": 0, "relations": 0}
        pgvector_stats = {"chunks": 0}
        
        for i, result in enumerate(results):
            if isinstance(result, Exception):
                print(f"❌ Task {i} failed: {result}")
            elif i > 0 and isinstance(result, dict):
                if "entities_extracted" in result:
                    kg_stats = result
                elif "chunks_upserted" in result:
                    pgvector_stats = result
        
        processing_time = (time.time() - start_time) * 1000
        
        return JSONResponse({
            "success": True,
            "document_id": request.document_id or "auto",
            "chunks_inserted": len(normalized_chunks),
            "entities_extracted": kg_stats.get("entities", 0),
            "relations_extracted": kg_stats.get("relations", 0),
            "pgvector_chunks": pgvector_stats.get("chunks", 0),
            "chunks_created": len(normalized_chunks),
            "processing_time_ms": processing_time
        })
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Custom insert error: {e}")
        import traceback
        traceback.print_exc()
        return JSONResponse({
            "success": False,
            "document_id": request.document_id,
            "error": str(e),
            "processing_time_ms": (time.time() - start_time) * 1000
        }, status_code=500)


@app.post("/reinitialize")
async def reinitialize():
    """Reinitialize LightRAG instance"""
    global _lightrag_instance
    
    async with _init_lock:
        _lightrag_instance = None
    
    await get_lightrag()
    
    return JSONResponse({"success": True, "message": "LightRAG reinitialized"})


# NEW: Debug endpoints for the 3-service architecture

@app.get("/debug/pgvector-stats")
async def debug_pgvector_stats():
    """Check pgvector storage status"""
    try:
        pgvector = await get_pgvector_store()
        if not pgvector:
            return JSONResponse({"error": "pgvector not configured"}, status_code=503)
        
        stats = await pgvector.get_stats()
        return JSONResponse({
            "service": "pgvector",
            "status": "healthy" if pgvector.initialized else "not_initialized",
            "stats": stats
        })
    except Exception as e:
        return JSONResponse({
            "error": str(e),
            "service": "pgvector"
        }, status_code=500)


@app.get("/debug/graphiti-stats")
async def debug_graphiti_stats():
    """Check Graphiti KG builder status"""
    try:
        graphiti = await get_graphiti_builder()
        if not graphiti:
            return JSONResponse({"error": "Graphiti not configured"}, status_code=503)
        
        stats = await graphiti.verify_kg_storage(doc_id=None)
        return JSONResponse({
            "service": "graphiti",
            "status": "healthy" if graphiti.initialized else "not_initialized",
            "stats": stats
        })
    except Exception as e:
        return JSONResponse({
            "error": str(e),
            "service": "graphiti"
        }, status_code=500)


@app.get("/debug/router-stats")
async def debug_router_stats():
    """Check unified query router status"""
    try:
        router = await get_query_router()
        if not router:
            return JSONResponse({"error": "Query router not configured"}, status_code=503)
        
        return JSONResponse({
            "service": "router",
            "status": "healthy" if router else "not_initialized",
            "message": "Query router ready for intelligent routing"
        })
    except Exception as e:
        return JSONResponse({
            "error": str(e),
            "service": "router"
        }, status_code=500)


@app.get("/debug/services-status")
async def debug_services_status():
    """Overall status of all 3 services"""
    pgvector = await get_pgvector_store()
    graphiti = await get_graphiti_builder()
    router = await get_query_router()
    rag = await get_lightrag()
    
    return JSONResponse({
        "lightrag": {
            "initialized": rag is not None,
            "type": type(rag).__name__ if rag else None
        },
        "pgvector": {
            "initialized": pgvector is not None,
            "available": bool(SUPABASE_DATABASE_URL)
        },
        "graphiti": {
            "initialized": graphiti is not None,
            "available": bool(NEO4J_URI and NEO4J_PASSWORD)
        },
        "router": {
            "initialized": router is not None,
            "available": True
        },
        "timestamp": time.time()
    })
    
    return JSONResponse({
        "success": True,
        "message": "LightRAG reinitialized"
    })


if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8081))
    uvicorn.run(app, host="0.0.0.0", port=port)
