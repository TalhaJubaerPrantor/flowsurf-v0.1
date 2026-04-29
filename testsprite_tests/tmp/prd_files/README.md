# Flowsurf - Visual Canvas Editor with Intelligent RAG

A modern visual canvas editor built with Next.js, React Flow, and Supabase. Create, edit, and collaborate on visual workflows with AI-powered document understanding, persistent file storage, and intelligent chat capabilities.

To start,

```npm run dev```

```npx inngest-cli@latest dev```

##  Docling Service (Advanced Document Processing)

FlowSurf now uses **Docling** as the primary document parser with LlamaParse as a fallback. Docling provides:

- **90%+ table extraction accuracy** (vs 60-70% with traditional parsers)
- **Built-in OCR** for scanned documents and images
- **Multi-format support**: PDF, DOCX, PPTX, XLSX, images
- **Formula recognition** for scientific papers
- **WCAG 2.1 AA accessibility** compliance
- **Open-source and faster** processing

### Quick Setup

```bash
# 1. Install dependencies
npm run docling:install

# 2. Install Tesseract (for OCR)
# macOS:
brew install tesseract

# Ubuntu/Debian:
sudo apt-get install tesseract-ocr

# 3. Start service (in a separate terminal)
npm run docling:start
```

Service starts on `http://localhost:8002`

### Testing Docling

```bash
# Run integration tests
npm run docling:test
```

### Configuration

Add to your `.env.local`:

```env
DOCLING_SERVICE_URL=http://localhost:8002
DOCLING_PRIMARY_PARSER=true
DOCLING_ENABLE_OCR=true
```

**See full documentation**: [`docs/DOCLING_INTEGRATION.md`](docs/DOCLING_INTEGRATION.md)

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    USER (profiles)                          │
│  ├─ email, full_name, avatar_url                           │
│  └─ Auth: Email/Password + Google OAuth                     │
└────────────┬────────────────────────────────────────────────┘
             │ user_id (1:N)
             ↓
┌─────────────────────────────────────────────────────────────┐
│                  CANVAS (canvases)                          │
│  ├─ title, content (JSONB)                                  │
│  ├─ created_at, updated_at                                  │
│  └─ Stores: { nodes: [], edges: [] }                       │
└────┬────────────────┬──────────────┬───────────────────────┘
     │ (1:N)          │ (1:N)        │ (1:N)
     ↓                ↓              ↓
┌────────────┐  ┌──────────────┐  ┌──────────────────────────┐
│   NODES    │  │    EDGES     │  │   STORAGE FILES          │
│────────────│  │──────────────│  │──────────────────────────│
│ canvas_    │  │ canvas_      │  │ canvas-files/            │
│ nodes      │  │ edges        │  │  └─{userId}/             │
│────────────│  │──────────────│  │     └─{canvasId}/        │
│ id         │  │ id           │  │        └─{nodeId}/       │
│ node_type  │  │ source_node  │  │           └─file.pdf     │
│ label      │  │ target_node  │  │                          │
│ position_x │  │ edge_type    │  │ RLS: userId-based access │
│ position_y │  │              │  │ Limit: 50MB per file     │
│ file_url   │  │              │  │                          │
│ file_name  │  │              │  │                          │
│ node_data  │  │              │  │                          │
└─────┬──────┘  └──────────────┘  └──────────────────────────┘
      │ (1:N)
      ↓
┌────────────────────────────────────────────────────────────┐
│           DOCUMENT EMBEDDINGS (RAG System)                 │
│────────────────────────────────────────────────────────────│
│ • Vector embeddings (pgvector)                             │
│ • Full-text search (tsvector + GIN index)                 │
│ • Hybrid search (semantic + keyword)                       │
│ • HNSW index for fast similarity search                    │
│ • Automatic chunking and embedding generation              │
│ • Intelligent retrieval with reranking                     │
└────────────────────────────────────────────────────────────┘

Data Flow:
1. User creates node → canvasId + userId stored in node.data
2. File uploaded → Supabase Storage at /{userId}/{canvasId}/{nodeId}/
3. Document processed → LlamaParse + chunking + embeddings
4. Canvas saved → Sync to canvas_nodes + canvas_edges tables
5. Chat query → Intelligent RAG retrieval + GPT-4 response
6. Canvas loaded → Parse JSONB, fetch files from Storage
```

## ✨ Features

### Core Features
- 🎨 **Visual Canvas Editor** - Drag & drop nodes, create connections
- 📁 **File Upload & Storage** - Upload PDFs, documents, images, and code files
- 🤖 **Intelligent AI Chat** - ChatGPT-like conversational AI with document context
- 🔍 **Smart Document Search** - Hybrid search combining semantic and keyword retrieval
- 📄 **Document Processing** - Automatic parsing, chunking, and vectorization
- 🔄 **Real-time Updates** - Live processing status and progress tracking
- 🗄️ **Relational Data Model** - Every node tracked with proper userId/canvasId relationships
- 💾 **Event Sourcing** - Efficient version control (98% storage savings!)

### AI & RAG Features
- 🧠 **Intelligent Query Understanding** - Automatically detects query types (summary, specific, comparison)
- 🎯 **Adaptive Retrieval** - Adjusts search strategy based on query intent
- 📚 **Multi-Document Support** - Chat across multiple connected documents
- 💬 **Conversation Memory** - Maintains context for natural follow-up questions
- ⚡ **Streaming Responses** - Real-time AI response generation
- 📊 **Source Citations** - References specific pages and chunks
- 🔄 **Background Processing** - Async document processing with Inngest
- 📄 **Advanced Document Parsing** - Docling for superior table extraction and OCR support

### UI/UX Features
- 🖼️ **Fullscreen Document Viewer** - Expand PDFs to full screen for reading
- 🗺️ **Visual Minimap** - Color-coded solid nodes for easy navigation
- 📱 **Responsive Design** - Mobile-first approach with full desktop support
- ⚙️ **Resizable Nodes** - Customize node sizes to fit your workflow
- 🎨 **Selection Indicators** - Visual feedback for selected nodes
- 📜 **Smooth Scrolling** - Optimized chat and document scrolling
- 🚫 **Smart Zoom Control** - Prevents unwanted zoom in chat areas

### Security & Performance
- 🔐 **Secure Authentication** - Email/password and Google OAuth
- 🔒 **Row Level Security** - Database-level access control
- 🚀 **Optimized Performance** - HNSW indexing for fast vector search
- 📦 **Efficient Storage** - Event sourcing reduces database size by 98%
- ⚡ **Fast Embeddings** - Batch processing with caching

## 🛠️ Tech Stack

### Frontend
- **Framework**: Next.js 15, React 19, TypeScript
- **Styling**: Tailwind CSS (mobile-first approach)
- **Canvas**: React Flow
- **PDF Rendering**: PDF.js
- **Code Highlighting**: React Syntax Highlighter

### Backend & Database
- **Backend**: Supabase (PostgreSQL, Auth, Storage)
- **Vector Database**: pgvector with HNSW indexing
- **Full-Text Search**: PostgreSQL tsvector with GIN index
- **Background Jobs**: Inngest for async processing
- **Database**: Direct SQL migrations (no ORM)

### AI & ML
- **LLM**: OpenAI GPT-4
- **Embeddings**: OpenAI text-embedding-3-small
- **Document Parsing**: Docling (primary) + LlamaParse (fallback)
- **OCR**: Tesseract via Docling
- **Chunking**: LlamaIndex SentenceSplitter (semantic chunking)
- **Reranking**: Cohere rerank (optional)
- **RAG Framework**: Custom intelligent RAG system

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- npm/yarn/pnpm
- Python 3.9+ (for Docling service)
- Supabase account
- OpenAI API key (for AI features)
- LlamaParse API key (for document processing fallback)
- Tesseract OCR (optional, for scanned documents)

### 1. Clone Repository

```bash
git clone <your-repo-url>
cd flow-main
npm install
```

### 2. Environment Setup

Copy the environment template:

```bash
cp env.example .env.local
```

Edit `.env.local` with your credentials:

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# OpenAI Configuration (Required for AI features)
OPENAI_API_KEY=your_openai_api_key

# LlamaParse Configuration (Required for document processing)
LLAMA_CLOUD_API_KEY=your_llamaparse_api_key

# Inngest Configuration (Optional - for background processing)
INNGEST_EVENT_KEY=your_inngest_event_key
INNGEST_SIGNING_KEY=your_inngest_signing_key

# Application URL
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Optional: Cohere for Reranking
COHERE_API_KEY=your_cohere_api_key

# Google OAuth (Optional)
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret

# LightRAG Service (Knowledge Graph RAG)
LIGHTRAG_SERVICE_URL=http://localhost:8002

# Docling Service (Advanced Document Processing)
DOCLING_SERVICE_URL=http://localhost:8003
DOCLING_PRIMARY_PARSER=true
DOCLING_ENABLE_OCR=true
```

### 3. Database Setup

Run the SQL migrations in your Supabase dashboard in order:

1. Open https://app.supabase.com
2. Select your project
3. Go to SQL Editor
4. Run each migration file in `/database/migrations/` sequentially (001 → 012)

**Detailed instructions:** See `/database/README.md`

### 4. Start Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## 📁 Project Structure

```
├── app/                     # Next.js App Router
│   ├── api/                # API routes
│   │   ├── chat/          # AI chat streaming endpoint
│   │   ├── process-document/ # Document processing
│   │   └── connected-files/ # File connections
│   ├── auth/               # Authentication pages
│   ├── canvas/             # Canvas dashboard and editor
│   └── page.tsx            # Landing page
├── components/             # React components
│   ├── CanvasEditor.tsx    # Main canvas editor
│   └── CustomNodes.tsx     # Chat & File nodes
├── lib/
│   ├── actions/            # Server actions
│   │   ├── document-processing.ts # Document processing
│   │   └── file-storage.ts # File upload handling
│   ├── services/           # Business logic
│   │   ├── intelligent-rag-service.ts # AI RAG system
│   │   ├── document-processor.ts # Document parsing
│   │   └── reranker.ts    # Search result reranking
│   ├── inngest/            # Background job definitions
│   └── supabase/           # Supabase client configuration
├── database/               # SQL migrations
│   ├── migrations/         # Sequential migration files (001-012)
│   ├── README.md           # Database setup guide
│   └── MIGRATION_STATUS.md # Migration tracking
├── docs/                   # Documentation
│   ├── EVENT_SOURCING_GUIDE.md
│   ├── NODE_DATA_STRUCTURE.md
│   └── RAG_SYSTEM.md      # RAG architecture (to be created)
└── public/                 # Static assets
```

## 🗄️ Database Architecture

### Tables

- **profiles** - User profiles extending auth.users
- **canvases** - Canvas projects with JSONB content
- **canvas_nodes** - Individual nodes with metadata
- **canvas_edges** - Connections between nodes
- **canvas_events** - Event sourcing for history (⭐ Recommended)
- **canvas_history** - Legacy full-state history
- **document_embeddings** - Vector embeddings for RAG
- **conversation_memory** - Chat history tracking

### Vector Search

- **pgvector extension** - PostgreSQL vector similarity search
- **HNSW index** - Fast approximate nearest neighbor search
- **Hybrid search** - Combines semantic (vector) and keyword (full-text) search
- **Automatic indexing** - Documents are automatically chunked and embedded

### Performance Features

- **HNSW indexing** - Sub-millisecond vector search
- **GIN indexing** - Fast full-text keyword search
- **Batch processing** - Efficient embedding generation
- **Query caching** - Reduced latency for repeated queries

## 🤖 AI & RAG System

### Intelligent Query Understanding

The system automatically detects query types and adapts its behavior:

- **Summary queries** → Retrieves comprehensive chunks
- **Specific questions** → Focused chunk retrieval
- **Comparisons** → Multi-document analysis
- **Follow-up questions** → Uses conversation memory
- **General questions** → Leverages GPT-4's knowledge

### Document Processing Pipeline

1. **Upload** → File stored in Supabase Storage
2. **Parse** → LlamaParse extracts structured content
3. **Chunk** → Semantic chunking with sentence boundaries
4. **Embed** → OpenAI embeddings generated
5. **Store** → Vectors stored in PostgreSQL with pgvector
6. **Index** → HNSW + GIN indexes for fast search

### Hybrid Search

Combines two search approaches for better results:

- **Semantic Search** (70%) → Vector similarity with embeddings
- **Keyword Search** (30%) → Full-text search with tsvector
- **Reranking** → Optional Cohere reranking for top results

## 💻 Development Commands

```bash
npm run dev        # Start development server
npm run build      # Build for production
npm run start      # Start production server
npm run lint       # Run ESLint
```

## 🔒 Security

- **Row Level Security (RLS)** - Users can only access their own data
- **Server-side validation** - All mutations through server actions
- **Secure file uploads** - Files stored with proper RLS policies
- **OAuth integration** - Secure authentication with Google
- **API key protection** - Environment variables for sensitive keys
- **Service role isolation** - Separate client for admin operations

## 🚀 Deployment

### Vercel (Recommended)

1. Connect your repository to Vercel
2. Add all environment variables from `.env.local`
3. Deploy automatically on push
4. Ensure all migrations are applied to production database

### Environment Variables Checklist

- [ ] NEXT_PUBLIC_SUPABASE_URL
- [ ] NEXT_PUBLIC_SUPABASE_ANON_KEY
- [ ] SUPABASE_SERVICE_ROLE_KEY
- [ ] OPENAI_API_KEY
- [ ] LLAMA_CLOUD_API_KEY
- [ ] NEXT_PUBLIC_APP_URL
- [ ] INNGEST_EVENT_KEY (optional)
- [ ] INNGEST_SIGNING_KEY (optional)
- [ ] COHERE_API_KEY (optional)

## 📖 Documentation

- [Database Setup Guide](/database/README.md) - SQL migrations and schema
- [Migration Status](/database/MIGRATION_STATUS.md) - Applied migrations tracking
- [Event Sourcing Guide](/docs/EVENT_SOURCING_GUIDE.md) - Efficient history tracking
- [Node Data Structure](/docs/NODE_DATA_STRUCTURE.md) - Node architecture
- [Supabase Docs](https://supabase.com/docs) - External documentation
- [OpenAI API Docs](https://platform.openai.com/docs) - AI capabilities

## 🎯 Key Features Explained

### Intelligent RAG System

Instead of simple keyword matching, our RAG system:

- **Understands intent** - Detects what kind of answer you need
- **Adapts retrieval** - Changes search strategy based on query type
- **Maintains context** - Remembers conversation for natural follow-ups
- **Multi-document** - Can analyze across multiple connected files
- **Source transparency** - Shows which pages information came from

### Mobile-First Design

Every component is built with mobile in mind:

- Base styles for mobile (320px+)
- Responsive breakpoints (sm, md, lg, xl, 2xl)
- Touch-optimized interactions (44px minimum touch targets)
- Smooth scrolling on all devices
- Progressive enhancement for larger screens

### Document Processing

- **Automatic parsing** - Extracts text from PDFs, Word docs, etc.
- **Semantic chunking** - Respects sentence and paragraph boundaries
- **Progress tracking** - Real-time status updates
- **Batch processing** - First chunks available in seconds
- **Error handling** - Graceful fallbacks and retry logic

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Make your changes following the mobile-first approach
4. Add comprehensive comments explaining WHY, not just WHAT
5. Test thoroughly on multiple screen sizes
6. Submit a pull request

## 📝 License

[Your License Here]

## 🆘 Support

- Review documentation in `/database/` and `/docs/`
- Check Supabase dashboard for database issues
- Verify environment variables are set correctly
- Check OpenAI API usage and quotas
- Create an issue for bugs
- Contact project lead for access/setup

## 🔄 Recent Updates

### October 2025
- ✅ Added intelligent RAG system with GPT-4
- ✅ Implemented hybrid search (semantic + keyword)
- ✅ Added conversation memory tracking
- ✅ Fullscreen document viewer
- ✅ Minimap solid node visualization
- ✅ Resizable nodes (chat and file)
- ✅ Optimized document processing pipeline
- ✅ Added comprehensive error handling
- ✅ Mobile-first UI improvements

---

**Note:** We use **direct SQL migrations** through Supabase (no ORM). All database changes are in `/database/migrations/`.
