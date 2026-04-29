# Database Setup

This folder contains all SQL migrations for the Flowsurf application with intelligent RAG capabilities. We use **Supabase directly** with SQL migrations (no ORM).

## 📁 Folder Structure

```
database/
├── migrations/           # Sequential migration files
│   ├── 001_initial_schema.sql
│   ├── 002_row_level_security.sql
│   ├── 003_triggers_and_functions.sql
│   ├── 004_permissions.sql
│   ├── 005_storage_setup.sql
│   ├── 006_canvas_nodes_table.sql
│   ├── 007_pgvector_setup.sql
│   ├── 008_hnsw_index.sql
│   ├── 009_full_text_search.sql
│   ├── 010_fix_hybrid_search_types.sql
│   ├── 011_cleanup_and_retry.sql
│   └── 012_conversation_memory.sql
├── MIGRATION_STATUS.md   # Current migration status
└── README.md            # This file

Note: All migrations have been applied via Supabase MCP.
      Run them in order for new environments.
```

## 🚀 Quick Setup

### For New Developers

1. **Get Supabase Credentials**
   - Get your project URL and keys from project lead
   - Add to `.env.local` file

2. **Enable pgvector Extension**
   - In Supabase Dashboard → Database → Extensions
   - Enable "vector" extension

3. **Run Migrations**
   - Open your Supabase Dashboard
   - Go to SQL Editor
   - Run each migration file in order (001 → 012):
     ```
     001_initial_schema.sql            → Creates all tables
     002_row_level_security.sql        → Adds security policies
     003_triggers_and_functions.sql    → Adds automation
     004_permissions.sql               → Sets permissions
     005_storage_setup.sql             → Configures file storage
     006_canvas_nodes_table.sql        → Adds canvas nodes
     007_pgvector_setup.sql            → Enables vector search
     008_hnsw_index.sql                → Optimizes vector queries
     009_full_text_search.sql          → Enables keyword search
     010_fix_hybrid_search_types.sql   → Fixes type issues
     011_cleanup_and_retry.sql         → Cleanup utilities
     012_conversation_memory.sql       → Chat history tracking
     ```

4. **Verify Setup**
   - Check Tables tab to see all tables created
   - Verify pgvector extension is enabled
   - Check that RLS is enabled on tables
   - Test the application

## 📋 Migration Files

### 001_initial_schema.sql
**Creates all core tables:**
- `profiles` - User profiles extending auth.users
- `canvases` - Canvas projects
- `canvas_files` - File uploads for nodes (deprecated - now using Supabase Storage)
- `canvas_events` - Event sourcing for history (98% storage savings!)
- `canvas_history` - Legacy full-state history

**Also creates indexes for performance**

### 002_row_level_security.sql
**Enables Row Level Security (RLS):**
- Users can only access their own data
- Prevents unauthorized access
- Required for production security

### 003_triggers_and_functions.sql
**Adds automation:**
- Auto-create profile when user signs up
- Auto-create history entries (legacy)
- Auto-update timestamps

### 004_permissions.sql
**Sets database permissions:**
- Grants access to anon/authenticated roles
- Enables Supabase client to work properly

### 005_storage_setup.sql
**Configures Supabase Storage:**
- Creates `canvas-files` bucket
- Sets up RLS policies for file access
- Configures upload size limits (50MB)

### 006_canvas_nodes_table.sql
**Adds canvas_nodes and canvas_edges tables:**
- Stores individual nodes with metadata
- Stores connections between nodes
- Enables relational queries
- Better data integrity with foreign keys

### 007_pgvector_setup.sql
**Enables vector search for RAG:**
- Installs pgvector extension
- Creates `document_embeddings` table
- Stores vector embeddings (1536 dimensions)
- Adds metadata for chunking (page numbers, positions)
- Creates `match_documents` function for similarity search

### 008_hnsw_index.sql
**Optimizes vector search performance:**
- Creates HNSW (Hierarchical Navigable Small World) index
- Provides sub-millisecond vector similarity search
- Essential for production performance
- Uses cosine distance for similarity

### 009_full_text_search.sql
**Enables hybrid search (semantic + keyword):**
- Adds `content_tokens` tsvector column for full-text search
- Creates GIN index for fast keyword search
- Adds automatic trigger to update tsvector
- Creates `full_text_search()` function
- Creates `hybrid_search()` function combining both search types
- **Impact:** 15-25% improvement in retrieval relevance

### 010_fix_hybrid_search_types.sql
**Fixes type mismatches in hybrid_search:**
- Changes filter parameters from TEXT to UUID
- Fixes `operator does not exist: uuid = text` error
- Ensures type safety in database functions

### 011_cleanup_and_retry.sql
**Utility migration for development:**
- Provides cleanup function for failed document processing
- Enables retry of document processing
- Useful for debugging and development
- **Note:** Not typically needed in production

### 012_conversation_memory.sql
**Adds chat history tracking:**
- Creates `conversation_memory` table
- Stores chat turns with metadata
- Enables context-aware responses
- Automatic cleanup (keeps last 100 messages per chat)
- Tracks query types and retrieval strategies for analytics

## 🔧 Running Migrations

### Method 1: Supabase Dashboard (Recommended)
1. Open https://app.supabase.com
2. Select your project
3. Go to SQL Editor
4. Copy and paste each migration file
5. Click "Run"
6. Verify success before moving to next migration

### Method 2: Supabase CLI
```bash
# Install Supabase CLI if not installed
npm install -g supabase

# Link to your project
supabase link --project-ref YOUR_PROJECT_REF

# Run migrations
supabase db push
```

### Method 3: Using MCP (if configured)
```typescript
// Using Supabase MCP tool
await mcp_supabase_apply_migration({
  name: 'migration_name',
  query: 'SQL content here'
})
```

## 📊 Database Schema

### Core Tables

#### profiles
- Stores user information
- Extends Supabase `auth.users`
- One-to-many with canvases

#### canvases
- User's canvas projects
- Stores current canvas state as JSONB
- One-to-many with canvas_nodes, canvas_edges, canvas_events

#### canvas_nodes
- Individual nodes in the canvas
- Stores node type, position, metadata
- References canvas and user
- Stores file information (name, type, URL)
- Tracks processing status for documents

#### canvas_edges
- Connections between nodes
- References source and target nodes
- Enables graph queries

#### canvas_events (⭐ Recommended)
- Event sourcing for canvas history
- Stores ONLY changes (not full state)
- **98% storage savings** vs full-state history
- Better performance and scalability

#### canvas_history (Legacy)
- Old approach storing full canvas state
- Kept for backward compatibility
- New canvases should use `canvas_events`

### RAG System Tables

#### document_embeddings
- Stores vector embeddings for documents
- **1536-dimensional vectors** (OpenAI text-embedding-3-small)
- Includes metadata: page numbers, chunk positions, file names
- **HNSW index** for fast similarity search
- **GIN index** for full-text keyword search
- Supports hybrid search (semantic + keyword)

#### conversation_memory
- Stores chat history for context
- Tracks query types and retrieval strategies
- Automatic cleanup (last 100 messages per chat)
- Enables natural follow-up questions

## 🔒 Security

### Row Level Security (RLS)
All tables have RLS enabled:
- Users can only access their own data
- Enforced at database level
- Cannot be bypassed from client

### Policies
```sql
-- Example: Users can only see their own canvases
CREATE POLICY "Users can manage their own canvases" 
ON canvases
FOR ALL 
USING (user_id = auth.uid());

-- Example: Users can only see their own document embeddings
CREATE POLICY "Users can access own embeddings"
ON document_embeddings
FOR ALL
USING (user_id = auth.uid());
```

### Storage Security
```sql
-- File uploads restricted by user
CREATE POLICY "Users can upload own files"
ON storage.objects
FOR INSERT
WITH CHECK (bucket_id = 'canvas-files' AND (storage.foldername(name))[1] = auth.uid()::text);
```

## 🎯 Best Practices

### When Adding New Migrations

1. **Create numbered file**
   ```
   013_your_migration_name.sql
   ```

2. **Make it idempotent**
   ```sql
   CREATE TABLE IF NOT EXISTS ...
   CREATE INDEX IF NOT EXISTS ...
   DROP TABLE IF EXISTS ... (for rollbacks)
   ```

3. **Add comprehensive comments**
   ```sql
   /**
    * Migration: 013_your_migration_name
    * 
    * WHY: Explain the business reason for this change
    * WHAT: What tables/columns/indexes are being modified
    * IMPACT: What features this enables or improves
    * 
    * Dependencies: List any required extensions or previous migrations
    * Rollback: How to undo this migration if needed
    */
   ```

4. **Test locally first**
   - Test on development database
   - Verify no data loss
   - Check performance with `EXPLAIN ANALYZE`
   - Test rollback procedure

5. **Document changes**
   - Update MIGRATION_STATUS.md
   - Update this README
   - Update application docs if needed

### Migration Checklist

- [ ] File is numbered sequentially
- [ ] Uses `IF NOT EXISTS` / `IF EXISTS`
- [ ] Includes comprehensive comments (WHY, WHAT, IMPACT)
- [ ] Tested on development database
- [ ] RLS policies added if needed
- [ ] Indexes added for performance
- [ ] Rollback procedure documented
- [ ] MIGRATION_STATUS.md updated
- [ ] README updated with migration details

## 🐛 Troubleshooting

### Migration fails with "relation already exists"
- Use `IF NOT EXISTS` in CREATE statements
- Check if migration was partially run before
- Review migration history in Supabase dashboard

### RLS blocking queries
- Ensure user is authenticated (`auth.uid()` returns value)
- Check RLS policies are correct
- Use service role key for server-side operations
- Temporarily disable RLS for debugging (NOT in production!)

### Performance issues
- Check indexes are created (`EXPLAIN ANALYZE` your queries)
- Verify HNSW index exists for vector search
- Check GIN index exists for full-text search
- Consider adding more indexes for frequently queried columns

### Vector search not working
- Verify pgvector extension is enabled
- Check embeddings table has data
- Ensure HNSW index is created
- Verify embedding dimensions match (1536 for OpenAI)

### Hybrid search errors
- Ensure migrations 009 and 010 are applied
- Check tsvector column exists and is populated
- Verify GIN index is created
- Check filter parameters are correct type (UUID)

## 📚 Resources

- [Supabase Documentation](https://supabase.com/docs)
- [PostgreSQL Documentation](https://www.postgresql.org/docs/)
- [pgvector Documentation](https://github.com/pgvector/pgvector)
- [Event Sourcing Guide](../docs/EVENT_SOURCING_GUIDE.md)
- [OpenAI Embeddings Guide](https://platform.openai.com/docs/guides/embeddings)

## 🤝 Getting Help

- Check existing migrations for examples
- Review Supabase docs
- Check MIGRATION_STATUS.md for current state
- Ask in team chat
- Contact project lead

## 🔄 Migration History

See [MIGRATION_STATUS.md](./MIGRATION_STATUS.md) for:
- Complete list of applied migrations
- Migration dates and descriptions
- Impact and dependencies
- Testing procedures

---

**Note:** We don't use an ORM (like Drizzle or Prisma). All database changes are SQL migrations managed through Supabase directly. This gives us:
- Full control over database schema
- Better performance (no ORM overhead)
- Direct access to PostgreSQL features
- Easier debugging and optimization
