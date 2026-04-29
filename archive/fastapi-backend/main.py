"""
FastAPI Backend for Flowsurf RAG System

This service handles:
- Document processing with LlamaParse + LlamaIndex
- Vector embeddings generation and storage
- RAG queries with context from connected nodes
- Streaming responses for chat interactions

Dependencies: LlamaParse, LlamaIndex, OpenAI, Supabase pgvector
"""

from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import asyncio
import json
import logging
from contextlib import asynccontextmanager

from app.core.config import settings
from app.core.database import db_manager
from app.services.document_processor import DocumentProcessor
from app.services.rag_service import RAGService
from app.models.schemas import (
    DocumentProcessRequest,
    DocumentProcessResponse,
    ChatQueryRequest,
    ChatQueryResponse,
    HealthResponse
)

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Global services
document_processor: Optional[DocumentProcessor] = None
rag_service: Optional[RAGService] = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize services on startup"""
    logger.info("FastAPI server starting...")
    
    # Initialize services on startup for better performance
    global document_processor, rag_service
    
    try:
        logger.info("Initializing document processor...")
        document_processor = DocumentProcessor()
        await document_processor.initialize()
        logger.info("Document processor initialized successfully")
        
        logger.info("Initializing RAG service...")
        rag_service = RAGService()
        await rag_service.initialize()
        logger.info("RAG service initialized successfully")
        
    except Exception as e:
        logger.error(f"Failed to initialize services: {e}")
        # Continue startup even if services fail to initialize
    
    yield
    
    # Cleanup on shutdown
    logger.info("Shutting down RAG services...")
    if db_manager.pool:
        await db_manager.close()

# Create FastAPI app
app = FastAPI(
    title="Flowsurf RAG API",
    description="AI-powered document processing and retrieval system",
    version="1.0.0",
    lifespan=lifespan
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Dependency to get services (pre-initialized)
async def get_document_processor() -> DocumentProcessor:
    global document_processor
    if document_processor is None:
        raise HTTPException(status_code=503, detail="Document processor not initialized")
    return document_processor

async def get_rag_service() -> RAGService:
    global rag_service
    if rag_service is None:
        raise HTTPException(status_code=503, detail="RAG service not initialized")
    return rag_service

# Health check endpoint
@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint"""
    return HealthResponse(
        status="healthy",
        message="Flowsurf RAG API is running",
        services={
            "document_processor": document_processor is not None,
            "rag_service": rag_service is not None,
            "database": True  # TODO: Add actual DB health check
        }
    )

# Document processing endpoint
@app.post("/api/process-document", response_model=DocumentProcessResponse)
async def process_document(
    request: DocumentProcessRequest,
    processor: DocumentProcessor = Depends(get_document_processor)
):
    """
    Process a document (PDF, DOC, etc.) and generate embeddings
    
    This endpoint:
    1. Downloads the file from Supabase Storage
    2. Parses it with LlamaParse (handles complex layouts)
    3. Chunks the content with LlamaIndex
    4. Generates embeddings with OpenAI
    5. Stores vectors in Supabase pgvector
    """
    try:
        logger.info(f"Processing document for node {request.node_id}")
        
        result = await processor.process_document(
            node_id=request.node_id,
            file_url=request.file_url,
            file_name=request.file_name,
            file_type=request.file_type,
            user_id=request.user_id,
            canvas_id=request.canvas_id
        )
        
        return DocumentProcessResponse(
            success=True,
            node_id=request.node_id,
            chunks_created=result.chunks_created,
            pages_processed=result.pages_processed,
            processing_time=result.processing_time,
            message="Document processed successfully"
        )
        
    except Exception as e:
        logger.error(f"Error processing document: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to process document: {str(e)}"
        )

# RAG query endpoint with streaming
@app.post("/api/query")
async def query_rag(
    request: ChatQueryRequest,
    rag: RAGService = Depends(get_rag_service)
):
    """
    Query the RAG system with context from connected nodes
    
    This endpoint:
    1. Gets connected file nodes from the chat node
    2. Retrieves relevant chunks from pgvector
    3. Generates response with GPT-4
    4. Streams the response in real-time
    """
    try:
        logger.info(f"Processing RAG query for chat node {request.chat_node_id}")
        
        # Create async generator for streaming
        async def generate_response():
            try:
                async for chunk in rag.query_with_context(
                    query=request.query,
                    chat_node_id=request.chat_node_id,
                    user_id=request.user_id,
                    canvas_id=request.canvas_id,
                    connected_file_ids=request.connected_file_ids
                ):
                    # Convert Pydantic model to dict for JSON serialization
                    chunk_dict = chunk.model_dump() if hasattr(chunk, 'model_dump') else chunk.dict()
                    # Format as Server-Sent Events
                    yield f"data: {json.dumps(chunk_dict)}\n\n"
                    
            except Exception as e:
                logger.error(f"Error in RAG query: {str(e)}")
                error_chunk = {
                    "type": "error",
                    "content": f"Error processing query: {str(e)}"
                }
                yield f"data: {json.dumps(error_chunk)}\n\n"
        
        return StreamingResponse(
            generate_response(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Headers": "*",
            }
        )
        
    except Exception as e:
        logger.error(f"Error in RAG query endpoint: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to process query: {str(e)}"
        )

# Get document status endpoint
@app.get("/api/document-status/{node_id}")
async def get_document_status(
    node_id: str,
    user_id: str,
    rag: RAGService = Depends(get_rag_service)
):
    """Get the processing status of a document"""
    try:
        status = await rag.get_document_status(node_id, user_id)
        return status
    except Exception as e:
        logger.error(f"Error getting document status: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to get document status: {str(e)}"
        )

# Get connected files endpoint
@app.get("/api/connected-files/{chat_node_id}")
async def get_connected_files(
    chat_node_id: str,
    user_id: str,
    canvas_id: str,
    rag: RAGService = Depends(get_rag_service)
):
    """Get files connected to a chat node via edges"""
    try:
        files = await rag.get_connected_files(chat_node_id, user_id, canvas_id)
        return {"connected_files": files}
    except Exception as e:
        logger.error(f"Error getting connected files: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to get connected files: {str(e)}"
        )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.DEBUG,
        log_level=settings.LOG_LEVEL.lower()
    )
