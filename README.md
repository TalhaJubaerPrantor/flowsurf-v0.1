# FlowSurf - Visual Canvas Editor with AI-Powered Document Understanding

A modern visual canvas editor built with Next.js, React Flow, and Supabase. Upload documents, build knowledge graphs, and chat with your PDFs using intelligent RAG.

## 🚀 Quick Start

### Prerequisites

- **Node.js 18+**
- **Docker Desktop** (for backend services)
- Supabase account
- OpenAI API key

### 1. Clone & Install

```bash
git clone <your-repo-url>
cd flowsurf-v0.1
pnpm install
```

### 2. Environment Setup

Copy the example environment file:

```bash
cp env.example .env.local
```

Edit `.env.local` with your credentials:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# OpenAI (Required)
OPENAI_API_KEY=your_openai_key

# Backend Services (Local Docker)
KREUZBERG_URL=http://localhost:8003
LIGHTRAG_URL=http://localhost:8002

# Chunking Strategy (optional)
CHUNKING_STRATEGY=10_pages  # Options: fixed, page, 10_pages
```

### 3. Start Backend Services (Docker)

```powershell
# From project root:
cd gcp
docker compose up -d --build
```

This starts:
| Service | Port | Description |
|---------|------|-------------|
| **Kreuzberg** | 8003 | PDF extraction with OCR |
| **LightRAG** | 8002 | Knowledge graph + RAG |

### 4. Start Frontend

```bash
pnpm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## 🐳 Docker Commands Cheatsheet

```powershell
# Start all services
cd gcp
docker compose up -d --build

# View logs (all services)
docker compose logs -f

# View specific service logs
docker compose logs -f kreuzberg
docker compose logs -f lightrag

# Restart a service (after code changes)
docker compose restart kreuzberg

# Rebuild a service (after requirements.txt changes)
docker compose build kreuzberg --no-cache
docker compose up -d

# Stop all services
docker compose down

# Stop and remove volumes (full reset)
docker compose down -v
```

---

## 🧪 Testing Backend Services

### Health Checks

```bash
# Kreuzberg (Document Extraction)
curl http://localhost:8003/health

# LightRAG (Knowledge Graph)
curl http://localhost:8002/health
```

### Test Document Extraction

```powershell
# Upload a PDF via URL
curl -X POST "http://localhost:8003/extract" `
  -H "Content-Type: application/x-www-form-urlencoded" `
  -d "file_url=https://example.com/sample.pdf&enable_chunking=true&chunking_strategy=page"
```

### Test LightRAG Query

```powershell
# Query the knowledge graph
curl -X POST "http://localhost:8002/query" `
  -H "Content-Type: application/json" `
  -d '{"query": "What is this document about?", "mode": "mix"}'
```


---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      Next.js Frontend                        │
│                    (localhost:3000)                          │
└───────────┬───────────────────────────────┬─────────────────┘
            │                               │
            ▼                               ▼
┌───────────────────────┐       ┌───────────────────────────┐
│     Kreuzberg         │       │        LightRAG           │
│   (localhost:8003)    │       │     (localhost:8002)      │
│                       │       │                           │
│ • PDF extraction      │       │ • Knowledge graph         │
│ • OCR support         │       │ • Entity extraction       │
│ • Per-page chunking   │       │ • Vector search (pgvector)│
│ • Table extraction    │       │ • Hybrid retrieval        │
└───────────────────────┘       └───────────────────────────┘
                                            │
                                            ▼
                                ┌───────────────────────────┐
                                │      Supabase             │
                                │                           │
                                │ • PostgreSQL + pgvector   │
                                │ • Document storage        │
                                │ • User authentication     │
                                └───────────────────────────┘
```

---

## 📁 Project Structure

```
flowsurf-v0.1/
├── app/                    # Next.js App Router
│   ├── api/               # API routes
│   │   ├── chat/stream/   # AI chat streaming
│   │   └── process-document/
│   ├── canvas/            # Canvas editor pages
│   └── auth/              # Authentication
├── components/            # React components
│   ├── CanvasEditor.tsx   # Main canvas
│   └── CustomNodes.tsx    # Chat & PDF nodes
├── lib/
│   ├── services/          # Business logic
│   │   ├── kreuzberg-client.ts    # Document extraction client
│   │   ├── lightrag-client.ts     # RAG client
│   │   └── document-processor-lightrag.ts
│   └── supabase/          # Supabase clients
├── gcp/                   # 🐳 Backend Services
│   ├── docker-compose.yml # Docker orchestration
│   ├── kreuzberg/         # PDF extraction service
│   │   ├── main.py
│   │   ├── Dockerfile
│   │   └── requirements.txt
│   ├── lightrag/          # Knowledge graph service
│   │   ├── main.py
│   │   ├── Dockerfile
│   │   └── requirements.txt
│   └── run_local_services.ps1
└── database/              # SQL migrations
```

---

## ⚙️ Configuration Options

### Chunking Strategies

Set `CHUNKING_STRATEGY` in `.env.local`:

| Strategy | Description |
|----------|-------------|
| `fixed` | Fixed 512-char chunks with 50-char overlap |
| `page` | 1 chunk per PDF page |
| `10_pages` | 1 chunk per 10 pages (recommended for large PDFs) |

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `OPENAI_API_KEY` | ✅ | OpenAI API key |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Service role key |
| `KREUZBERG_URL` | ✅ | Kreuzberg service URL |
| `LIGHTRAG_URL` | ✅ | LightRAG service URL |
| `COHERE_API_KEY` | ❌ | Optional: Reranking |
| `NEO4J_URI` | ❌ | Optional: Knowledge graph persistence |

---

## 🔧 Troubleshooting

### Docker Issues

**"Cannot connect to Docker daemon"**
→ Start Docker Desktop and wait for it to fully initialize

**Service not responding after code changes**
→ Rebuild the container:
```bash
docker compose build <service> --no-cache
docker compose up -d
```

### Backend Service Issues

**Check logs:**
```bash
docker compose logs -f kreuzberg
docker compose logs -f lightrag
```

**Reset everything:**
```bash
docker compose down -v
docker compose up -d --build
```

---

## 📖 Development Commands

```bash
# Frontend
pnpm run dev          # Start development server
pnpm run build        # Production build
pnpm run lint         # ESLint

# Backend (from gcp/ directory)
docker compose up -d  # Start services
docker compose logs   # View logs
docker compose down   # Stop services
```

---


# flowsurf-v0.1
# flowsurf-v0.1
