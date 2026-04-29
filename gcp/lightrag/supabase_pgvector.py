"""
Supabase pgvector Integration
Dual-database approach: PostgreSQL vectors + Neo4j graph
Like YouTuber's implementation for faster hybrid retrieval
"""
from typing import Optional, List, Dict, Any
import os
import asyncio
from datetime import datetime
import json
import logging
import numpy as np  # Added for array check

try:
    import asyncpg
except ImportError:
    print("⚠️ asyncpg not installed. Run: pip install asyncpg")
    asyncpg = None

logger = logging.getLogger(__name__)


class SupabasePgvectorStore:
    """
    Vector store using Supabase PostgreSQL + pgvector extension.
    
    Provides fast hybrid search combining:
    - Dense vector similarity (cosine)
    - Sparse BM25 keyword search
    - Pre-ranked results
    
    Unlike Neo4j's vector search, pgvector + proper indexing gives:
    - IVFFlat index for fast approximate search
    - BM25 full-text search integration
    - SQL-level scoring and ranking
    """
    
    def __init__(
        self,
        supabase_url: str,
        supabase_key: str,
        database_url: str,  # Direct PostgreSQL connection string
        embedding_dimension: int = 1536
    ):
        """Initialize connection to Supabase PostgreSQL"""
        self.supabase_url = supabase_url
        self.supabase_key = supabase_key
        self.database_url = database_url
        self.embedding_dim = embedding_dimension
        
        # Connection pool (lazy initialized)
        self.pool = None
        self._initialized = False
    
    async def initialize(self):
        """Create connection pool and schema"""
        if self._initialized:
            return
        
        try:
            if asyncpg is None:
                raise RuntimeError("asyncpg not installed")
            
            # Debug: Print connection host to troubleshoot DNS resolution
            # Extract host from postgresql://user:pass@host:port/db
            host_part = self.database_url.split("@")[-1].split(":")[0].split("/")[0]
            print(f"🚀 [Supabase PgVector] Connecting to PostgreSQL host: {host_part} ...")
            
            # Create connection pool
            self.pool = await asyncpg.create_pool(
                self.database_url,
                min_size=5,
                max_size=20,
                command_timeout=60
            )
            
            print(f"✅ [Supabase PgVector] Connection pool created (min=5, max=20)")
            
            # Create schema if not exists
            await self._create_schema()
            
            self._initialized = True
            print(f"✅ [Supabase PgVector] Initialized and ready")
        
        except Exception as e:
            print(f"❌ [Supabase PgVector] Initialization failed: {e}")
            raise
    
    async def _create_schema(self):
        """Create required tables and indices"""
        try:
            async with self.pool.acquire() as conn:
                # Enable pgvector extension
                await conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
                
                # Create chunks table
                await conn.execute("""
                    CREATE TABLE IF NOT EXISTS chunks (
                        id TEXT PRIMARY KEY,
                        doc_id TEXT NOT NULL,
                        chunk_index INTEGER,
                        content TEXT NOT NULL,
                        embedding vector(1536),
                        metadata JSONB DEFAULT '{}',
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        doc_title TEXT,
                        page INTEGER,
                        char_start INTEGER,
                        char_end INTEGER
                    )
                """)
                
                # Create IVFFlat index for fast vector search
                # IVFFlat with 100 lists gives good balance of speed/accuracy
                await conn.execute("""
                    CREATE INDEX IF NOT EXISTS chunks_embedding_idx 
                    ON chunks USING ivfflat (embedding vector_cosine_ops)
                    WITH (lists = 100)
                """)
                
                # Create BM25 full-text search index (using tsvector)
                await conn.execute("""
                    ALTER TABLE chunks 
                    ADD COLUMN IF NOT EXISTS content_tsvector tsvector
                """)
                
                await conn.execute("""
                    UPDATE chunks 
                    SET content_tsvector = to_tsvector('english', content)
                    WHERE content_tsvector IS NULL
                """)
                
                await conn.execute("""
                    CREATE INDEX IF NOT EXISTS chunks_tsvector_idx 
                    ON chunks USING gin(content_tsvector)
                """)
                
                # Create index on doc_id for filtering
                await conn.execute("""
                    CREATE INDEX IF NOT EXISTS chunks_doc_id_idx 
                    ON chunks(doc_id)
                """)
                
                print(f"   ✅ Schema created/verified")
                print(f"   ✅ IVFFlat index created (lists=100)")
                print(f"   ✅ BM25 full-text index created")
        
        except Exception as e:
            print(f"⚠️ [Supabase PgVector] Schema creation warning: {e}")
    
    async def upsert_chunks(
        self,
        chunks: List[Dict[str, Any]],
        embeddings: List[List[float]],
        doc_id: str
    ) -> Dict[str, Any]:
        """
        Upsert chunks with embeddings into pgvector.
        
        Args:
            chunks: List of {content, page, char_start, char_end, metadata, ...}
            embeddings: List of embedding vectors (matching chunks)
            doc_id: Document identifier
        
        Returns:
            {success, inserted_count, upserted_count}
        """
        if not self._initialized:
            await self.initialize()
        
        try:
            async with self.pool.acquire() as conn:
                # Prepare data for batch upsert
                batch_data = []
                for i, (chunk, embedding) in enumerate(zip(chunks, embeddings)):
                    chunk_id = f"{doc_id}-chunk-{i}"
                    emb_array = embedding if isinstance(embedding, list) else embedding.tolist()
                    
                    metadata = chunk.get("metadata", {})
                    metadata["chunk_index"] = i
                    
                    # Convert metadata to JSON string for asyncpg to handle JSONB
                    metadata_json = json.dumps(metadata)
                    
                    # Use robust flattening for definitive single-level list
                    try:
                        emb_flat = self._flatten_embedding(emb_array)
                        emb_str = f"[{','.join(map(str, emb_flat))}]"
                    except Exception as conv_err:
                        print(f"❌ [Supabase] Embedding conversion error at index {i}: {conv_err}")
                        raise
                    
                    batch_data.append((
                        chunk_id,
                        doc_id,
                        i,
                        chunk.get("content", ""),
                        emb_str,
                        metadata_json,
                        chunk.get("doc_title", ""),
                        chunk.get("page", 0),
                        chunk.get("char_start", 0),
                        chunk.get("char_end", 0)
                    ))

                # Batch upsert using executemany
                await conn.executemany("""
                    INSERT INTO chunks (id, doc_id, chunk_index, content, embedding, metadata, doc_title, page, char_start, char_end)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                    ON CONFLICT (id) DO UPDATE SET
                        embedding = $5,
                        metadata = $6,
                        content = $4
                """, batch_data)
                
                upserted = len(batch_data)
                print(f"✅ [Supabase PgVector] Upserted {upserted} chunks")
                
                return {
                    "success": True,
                    "doc_id": doc_id,
                    "upserted_count": upserted,
                    "timestamp": datetime.utcnow().isoformat()
                }
        
        except Exception as e:
            print(f"❌ [Supabase PgVector] Upsert failed: {e}")
            return {
                "success": False,
                "error": str(e)
            }
    
    def _flatten_embedding(self, embedding: Any) -> List[float]:
        """
        Robustly flatten embedding to a single list of floats.
        Handles nested lists [[...]], numpy arrays, and single embeddings.
        """
        curr = embedding
        # If it's a numpy array, convert to list FIRST (handles shape (1, 1536) -> [[...]])
        if hasattr(curr, 'tolist'):
            curr = curr.tolist()
            
        # Now iteratively flatten any remaining list nesting
        while isinstance(curr, list) and len(curr) > 0 and isinstance(curr[0], list):
            curr = curr[0]
            
        # Ensure it's a list
        if not isinstance(curr, list):
            # If it's a single value or something else, wrap it (shouldn't happen for valid embeddings)
            curr = list(curr) if hasattr(curr, '__iter__') else [curr]
            
        return [float(x) for x in curr]

    def _flatten_embedding(self, embedding: Any) -> List[float]:
        """
        Robustly flatten embedding to a single list of floats.
        Handles nested lists [[...]], numpy arrays, and single embeddings.
        """
        curr = embedding
        # If it's a numpy array, convert to list FIRST (handles shape (1, 1536) -> [[...]])
        if hasattr(curr, 'tolist'):
            curr = curr.tolist()
            
        # Now iteratively flatten any remaining list nesting
        while isinstance(curr, list) and len(curr) > 0 and isinstance(curr[0], list):
            curr = curr[0]
            
        # Ensure it's a list
        if not isinstance(curr, list):
            # If it's a single value or something else, wrap it (shouldn't happen for valid embeddings)
            curr = list(curr) if hasattr(curr, '__iter__') else [curr]
            
        return [float(x) for x in curr]

    async def hybrid_search(
        self,
        query: str,
        query_embedding: List[float],
        top_k: int = 10,
        doc_ids: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """
        Combined vector + full-text search with fused ranking.
        """
        if not self._initialized:
            await self.initialize()
            
        try:
            async with self.pool.acquire() as conn:
                # SQL for hybrid search using reciprocal rank fusion or simple combined score
                sql = """
                WITH vector_matches AS (
                    SELECT 
                        id,
                        (1 - (embedding <=> $1::vector)) as vector_score
                    FROM chunks
                    WHERE (doc_id = ANY($3) OR $3::text[] IS NULL)
                    ORDER BY embedding <=> $1::vector
                    LIMIT $2
                ),
                text_matches AS (
                    SELECT 
                        id,
                        ts_rank(content_tsvector, plainto_tsquery('english', $4)) as text_score
                    FROM chunks
                    WHERE (content_tsvector @@ plainto_tsquery('english', $4))
                      AND (doc_id = ANY($3) OR $3::text[] IS NULL)
                    ORDER BY text_score DESC
                    LIMIT $2
                )
                SELECT 
                    c.id, c.content, c.metadata, c.doc_id, c.page,
                    COALESCE(v.vector_score, 0) * 0.7 + COALESCE(t.text_score, 0) * 0.3 as score
                FROM chunks c
                LEFT JOIN vector_matches v ON c.id = v.id
                LEFT JOIN text_matches t ON c.id = t.id
                WHERE v.id IS NOT NULL OR t.id IS NOT NULL
                ORDER BY score DESC
                LIMIT $2
                """
                
                # Robust flattening using the helper
                query_emb = self._flatten_embedding(query_embedding)
                query_emb_str = f"[{','.join(map(str, query_emb))}]"
                
                results = await conn.fetch(sql, query_emb_str, top_k, doc_ids, query)
                
                # Format results
                formatted = []
                for row in results:
                    # Convert asyncpg Record to dict if needed
                    row_dict = dict(row) if hasattr(row, 'keys') else row
                    
                    # Handle potential string-encoded JSON from older records
                    metadata = row_dict.get("metadata")
                    if isinstance(metadata, str):
                        try:
                            metadata = json.loads(metadata)
                        except:
                            metadata = {"raw": metadata}
                    
                    formatted.append({
                        "id": row_dict.get("id"),
                        "content": row_dict.get("content"),
                        "metadata": metadata or {},
                        "doc_id": row_dict.get("doc_id"),
                        "page": row_dict.get("page"),
                        "score": float(row_dict.get("score") or 0)
                    })
                
                print(f"📊 [Supabase PgVector] Hybrid search: {len(formatted)} results")
                return formatted
        
        except Exception as e:
            print(f"❌ [Supabase PgVector] Search failed: {e}")
            import traceback
            traceback.print_exc()
            return []
    
    async def vector_search(
        self,
        query_embedding: List[float],
        top_k: int = 10,
        doc_ids: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """Dense vector similarity search (fastest, uses IVFFlat index)"""
        if not self._initialized:
            await self.initialize()
        
        try:
            async with self.pool.acquire() as conn:
                sql = """
                SELECT 
                    id, content, metadata, doc_id, page,
                    (1 - (embedding <=> $1::vector)) as score
                FROM chunks
                WHERE (doc_id = ANY($2) OR $2::text[] IS NULL)
                ORDER BY embedding <=> $1::vector
                LIMIT $3
                """
                
                # Robust flattening using the helper
                query_emb = self._flatten_embedding(query_embedding)
                query_emb_str = f"[{','.join(map(str, query_emb))}]"
                
                print(f"🔍 [Supabase PgVector] Vector search | doc_ids: {doc_ids} | top_k: {top_k}")
                results = await conn.fetch(sql, query_emb_str, doc_ids, top_k)
                print(f"📊 [Supabase PgVector] Found {len(results)} results")
                
                results_list = []
                for i, row in enumerate(results):
                    # Convert asyncpg Record to dict if needed
                    row_dict = dict(row) if hasattr(row, 'keys') else row
                    
                    metadata = row_dict.get("metadata")
                    if isinstance(metadata, str):
                        try:
                            metadata = json.loads(metadata)
                        except:
                            metadata = {"raw": metadata}
                            
                    results_list.append({
                        "id": row_dict.get("id"),
                        "content": row_dict.get("content"),
                        "metadata": metadata or {},
                        "score": float(row_dict.get("score") or 0)
                    })
                
                return results_list
        except Exception as e:
            print(f"⚠️ [Supabase PgVector] Vector search error: {e}")
            return []
    
    async def text_search(
        self,
        query: str,
        top_k: int = 10,
        doc_ids: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """BM25 text search using tsvector (fast keyword search)"""
        if not self._initialized:
            await self.initialize()
        
        try:
            async with self.pool.acquire() as conn:
                sql = """
                SELECT 
                    id, content, metadata, doc_id, page,
                    ts_rank(content_tsvector, plainto_tsquery('english', $1)) as score
                FROM chunks
                WHERE content_tsvector @@ plainto_tsquery('english', $1)
                  AND (doc_id = ANY($2) OR $2::text[] IS NULL)
                ORDER BY score DESC
                LIMIT $3
                """
                
                results = await conn.fetch(sql, query, doc_ids, top_k)
                
                results_list = []
                for row in results:
                    # Convert asyncpg Record to dict if needed
                    if hasattr(row, 'keys'):
                        row_dict = dict(row)
                    else:
                        # If it's already a dict or dict-like, use as-is
                        row_dict = row if isinstance(row, dict) else {"raw": str(row)}
                    
                    metadata = row_dict.get("metadata")
                    if isinstance(metadata, str):
                        try:
                            metadata = json.loads(metadata)
                        except:
                            metadata = {"raw": metadata}
                            
                    results_list.append({
                        "id": row_dict.get("id"),
                        "content": row_dict.get("content"),
                        "metadata": metadata or {},
                        "score": float(row_dict.get("score") or 0)
                    })
                
                return results_list
        except Exception as e:
            print(f"⚠️ [Supabase PgVector] Text search error: {e}")
            return []
    
    async def get_stats(self) -> Dict[str, Any]:
        """Get vector store statistics"""
        if not self._initialized:
            await self.initialize()
        
        try:
            async with self.pool.acquire() as conn:
                # Count chunks
                count = await conn.fetchval("SELECT COUNT(*) FROM chunks")
                
                # Count by document
                docs = await conn.fetch("""
                    SELECT doc_id, COUNT(*) as chunk_count
                    FROM chunks
                    GROUP BY doc_id
                    ORDER BY chunk_count DESC
                """)
                
                return {
                    "total_chunks": count,
                    "documents": [
                        {"doc_id": row["doc_id"], "chunks": row["chunk_count"]}
                        for row in docs
                    ],
                    "timestamp": datetime.utcnow().isoformat()
                }
        except Exception as e:
            print(f"⚠️ [Supabase PgVector] Stats error: {e}")
            return {"error": str(e)}
    
    async def close(self):
        """Close connection pool"""
        if self.pool:
            await self.pool.close()
            print(f"✅ [Supabase PgVector] Connection pool closed")


# Helper factory
async def create_pgvector_store() -> SupabasePgvectorStore:
    """Create and initialize pgvector store"""
    database_url = os.getenv("SUPABASE_DATABASE_URL")
    if not database_url:
        raise ValueError("SUPABASE_DATABASE_URL not set")
    
    supabase_url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL", "")
    supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_KEY", "")
    
    store = SupabasePgvectorStore(
        supabase_url=supabase_url,
        supabase_key=supabase_key,
        database_url=database_url,
        embedding_dimension=int(os.getenv("EMBEDDING_DIMENSIONS", "1536"))
    )
    
    await store.initialize()
    return store
