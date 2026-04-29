import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PLAN_SOFT_LIMIT: Record<string, number> = {
  legacy_free: 500_000,
  monthly: 12_000_000,
  annual: 20_000_000
}

function classifyUsage(tokens: number, plan: string): 'ok' | 'review' | 'throttled' {
  const threshold = PLAN_SOFT_LIMIT[plan] ?? PLAN_SOFT_LIMIT.legacy_free
  if (tokens >= threshold * 1.5) return 'throttled'
  if (tokens >= threshold) return 'review'
  return 'ok'
}

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return new NextResponse('Unauthorized', { status: 401 })
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('plan, billing_cycle_start, billing_cycle_interval_days')
    .eq('id', user.id)
    .maybeSingle()

  const { data: usageRow } = await supabase
    .from('usage_cycle_stats')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle()

  const plan = profile?.plan || 'legacy_free'
  const cycleStartIso =
    usageRow?.cycle_start ||
    profile?.billing_cycle_start ||
    new Date().toISOString()

  const intervalDays =
    usageRow?.interval_days ||
    profile?.billing_cycle_interval_days ||
    30

  const cycleStart = new Date(cycleStartIso)
  const cycleEnd = new Date(cycleStartIso)
  cycleEnd.setDate(cycleEnd.getDate() + intervalDays)

  const tokensUsed = Number(usageRow?.tokens_used_cycle ?? 0)
  const costUsd = Number(usageRow?.cost_usd_cycle ?? 0)
  const avgPerDay = intervalDays > 0 ? Math.round(tokensUsed / intervalDays) : tokensUsed
  const status = classifyUsage(tokensUsed, plan)

  return NextResponse.json({
    plan,
    tokensUsed,
    costUsd,
    cycleStart: cycleStart.toISOString(),
    cycleEndsAt: cycleEnd.toISOString(),
    intervalDays,
    avgPerDay,
    status,
    lastUsageAt: usageRow?.last_usage_at,
    hasData: Boolean(usageRow)
  })
}
