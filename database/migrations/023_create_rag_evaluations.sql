-- Create table for RAGAS evaluation metrics
create table if not exists rag_evaluations (
  id uuid primary key default gen_random_uuid(),
  chat_node_id text not null,
  message_id text not null,
  question text not null,
  answer text not null,
  contexts text[] not null, -- Array of strings
  ground_truth text,
  
  -- Metrics
  faithfulness float,
  answer_relevancy float,
  context_precision float,
  
  status text default 'pending', -- pending, success, error
  error text,
  
  evaluated_at timestamptz default now(),
  created_at timestamptz default now()
);

-- Index for querying by chat node
create index if not exists idx_rag_evaluations_chat_node_id on rag_evaluations(chat_node_id);

-- Enable RLS (optional, for now allowing service role full access)
alter table rag_evaluations enable row level security;

-- Policy: Allow all operations for authenticated users (simplified for dev)
create policy "Allow all for authenticated"
  on rag_evaluations for all
  using (auth.role() = 'authenticated' or auth.role() = 'service_role')
  with check (auth.role() = 'authenticated' or auth.role() = 'service_role');
