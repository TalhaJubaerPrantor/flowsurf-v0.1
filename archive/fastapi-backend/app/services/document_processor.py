"""
Document processing service using LlamaParse + LlamaIndex
"""

import asyncio
import time
import hashlib
import logging
from typing import List, Dict, Any, Optional
import httpx
from llama_parse import LlamaParse
from llama_index.core import (
    Document, 
    VectorStoreIndex, 
    StorageContext,
    Settings
)
from llama_index.llms.openai import OpenAI
from llama_index.embeddings.openai import OpenAIEmbedding
from llama_index.vector_stores.postgres import PGVectorStore
from llama_index.core.node_parser import SentenceSplitter
from llama_index.core.schema import NodeWithScore
from supabase import create_client, Client

from app.core.config import settings
from app.models.schemas import DocumentChunk, DocumentProcessResponse

logger = logging.getLogger(__name__)

class DocumentProcessor:
    """Handles document parsing and embedding generation"""
    
    def __init__(self):
        self.llama_parser: Optional[LlamaParse] = None
        self.llm: Optional[OpenAI] = None
        self.embed_model: Optional[OpenAIEmbedding] = None
        self.text_splitter: Optional[SentenceSplitter] = None
        self.vector_store: Optional[PGVectorStore] = None
        self.supabase: Optional[Client] = None
    
    async def initialize(self):
        """Initialize all components"""
        try:
            # Initialize Supabase client
            self.supabase = create_client(
                settings.SUPABASE_URL,
                settings.SUPABASE_SERVICE_ROLE_KEY
            )
            
            # Initialize LlamaParse with optimized settings
            self.llama_parser = LlamaParse(
                api_key=settings.LLAMA_CLOUD_API_KEY,
                result_type="markdown",  # Parse to markdown for better structure
                verbose=True,
                language="en",
                # Add timeout and retry settings for better reliability
                timeout=300,  # 5 minutes timeout
                max_retries=3,  # Retry up to 3 times
                check_interval=10  # Check status every 10 seconds
            )
            
            # Initialize OpenAI LLM
            self.llm = OpenAI(
                model=settings.CHAT_MODEL,
                api_key=settings.OPENAI_API_KEY,
                temperature=0.1
            )
            
            # Initialize OpenAI Embeddings
            self.embed_model = OpenAIEmbedding(
                model=settings.EMBEDDING_MODEL,
                api_key=settings.OPENAI_API_KEY
            )
            
            # Set global settings
            Settings.llm = self.llm
            Settings.embed_model = self.embed_model
            
            # Initialize text splitter
            self.text_splitter = SentenceSplitter(
                chunk_size=settings.MAX_CHUNK_SIZE,
                chunk_overlap=settings.CHUNK_OVERLAP,
                separator=" "
            )
            
            logger.info("Document processor initialized successfully")
            
        except Exception as e:
            logger.error(f"Failed to initialize document processor: {e}")
            raise
    
    async def _store_embeddings_with_supabase(
        self, 
        chunks: List[DocumentChunk], 
        node_id: str, 
        user_id: str, 
        canvas_id: str
    ) -> int:
        """Store embeddings using Supabase client"""
        try:
            # Generate embeddings for each chunk
            embeddings_data = []
            
            for i, chunk in enumerate(chunks):
                # Generate embedding
                embedding = await self.embed_model.aget_text_embedding(chunk.content)
                
                # Prepare data for insertion
                embedding_data = {
                    "user_id": user_id,
                    "canvas_id": canvas_id,
                    "node_id": node_id,
                    "page_number": chunk.metadata.get("page_number"),
                    "chunk_index": i,
                    "content": chunk.content,
                    "content_hash": chunk.metadata.get("content_hash", ""),
                    "embedding": embedding,
                    "metadata": chunk.metadata,
                    "total_chunks": len(chunks),
                    "processing_status": "completed"
                }
                embeddings_data.append(embedding_data)
            
            # Insert embeddings into Supabase
            result = self.supabase.table("document_embeddings").insert(embeddings_data).execute()
            
            logger.info(f"Stored {len(embeddings_data)} embeddings in Supabase")
            return len(embeddings_data)
            
        except Exception as e:
            logger.error(f"Failed to store embeddings: {e}")
            raise
    
    async def process_document(
        self,
        node_id: str,
        file_url: str,
        file_name: str,
        file_type: str,
        user_id: str,
        canvas_id: str
    ) -> DocumentProcessResponse:
        """
        Process a document and generate embeddings
        
        Steps:
        1. Download file from Supabase Storage
        2. Parse with LlamaParse
        3. Chunk with LlamaIndex
        4. Generate embeddings
        5. Store in pgvector
        """
        start_time = time.time()
        
        try:
            logger.info(f"Starting document processing for {file_name}")
            
            # Step 1: Download file
            file_content = await self._download_file(file_url)
            
            # Step 2: Parse document
            parsed_documents = await self._parse_document(file_content, file_name, file_type)
            
            # Step 3: Chunk documents
            chunks = await self._chunk_documents(parsed_documents, node_id, user_id, canvas_id)
            
            # Step 4: Generate embeddings and store
            chunks_created = await self._store_embeddings_with_supabase(chunks, node_id, user_id, canvas_id)
            
            processing_time = time.time() - start_time
            
            logger.info(f"Document processing completed: {chunks_created} chunks in {processing_time:.2f}s")
            
            return DocumentProcessResponse(
                success=True,
                node_id=node_id,
                chunks_created=chunks_created,
                pages_processed=len(parsed_documents),
                processing_time=processing_time,
                message="Document processed successfully"
            )
            
        except Exception as e:
            logger.error(f"Error processing document: {e}")
            # Update status to failed in database
            await self._update_processing_status(node_id, "failed", str(e))
            raise
    
    async def _download_file(self, file_url: str) -> bytes:
        """Download file from Supabase Storage"""
        try:
            async with httpx.AsyncClient() as client:
                response = await client.get(file_url)
                response.raise_for_status()
                return response.content
        except Exception as e:
            logger.error(f"Failed to download file: {e}")
            raise
    
    async def _parse_document(self, file_content: bytes, file_name: str, file_type: str) -> List[Document]:
        """Parse document using LlamaParse"""
        try:
            # Save file temporarily for LlamaParse
            import tempfile
            import os
            
            with tempfile.NamedTemporaryFile(delete=False, suffix=f".{file_name.split('.')[-1]}") as temp_file:
                temp_file.write(file_content)
                temp_path = temp_file.name
            
            try:
                # Parse with LlamaParse with timeout
                import asyncio
                logger.info(f"Starting LlamaParse for {file_name}...")
                
                # Set a 5-minute timeout for LlamaParse
                parsed_docs = await asyncio.wait_for(
                    self.llama_parser.aload_data(temp_path),
                    timeout=300  # 5 minutes timeout
                )
                
                # Convert to LlamaIndex Documents
                documents = []
                for i, doc in enumerate(parsed_docs):
                    llama_doc = Document(
                        text=doc.text,
                        metadata={
                            "file_name": file_name,
                            "file_type": file_type,
                            "page_number": i + 1,
                            "source": file_name
                        }
                    )
                    documents.append(llama_doc)
                
                logger.info(f"Parsed {len(documents)} pages from {file_name}")
                return documents
                
            except asyncio.TimeoutError:
                logger.error(f"LlamaParse timeout for {file_name} after 5 minutes")
                raise Exception(f"Document parsing timed out after 5 minutes. The document might be too large or complex.")
            finally:
                # Clean up temp file
                try:
                    os.unlink(temp_path)
                except:
                    pass  # Ignore cleanup errors
                
        except Exception as e:
            logger.error(f"Failed to parse document: {e}")
            raise
    
    async def _chunk_documents(
        self, 
        documents: List[Document], 
        node_id: str, 
        user_id: str, 
        canvas_id: str
    ) -> List[DocumentChunk]:
        """Chunk documents into smaller pieces"""
        try:
            chunks = []
            total_chunks = 0
            
            # First pass: count total chunks
            for doc in documents:
                doc_chunks = self.text_splitter.split_text(doc.text)
                total_chunks += len(doc_chunks)
            
            # Second pass: create chunks with metadata
            chunk_index = 0
            for doc in documents:
                doc_chunks = self.text_splitter.split_text(doc.text)
                
                for chunk_text in doc_chunks:
                    # Create content hash for deduplication
                    content_hash = hashlib.md5(chunk_text.encode()).hexdigest()
                    
                    chunk = DocumentChunk(
                        content=chunk_text,
                        metadata={
                            "file_name": doc.metadata.get("file_name"),
                            "file_type": doc.metadata.get("file_type"),
                            "source": doc.metadata.get("source"),
                            "node_id": node_id,
                            "user_id": user_id,
                            "canvas_id": canvas_id,
                            "content_hash": content_hash
                        },
                        page_number=doc.metadata.get("page_number"),
                        chunk_index=chunk_index,
                        total_chunks=total_chunks
                    )
                    chunks.append(chunk)
                    chunk_index += 1
            
            logger.info(f"Created {len(chunks)} chunks from {len(documents)} pages")
            return chunks
            
        except Exception as e:
            logger.error(f"Failed to chunk documents: {e}")
            raise
    
    async def _store_embeddings(
        self, 
        chunks: List[DocumentChunk], 
        node_id: str, 
        user_id: str, 
        canvas_id: str
    ) -> int:
        """Generate embeddings and store in pgvector"""
        try:
            # Update status to processing
            await self._update_processing_status(node_id, "processing")
            
            # Convert chunks to LlamaIndex Documents
            documents = []
            for chunk in chunks:
                doc = Document(
                    text=chunk.content,
                    metadata=chunk.metadata
                )
                documents.append(doc)
            
            # Create storage context
            storage_context = StorageContext.from_defaults(vector_store=self.vector_store)
            
            # Build index and store embeddings
            index = VectorStoreIndex.from_documents(
                documents,
                storage_context=storage_context,
                show_progress=True
            )
            
            # Update status to completed
            await self._update_processing_status(node_id, "completed")
            
            logger.info(f"Stored {len(chunks)} embeddings for node {node_id}")
            return len(chunks)
            
        except Exception as e:
            logger.error(f"Failed to store embeddings: {e}")
            await self._update_processing_status(node_id, "failed", str(e))
            raise
    
    async def _update_processing_status(self, node_id: str, status: str, error_message: str = None):
        """Update processing status in database"""
        try:
            # Update the canvas node status using Supabase
            update_data = {
                "node_data": {
                    "processingStatus": status,
                    "processingMessage": error_message or f"Status: {status}"
                }
            }
            
            result = self.supabase.table("canvas_nodes").update(update_data).eq("id", node_id).execute()
            
            logger.info(f"Updated processing status for node {node_id} to {status}")
                
        except Exception as e:
            logger.error(f"Failed to update processing status: {e}")
