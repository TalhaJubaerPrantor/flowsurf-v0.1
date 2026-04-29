-- Create a table to track rate limits
create table if not exists rate_limits (
  key text primary key,
  count int4 default 1,
  last_request_at bigint not null
);

-- Index for efficient cleanup of expired entries
create index if not exists rate_limits_last_request_at_idx on rate_limits (last_request_at);

-- Enable RLS (though usually service role is used for rate limiting, good practice)
alter table rate_limits enable row level security;

-- Allow service role full access
create policy "Service role has full access to rate_limits"
  on rate_limits
  using ( true )
  with check ( true );
