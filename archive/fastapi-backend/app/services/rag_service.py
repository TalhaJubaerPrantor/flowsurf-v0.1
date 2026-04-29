"""
RAG (Retrieval-Augmented Generation) service for querying documents
"""

import asyncio
import time
import logging
from typing import List, Dict, Any, Optional, AsyncGenerator
import openai
from llama_index.core import VectorStoreIndex, StorageContext
from llama_index.vector_stores.postgres import PGVectorStore
from llama_index.llms.openai import OpenAI
from llama_index.embeddings.openai import OpenAIEmbedding
from supabase import create_client, Client

from app.core.config import settings
from app.models.schemas import RetrievalResult, StreamChunk, ConnectedFileResponse

logger = logging.getLogger(__name__)

class RAGService:
    """Handles RAG queries with context from connected nodes"""
    
    def __init__(self):
        self.llm: Optional[OpenAI] = None
        self.embed_model: Optional[OpenAIEmbedding] = None
        self.vector_store: Optional[PGVectorStore] = None
        self.openai_client: Optional[openai.AsyncOpenAI] = None
        self.supabase: Optional[Client] = None
    
    async def initialize(self):
        """Initialize RAG service components"""
        try:
            # Initialize Supabase client
            self.supabase = create_client(
                settings.SUPABASE_URL,
                settings.SUPABASE_SERVICE_ROLE_KEY
            )
            
            # Initialize OpenAI client for streaming
            self.openai_client = openai.AsyncOpenAI(
                api_key=settings.OPENAI_API_KEY
            )
            
            # Initialize LLM and embeddings
            self.llm = OpenAI(
                model=settings.CHAT_MODEL,
                api_key=settings.OPENAI_API_KEY,
                temperature=0.1
            )
            
            self.embed_model = OpenAIEmbedding(
                model=settings.EMBEDDING_MODEL,
                api_key=settings.OPENAI_API_KEY
            )
            
            logger.info("RAG service initialized successfully")
            
        except Exception as e:
            logger.error(f"Failed to initialize RAG service: {e}")
            raise
    
    async def _initialize_vector_store(self):
        """Initialize PostgreSQL vector store"""
        try:
            import re
            match = re.match(r'postgresql://([^:]+):([^@]+)@([^:]+):(\d+)/(.+)', settings.DATABASE_URL)
            if not match:
                raise ValueError("Invalid DATABASE_URL format")
            
            user, password, host, port, database = match.groups()
            
            self.vector_store = PGVectorStore.from_params(
                database=database,
                host=host,
                password=password,
                port=int(port),
                user=user,
                table_name="document_embeddings",
                embed_dim=1536
            )
            
            logger.info("Vector store initialized for RAG")
            
        except Exception as e:
            logger.error(f"Failed to initialize vector store: {e}")
            raise
    
    async def query_with_context(
        self,
        query: str,
        chat_node_id: str,
        user_id: str,
        canvas_id: str,
        connected_file_ids: Optional[List[str]] = None
    ) -> AsyncGenerator[StreamChunk, None]:
        """
        Query the RAG system with context from connected files
        
        This method:
        1. Gets connected file nodes
        2. Retrieves relevant chunks
        3. Generates response with GPT-4
        4. Streams the response
        """
        try:
            logger.info(f"Processing RAG query: {query[:100]}...")
            
            # Step 1: Get connected files if not provided
            if connected_file_ids is None:
                connected_file_ids = await self._get_connected_file_ids(chat_node_id, user_id, canvas_id)
            
            if not connected_file_ids:
                yield StreamChunk(
                    type="error",
                    content="No files connected to this chat node. Please connect a file node to ask questions about it."
                )
                return
            
            # Step 2: Retrieve relevant chunks
            relevant_chunks = await self._retrieve_relevant_chunks(
                query, connected_file_ids, user_id
            )
            
            if not relevant_chunks:
                yield StreamChunk(
                    type="error",
                    content="No relevant information found in the connected documents. Try rephrasing your question."
                )
                return
            
            # Step 3: Stream sources first
            for chunk in relevant_chunks:
                yield StreamChunk(
                    type="source",
                    source={
                        "file_name": chunk.metadata.get("file_name"),
                        "page_number": chunk.page_number,
                        "chunk_index": chunk.chunk_index,
                        "similarity": chunk.similarity
                    }
                )
            
            # Step 4: Generate and stream response
            async for chunk in self._generate_streaming_response(query, relevant_chunks):
                yield chunk
                
        except Exception as e:
            logger.error(f"Error in RAG query: {e}")
            yield StreamChunk(
                type="error",
                content=f"Error processing query: {str(e)}"
            )
    
    async def _get_connected_file_ids(
        self, 
        chat_node_id: str, 
        user_id: str, 
        canvas_id: str
    ) -> List[str]:
        """Get file node IDs connected to the chat node"""
        try:
            async with db_manager.get_connection() as conn:
                # Query canvas_edges to find connected file nodes
                rows = await conn.fetch("""
                    SELECT DISTINCT ce.source_node_id, ce.target_node_id
                    FROM canvas_edges ce
                    JOIN canvas_nodes cn ON (cn.id = ce.source_node_id OR cn.id = ce.target_node_id)
                    WHERE ce.canvas_id = $1 
                    AND ce.user_id = $2
                    AND (ce.source_node_id = $3 OR ce.target_node_id = $3)
                    AND cn.node_type = 'file'
                """, canvas_id, user_id, chat_node_id)
                
                connected_ids = set()
                for row in rows:
                    if row['source_node_id'] != chat_node_id:
                        connected_ids.add(row['source_node_id'])
                    if row['target_node_id'] != chat_node_id:
                        connected_ids.add(row['target_node_id'])
                
                return list(connected_ids)
                
        except Exception as e:
            logger.error(f"Error getting connected files: {e}")
            return []
    
    async def _retrieve_relevant_chunks(
        self, 
        query: str, 
        file_node_ids: List[str], 
        user_id: str
    ) -> List[RetrievalResult]:
        """Retrieve relevant chunks using Supabase vector search"""
        try:
            # Generate query embedding
            query_embedding = await self.embed_model.aget_text_embedding(query)
            
                # Build the vector search query using Supabase RPC
                search_query = self.supabase.rpc(
                    'match_documents',
                    {
                        'query_embedding': query_embedding.tolist(),
                        'match_count': settings.MAX_RETRIEVAL_CHUNKS,
                        'similarity_threshold': settings.SIMILARITY_THRESHOLD,
                        'filter_node_ids': file_node_ids if file_node_ids else None,
                        'filter_canvas_id': None,  # We'll filter by user_id instead
                        'filter_user_id': user_id
                    }
                ).execute()
            
            results = []
            for row in search_query.data:
                result = RetrievalResult(
                    id=str(row['id']),
                    node_id=row['node_id'],
                    content=row['content'],
                    metadata=row['metadata'],
                    page_number=row['page_number'],
                    chunk_index=row['chunk_index'],
                    similarity=row['similarity']
                )
                results.append(result)
            
            logger.info(f"Retrieved {len(results)} relevant chunks")
            return results
                
        except Exception as e:
            logger.error(f"Error retrieving chunks: {e}")
            return []
    
    async def _generate_streaming_response(
        self, 
        query: str, 
        relevant_chunks: List[RetrievalResult]
    ) -> AsyncGenerator[StreamChunk, None]:
        """Generate streaming response using GPT-4"""
        try:
            # Build context from retrieved chunks
            context_parts = []
            for chunk in relevant_chunks:
                context_part = f"[Source: {chunk.metadata.get('file_name', 'Unknown')}, Page {chunk.page_number}]\n{chunk.content}\n"
                context_parts.append(context_part)
            
            context = "\n".join(context_parts)
            
            # Create system prompt
            system_prompt = f"""You are a helpful research assistant. Answer the user's question based on the provided context from research documents.

Context from documents:
{context}

Instructions:
- Answer based ONLY on the provided context
- If the answer isn't in the context, say so clearly
- Provide specific citations (file name, page number) when possible
- Be concise but comprehensive
- Use markdown formatting for better readability

User question: {query}"""
            
            # Stream response from OpenAI
            stream = await self.openai_client.chat.completions.create(
                model=settings.CHAT_MODEL,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": query}
                ],
                stream=True,
                temperature=0.1,
                max_tokens=2000
            )
            
            async for chunk in stream:
                if chunk.choices[0].delta.content:
                    yield StreamChunk(
                        type="content",
                        content=chunk.choices[0].delta.content
                    )
            
            # Signal completion
            yield StreamChunk(type="done")
            
        except Exception as e:
            logger.error(f"Error generating response: {e}")
            yield StreamChunk(
                type="error",
                content=f"Error generating response: {str(e)}"
            )
    
    async def get_document_status(self, node_id: str, user_id: str) -> Dict[str, Any]:
        """Get processing status of a document"""
        try:
            async with db_manager.get_connection() as conn:
                row = await conn.fetchrow("""
                    SELECT 
                        processing_status,
                        COUNT(*) as chunks_created,
                        MAX(page_number) as pages_processed,
                        MAX(error_message) as error_message,
                        MAX(updated_at) as last_updated
                    FROM document_embeddings
                    WHERE node_id = $1 AND user_id = $2
                    GROUP BY processing_status
                    ORDER BY last_updated DESC
                    LIMIT 1
                """, node_id, user_id)
                
                if row:
                    return {
                        "node_id": node_id,
                        "status": row['processing_status'],
                        "chunks_created": row['chunks_created'],
                        "pages_processed": row['pages_processed'] or 0,
                        "error_message": row['error_message'],
                        "last_updated": row['last_updated']
                    }
                else:
                    return {
                        "node_id": node_id,
                        "status": "no_documents",
                        "chunks_created": 0,
                        "pages_processed": 0,
                        "error_message": None,
                        "last_updated": None
                    }
                    
        except Exception as e:
            logger.error(f"Error getting document status: {e}")
            raise
    
    async def get_connected_files(
        self, 
        chat_node_id: str, 
        user_id: str, 
        canvas_id: str
    ) -> List[ConnectedFileResponse]:
        """Get information about files connected to a chat node"""
        try:
            connected_file_ids = await self._get_connected_file_ids(chat_node_id, user_id, canvas_id)
            
            if not connected_file_ids:
                return []
            
            async with db_manager.get_connection() as conn:
                rows = await conn.fetch("""
                    SELECT 
                        cn.id as node_id,
                        cn.data->>'fileName' as file_name,
                        cn.data->>'fileType' as file_type,
                        de.processing_status,
                        COUNT(de.id) as chunks_created,
                        MAX(de.page_number) as pages_processed
                    FROM canvas_nodes cn
                    LEFT JOIN document_embeddings de ON cn.id = de.node_id
                    WHERE cn.id = ANY($1) AND cn.user_id = $2
                    GROUP BY cn.id, cn.data, de.processing_status
                """, connected_file_ids, user_id)
                
                files = []
                for row in rows:
                    file_info = ConnectedFileResponse(
                        node_id=row['node_id'],
                        file_name=row['file_name'] or 'Unknown',
                        file_type=row['file_type'] or 'Unknown',
                        status=row['processing_status'] or 'no_documents',
                        chunks_created=row['chunks_created'] or 0,
                        pages_processed=row['pages_processed'] or 0
                    )
                    files.append(file_info)
                
                return files
                
        except Exception as e:
            logger.error(f"Error getting connected files: {e}")
            return []
