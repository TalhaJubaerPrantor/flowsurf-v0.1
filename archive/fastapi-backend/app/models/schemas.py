"""
Pydantic schemas for API requests and responses
"""

from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime

# Request Models

class DocumentProcessRequest(BaseModel):
    """Request to process a document"""
    node_id: str = Field(..., description="Canvas node ID")
    file_url: str = Field(..., description="URL of the file in Supabase Storage")
    file_name: str = Field(..., description="Original filename")
    file_type: str = Field(..., description="MIME type of the file")
    user_id: str = Field(..., description="User ID")
    canvas_id: str = Field(..., description="Canvas ID")

class ChatQueryRequest(BaseModel):
    """Request for RAG query"""
    query: str = Field(..., description="User's question")
    chat_node_id: str = Field(..., description="Chat node ID")
    user_id: str = Field(..., description="User ID")
    canvas_id: str = Field(..., description="Canvas ID")
    connected_file_ids: Optional[List[str]] = Field(
        default=None, 
        description="List of connected file node IDs"
    )

# Response Models

class DocumentProcessResponse(BaseModel):
    """Response from document processing"""
    success: bool
    node_id: str
    chunks_created: int
    pages_processed: int
    processing_time: float
    message: str

class ChatQueryResponse(BaseModel):
    """Response from RAG query (for non-streaming)"""
    response: str
    sources: List[Dict[str, Any]]
    processing_time: float

class HealthResponse(BaseModel):
    """Health check response"""
    status: str
    message: str
    services: Dict[str, bool]

class DocumentStatusResponse(BaseModel):
    """Document processing status"""
    node_id: str
    status: str  # pending, processing, completed, failed
    chunks_created: int
    pages_processed: int
    error_message: Optional[str] = None
    last_updated: datetime

class ConnectedFileResponse(BaseModel):
    """Connected file information"""
    node_id: str
    file_name: str
    file_type: str
    status: str
    chunks_created: int
    pages_processed: int

# Streaming Response Models

class StreamChunk(BaseModel):
    """Individual chunk in streaming response"""
    type: str  # "content", "source", "done", "error"
    content: Optional[str] = None
    source: Optional[Dict[str, Any]] = None
    metadata: Optional[Dict[str, Any]] = None

# Internal Models

class DocumentChunk(BaseModel):
    """Internal representation of a document chunk"""
    content: str
    metadata: Dict[str, Any]
    page_number: Optional[int] = None
    chunk_index: int
    total_chunks: int

class RetrievalResult(BaseModel):
    """Result from vector similarity search"""
    id: str
    node_id: str
    content: str
    metadata: Dict[str, Any]
    page_number: Optional[int]
    chunk_index: int
    similarity: float
