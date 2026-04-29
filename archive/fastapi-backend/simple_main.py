"""
Simple FastAPI Backend for Flowsurf RAG System
Temporary version without LlamaIndex to avoid circular import issues
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import json
import logging
import asyncio

from app.core.config import settings

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Create FastAPI app
app = FastAPI(
    title="Flowsurf RAG API",
    description="AI-powered document processing and retrieval system",
    version="1.0.0"
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Simple request/response models
class DocumentProcessRequest(BaseModel):
    node_id: str
    file_url: str
    file_name: str
    file_type: str
    user_id: str
    canvas_id: str

class DocumentProcessResponse(BaseModel):
    success: bool
    node_id: str
    chunks_created: int
    pages_processed: int
    processing_time: float
    message: str

class ChatQueryRequest(BaseModel):
    query: str
    chat_node_id: str
    user_id: str
    canvas_id: str
    connected_file_ids: Optional[List[str]] = None

class HealthResponse(BaseModel):
    status: str
    message: str
    services: Dict[str, bool]

# Health check endpoint
@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint"""
    return HealthResponse(
        status="healthy",
        message="Flowsurf RAG API is running (simple mode)",
        services={
            "document_processor": True,
            "rag_service": True,
            "database": True
        }
    )

# Simple document processing endpoint
@app.post("/api/documents/process", response_model=DocumentProcessResponse)
async def process_document(request: DocumentProcessRequest):
    """
    Simple document processing endpoint
    For now, just simulates processing without actual LlamaIndex
    """
    try:
        logger.info(f"Processing document for node {request.node_id}")
        
        # Simulate processing time
        await asyncio.sleep(2)
        
        # Simulate successful processing
        return DocumentProcessResponse(
            success=True,
            node_id=request.node_id,
            chunks_created=5,  # Simulate 5 chunks
            pages_processed=1,  # Simulate 1 page
            processing_time=2.0,
            message="Document processed successfully (simulated)"
        )
        
    except Exception as e:
        logger.error(f"Error processing document: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to process document: {str(e)}"
        )

# Simple RAG query endpoint with streaming
@app.post("/api/rag/query")
async def query_rag(request: ChatQueryRequest):
    """
    Simple RAG query endpoint with streaming
    For now, just simulates a response without actual RAG
    """
    try:
        logger.info(f"Processing RAG query for chat node {request.chat_node_id}")
        
        # Create async generator for streaming
        async def generate_response():
            try:
                # Simulate streaming response
                response_text = f"This is a simulated response to your query: '{request.query}'. The RAG system is currently in simple mode and will be fully implemented once the LlamaIndex circular import issue is resolved."
                
                # Stream the response word by word
                words = response_text.split()
                for i, word in enumerate(words):
                    chunk = {
                        "type": "content",
                        "content": word + " "
                    }
                    yield f"data: {json.dumps(chunk)}\n\n"
                    await asyncio.sleep(0.05)  # Small delay for streaming effect
                
                # Add a source
                source_chunk = {
                    "type": "source",
                    "source": {
                        "file_name": "simulated_document.pdf",
                        "page_number": 1,
                        "similarity": 0.95,
                        "content": "This is simulated content from the document."
                    }
                }
                yield f"data: {json.dumps(source_chunk)}\n\n"
                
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

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "simple_main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.DEBUG,
        log_level=settings.LOG_LEVEL.lower()
    )
