# Flowsurf RAG Backend

FastAPI backend for document processing and RAG (Retrieval-Augmented Generation) system.

## Features

- **Document Processing**: Parse PDFs, Word docs, and text files with LlamaParse
- **Vector Embeddings**: Generate embeddings with OpenAI text-embedding-3-small
- **Vector Storage**: Store and search vectors in Supabase pgvector
- **RAG Queries**: Answer questions using context from connected documents
- **Streaming Responses**: Real-time chat responses via Server-Sent Events

## Setup

### 1. Install Dependencies

```bash
cd backend
pip install -r requirements.txt
```

### 2. Environment Variables

Copy `env.example` to `.env` and fill in your values:

```bash
cp env.example .env
```

Required environment variables:

```env
# OpenAI Configuration
OPENAI_API_KEY=your_openai_api_key_here

# Supabase Configuration
SUPABASE_URL=your_supabase_project_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

# Database Connection (for direct pgvector access)
DATABASE_URL=postgresql://postgres:[password]@db.[project].supabase.co:5432/postgres

# LlamaParse Configuration
LLAMA_CLOUD_API_KEY=your_llama_parse_api_key_here

# Server Configuration
HOST=0.0.0.0
PORT=8000
DEBUG=true

# CORS Configuration
ALLOWED_ORIGINS=http://localhost:3000,https://your-domain.vercel.app

# Logging
LOG_LEVEL=INFO
```

### 3. Get API Keys

#### OpenAI API Key
1. Go to [OpenAI Platform](https://platform.openai.com/api-keys)
2. Create a new API key
3. Add to `OPENAI_API_KEY`

#### LlamaParse API Key
1. Go to [LlamaIndex Cloud](https://cloud.llamaindex.ai/)
2. Sign up and get your API key
3. Add to `LLAMA_CLOUD_API_KEY`

#### Supabase Configuration
1. Go to your [Supabase Dashboard](https://supabase.com/dashboard)
2. Get your project URL and API keys
3. Get your database connection string from Settings > Database

### 4. Run the Server

```bash
# Development
uvicorn main:app --reload --host 0.0.0.0 --port 8000

# Production
uvicorn main:app --host 0.0.0.0 --port 8000
```

The API will be available at `http://localhost:8000`

## API Endpoints

### Health Check
```
GET /health
```

### Process Document
```
POST /api/process-document
```

Process a document and generate embeddings.

**Request:**
```json
{
  "node_id": "string",
  "file_url": "string",
  "file_name": "string", 
  "file_type": "string",
  "user_id": "string",
  "canvas_id": "string"
}
```

**Response:**
```json
{
  "success": true,
  "node_id": "string",
  "chunks_created": 150,
  "pages_processed": 25,
  "processing_time": 45.2,
  "message": "Document processed successfully"
}
```

### RAG Query (Streaming)
```
POST /api/query
```

Query documents with context and stream response.

**Request:**
```json
{
  "query": "What are the main findings?",
  "chat_node_id": "string",
  "user_id": "string", 
  "canvas_id": "string",
  "connected_file_ids": ["file1", "file2"]
}
```

**Response:** Server-Sent Events stream

### Document Status
```
GET /api/document-status/{node_id}?user_id={user_id}
```

Get processing status of a document.

### Connected Files
```
GET /api/connected-files/{chat_node_id}?user_id={user_id}&canvas_id={canvas_id}
```

Get files connected to a chat node.

## Architecture

```
Next.js Frontend
  ↓ HTTP/SSE
FastAPI Backend
  ↓
LlamaParse (Document Parsing)
  ↓
LlamaIndex (Chunking + Embeddings)
  ↓
OpenAI (Embeddings + Chat)
  ↓
Supabase pgvector (Vector Storage)
```

## Development

### Project Structure

```
backend/
├── main.py                 # FastAPI app entry point
├── requirements.txt        # Python dependencies
├── env.example            # Environment variables template
├── app/
│   ├── core/
│   │   ├── config.py      # Configuration settings
│   │   └── database.py    # Database connection
│   ├── models/
│   │   └── schemas.py     # Pydantic models
│   └── services/
│       ├── document_processor.py  # Document processing
│       └── rag_service.py         # RAG queries
└── README.md
```

### Adding New Features

1. **New Document Types**: Update `DocumentProcessor._parse_document()`
2. **New Embedding Models**: Update `Settings.EMBEDDING_MODEL`
3. **New Chat Models**: Update `Settings.CHAT_MODEL`
4. **Custom Retrieval**: Modify `RAGService._retrieve_relevant_chunks()`

### Testing

```bash
# Test health endpoint
curl http://localhost:8000/health

# Test document processing
curl -X POST http://localhost:8000/api/process-document \
  -H "Content-Type: application/json" \
  -d '{"node_id": "test", "file_url": "...", ...}'
```

## Deployment

### Docker

```dockerfile
FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .
EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### Environment Variables for Production

Make sure to set these in your deployment environment:

- `OPENAI_API_KEY`
- `LLAMA_CLOUD_API_KEY` 
- `DATABASE_URL`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGINS` (your production domain)

## Troubleshooting

### Common Issues

1. **Database Connection Failed**
   - Check `DATABASE_URL` format
   - Ensure Supabase project is active
   - Verify network access

2. **OpenAI API Errors**
   - Check API key validity
   - Verify billing/usage limits
   - Check rate limits

3. **LlamaParse Errors**
   - Verify API key
   - Check file format support
   - Monitor usage limits

4. **Vector Search Issues**
   - Ensure pgvector extension is enabled
   - Check HNSW index creation
   - Verify embedding dimensions (1536 for OpenAI)

### Logs

The application logs to stdout. Check logs for detailed error information:

```bash
# View logs
tail -f logs/app.log

# Or with uvicorn
uvicorn main:app --log-level debug
```
