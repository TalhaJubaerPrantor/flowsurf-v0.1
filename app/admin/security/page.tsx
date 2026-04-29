'use client'

import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { format } from 'date-fns'

export const dynamic = 'force-dynamic'

interface AccessLog {
    id: string
    share_token: string
    accessed_at: string
    success: boolean
    error_reason?: string
    ip_address?: string
}

interface Threat {
    share_token: string
    ip_address: string
    attempts: number
    threat_level: 'HIGH' | 'MEDIUM' | 'LOW'
}

interface Stats {
    total: number
    successful: number
    failed: number
}

import { Suspense } from 'react'

function SecurityDashboardContent() {
    const router = useRouter()
    const [isAuthenticated, setIsAuthenticated] = useState(false)
    const [loading, setLoading] = useState(true)
    const [logs, setLogs] = useState<AccessLog[]>([])
    const [threats, setThreats] = useState<Threat[]>([])
    const [filter, setFilter] = useState<'all' | 'success' | 'failed'>('all')
    const [stats, setStats] = useState<Stats>({
        total: 0,
        successful: 0,
        failed: 0
    })

    // Check authentication on mount
    useEffect(() => {
        const checkAuth = async () => {
            const supabase = createClient()
            const { data: { user } } = await supabase.auth.getUser()

            if (!user) {
                router.push('/login')
                return
            }

            setIsAuthenticated(true)
            setLoading(false)
        }

        checkAuth()
    }, [router])

    const loadData = useCallback(async () => {
        try {
            // Load access logs (last 24h)
            const logsRes = await fetch('/api/admin/access-logs')
            const logsJson = await logsRes.json()
            const allLogs: AccessLog[] = logsJson.logs || []

            // Apply filter
            const filteredLogs = filter === 'all'
                ? allLogs
                : allLogs.filter((l: AccessLog) => filter === 'success' ? l.success : !l.success)

            setLogs(filteredLogs)

            // Update stats
            setStats({
                total: logsJson.count || 0,
                successful: allLogs.filter((l: AccessLog) => l.success).length,
                failed: allLogs.filter((l: AccessLog) => !l.success).length
            })

            // Load threats
            const threatsRes = await fetch('/api/admin/threats')
            const threatsJson = await threatsRes.json()
            setThreats(threatsJson.threats || [])
        } catch (error) {
            console.error('Failed to load data:', error)
        }
    }, [filter])

    // Load data when authenticated
    useEffect(() => {
        if (isAuthenticated) {
            loadData()

            // Auto-refresh every 30 seconds
            const interval = setInterval(loadData, 30000)
            return () => clearInterval(interval)
        }
    }, [isAuthenticated, loadData])



    const getThreatColor = (level: string) => {
        switch (level) {
            case 'HIGH':
                return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
            case 'MEDIUM':
                return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
            case 'LOW':
                return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
            default:
                return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200'
        }
    }

    if (loading || !isAuthenticated) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="text-gray-600 dark:text-gray-400">Loading...</div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-8">
            <div className="max-w-7xl mx-auto">
                <div className="mb-8">
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                        Security Dashboard
                    </h1>
                    <p className="text-gray-600 dark:text-gray-400">
                        Monitor shared canvas access and detect suspicious activity
                    </p>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                    <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
                        <div className="text-sm font-medium text-gray-600 dark:text-gray-400">Total Accesses (24h)</div>
                        <div className="text-3xl font-bold text-gray-900 dark:text-white mt-2">{stats.total}</div>
                    </div>
                    <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
                        <div className="text-sm font-medium text-gray-600 dark:text-gray-400">Successful</div>
                        <div className="text-3xl font-bold text-green-600 mt-2">{stats.successful}</div>
                    </div>
                    <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
                        <div className="text-sm font-medium text-gray-600 dark:text-gray-400">Failed</div>
                        <div className="text-3xl font-bold text-red-600 mt-2">{stats.failed}</div>
                    </div>
                </div>

                {/* Threats Alert */}
                {threats.length > 0 && (
                    <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-8">
                        <h3 className="text-lg font-semibold text-red-900 dark:text-red-200 mb-2">
                            ⚠️ {threats.length} Active Threat{threats.length > 1 ? 's' : ''} Detected
                        </h3>
                        <div className="space-y-2">
                            {threats.map((threat, idx) => (
                                <div key={idx} className="flex items-center justify-between bg-white dark:bg-gray-800 rounded p-3">
                                    <div className="flex items-center gap-4">
                                        <span className={`px-2 py-1 text-xs font-semibold rounded ${getThreatColor(threat.threat_level)}`}>
                                            {threat.threat_level}
                                        </span>
                                        <code className="text-sm font-mono text-gray-700 dark:text-gray-300">
                                            {threat.share_token.substring(0, 12)}...
                                        </code>
                                        {threat.ip_address && (
                                            <span className="text-sm text-gray-600 dark:text-gray-400">
                                                IP: {threat.ip_address}
                                            </span>
                                        )}
                                    </div>
                                    <span className="text-sm font-medium text-gray-900 dark:text-white">
                                        {threat.attempts} attempts
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Filters */}
                <div className="mb-6 flex gap-4">
                    <button
                        onClick={() => setFilter('all')}
                        className={`px-4 py-2 rounded-lg font-medium transition-colors ${filter === 'all'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                            }`}
                    >
                        All Events
                    </button>
                    <button
                        onClick={() => setFilter('success')}
                        className={`px-4 py-2 rounded-lg font-medium transition-colors ${filter === 'success'
                            ? 'bg-green-600 text-white'
                            : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                            }`}
                    >
                        Successful
                    </button>
                    <button
                        onClick={() => setFilter('failed')}
                        className={`px-4 py-2 rounded-lg font-medium transition-colors ${filter === 'failed'
                            ? 'bg-red-600 text-white'
                            : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                            }`}
                    >
                        Failed Attempts
                    </button>
                    <button
                        onClick={loadData}
                        className="ml-auto px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                    >
                        🔄 Refresh
                    </button>
                </div>

                {/* Access Logs Table */}
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
                    <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Access Logs</h2>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                            <thead className="bg-gray-50 dark:bg-gray-900">
                                <tr>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                                        Time
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                                        Share Token
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                                        Status
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                                        Error
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                                        IP Address
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
                                {loading ? (
                                    <tr>
                                        <td colSpan={5} className="px-6 py-8 text-center text-gray-500 dark:text-gray-400">
                                            Loading...
                                        </td>
                                    </tr>
                                ) : logs.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="px-6 py-8 text-center text-gray-500 dark:text-gray-400">
                                            No access logs found
                                        </td>
                                    </tr>
                                ) : (
                                    logs.map((log) => (
                                        <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-gray-700">
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-300">
                                                {format(new Date(log.accessed_at), 'MMM d, HH:mm:ss')}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <code className="text-sm font-mono text-gray-700 dark:text-gray-300">
                                                    {log.share_token.substring(0, 12)}...
                                                </code>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <span className={`px-2 py-1 text-xs font-semibold rounded ${log.success
                                                    ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                                                    : 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
                                                    }`}>
                                                    {log.success ? '✓ Success' : '✗ Failed'}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                                                {log.error_reason || '-'}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <code className="text-sm font-mono text-gray-500 dark:text-gray-400">
                                                    {log.ip_address || 'Unknown'}
                                                </code>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Auto-refresh indicator */}
                <div className="mt-4 text-center text-sm text-gray-500 dark:text-gray-400">
                    Auto-refreshes every 30 seconds
                </div>
            </div>
        </div>
    )
}

export default function SecurityDashboard() {
    return (
        <Suspense fallback={<div>Loading...</div>}>
            <SecurityDashboardContent />
        </Suspense>
    )
}
