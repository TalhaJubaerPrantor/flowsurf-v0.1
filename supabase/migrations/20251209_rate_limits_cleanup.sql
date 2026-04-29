-- Function to clean up expired rate limits
create or replace function cleanup_expired_rate_limits()
returns void
language plpgsql
security definer
as $$
begin
  delete from rate_limits
  where last_request_at < (extract(epoch from now()) * 1000 - 60000 * 60); -- Delete older than 1 hour (generous buffer)
end;
$$;

-- Attempt to enable pg_cron and schedule the job
-- This block is wrapped to fail consistency if pg_cron is not available, 
-- but we use a DO block to try/catch the extension creation if possible.
do $$
begin
  -- Try to enable the extension. 
  -- Note: On some Supabase projects, you might need to enable this via the Dashboard.
  create extension if not exists pg_cron with schema extensions;

  -- Schedule the job to run every hour
  -- reset if exists
  perform cron.unschedule('cleanup-rate-limits');
  
  perform cron.schedule(
    'cleanup-rate-limits', -- job name
    '0 * * * *',           -- every hour
    $$select cleanup_expired_rate_limits()$$
  );
exception when others then
  -- If pg_cron cannot be enabled (permissions or platform limitation), we log a notice.
  raise notice 'pg_cron extension could not be enabled or scheduled directly via migration. You may need to enable it in the Supabase Dashboard > Database > Extensions.';
end
$$;
