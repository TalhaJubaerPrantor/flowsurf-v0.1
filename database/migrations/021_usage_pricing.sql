-- =====================================================
-- PRICING + USAGE ANALYTICS SUPPORT
--
-- Adds plan/billing metadata to profiles
-- and a usage_cycle_stats view for quick aggregation.
-- =====================================================

-- Extend profiles with plan + billing columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'legacy_free',
  ADD COLUMN IF NOT EXISTS billing_cycle_start TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS billing_cycle_interval_days INTEGER DEFAULT 30,
  ADD COLUMN IF NOT EXISTS usage_alert_level TEXT,
  ADD COLUMN IF NOT EXISTS usage_cap_override BIGINT;

-- Ensure plan stays within allowed set
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_plan_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_plan_check
      CHECK (plan IN ('legacy_free', 'monthly', 'annual'));
  END IF;
END$$;

-- Drop legacy materialized view if it exists so we can replace it
DROP MATERIALIZED VIEW IF EXISTS usage_cycle_stats;
DROP VIEW IF EXISTS usage_cycle_stats;

-- Create view for per-cycle usage; computed on demand for fresh data
CREATE VIEW usage_cycle_stats AS
SELECT
  ct.user_id,
  p.plan,
  COALESCE(p.billing_cycle_start, date_trunc('day', now())) AS cycle_start,
  COALESCE(p.billing_cycle_interval_days, 30)              AS interval_days,
  SUM(COALESCE((ct.metadata -> 'usage' ->> 'total_tokens')::BIGINT, 0)) AS tokens_used_cycle,
  SUM(COALESCE((ct.metadata -> 'usage' ->> 'cost_usd')::NUMERIC, 0))    AS cost_usd_cycle,
  MAX(ct.created_at) AS last_usage_at
FROM conversation_turns ct
JOIN profiles p ON p.id = ct.user_id
WHERE ct.metadata ? 'usage'
GROUP BY 1,2,3,4;

COMMENT ON VIEW usage_cycle_stats IS
  'Aggregated token/cost usage per user billing cycle for pricing surfaces.';
