import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

interface ThreatDetection {
    share_token: string
    ip_address: string | null
    attempts: number
    different_errors: number
    last_attempt: string
    threat_level: string
}

export async function GET() {
    try {
        const supabase = await createClient()

        // Check if user is authenticated
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        // Detect suspicious activity patterns (last 10 minutes)
        const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString()

        const { data: recentAttempts, error } = await supabase
            .from('shared_canvas_access_log')
            .select('share_token, ip_address, error_reason, accessed_at')
            .gte('accessed_at', tenMinutesAgo)

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 })
        }

        // Group by share_token and ip_address
        const grouped = new Map<string, {
            share_token: string
            ip_address: string | null
            attempts: number
            errors: Set<string>
            last_attempt: string
        }>()

        recentAttempts?.forEach(attempt => {
            const key = `${attempt.share_token}:${attempt.ip_address || 'unknown'}`
            const existing = grouped.get(key)

            if (existing) {
                existing.attempts++
                if (attempt.error_reason) {
                    existing.errors.add(attempt.error_reason)
                }
                if (new Date(attempt.accessed_at) > new Date(existing.last_attempt)) {
                    existing.last_attempt = attempt.accessed_at
                }
            } else {
                grouped.set(key, {
                    share_token: attempt.share_token,
                    ip_address: attempt.ip_address,
                    attempts: 1,
                    errors: attempt.error_reason ? new Set([attempt.error_reason]) : new Set(),
                    last_attempt: attempt.accessed_at
                })
            }
        })

        // Convert to array and calculate threat levels
        const threats: ThreatDetection[] = Array.from(grouped.values())
            .filter(item => item.attempts > 3)
            .map(item => {
                const different_errors = item.errors.size
                let threat_level = 'LOW'

                if (item.attempts > 20) {
                    threat_level = 'CRITICAL'
                } else if (item.attempts > 10 && different_errors > 1) {
                    threat_level = 'HIGH'
                } else if (item.attempts > 5) {
                    threat_level = 'MEDIUM'
                }

                return {
                    share_token: item.share_token,
                    ip_address: item.ip_address,
                    attempts: item.attempts,
                    different_errors,
                    last_attempt: item.last_attempt,
                    threat_level
                }
            })
            .sort((a, b) => b.attempts - a.attempts)

        return NextResponse.json({ threats })
    } catch (error) {
        console.error('Error detecting threats:', error)
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        )
    }
}
