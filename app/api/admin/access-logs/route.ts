import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
    try {
        const supabase = await createClient()

        // Check if user is authenticated
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        // TODO: Add admin role check when you implement roles
        // For now, any authenticated user can access (you can restrict this later)
        // const { data: profile } = await supabase
        //   .from('user_profiles')
        //   .select('role')
        //   .eq('id', user.id)
        //   .single()
        // if (profile?.role !== 'admin') {
        //   return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
        // }

        // Get query parameters
        const { searchParams } = new URL(request.url)
        const limit = parseInt(searchParams.get('limit') || '100')
        const offset = parseInt(searchParams.get('offset') || '0')
        const success = searchParams.get('success')
        const hours = parseInt(searchParams.get('hours') || '24')

        // Build query for recent access attempts
        let query = supabase
            .from('shared_canvas_access_log')
            .select('*', { count: 'exact' })
            .gte('accessed_at', new Date(Date.now() - hours * 60 * 60 * 1000).toISOString())
            .order('accessed_at', { ascending: false })
            .range(offset, offset + limit - 1)

        // Filter by success if specified
        if (success !== null) {
            query = query.eq('success', success === 'true')
        }

        const { data, error, count } = await query

        if (error) {
            console.error('Error fetching access logs:', error)
            return NextResponse.json({ error: error.message }, { status: 500 })
        }

        return NextResponse.json({
            logs: data,
            count,
            pagination: {
                limit,
                offset,
                total: count || 0
            }
        })
    } catch (error) {
        console.error('Error in access logs API:', error)
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        )
    }
}
