'use client'

import React, { useState } from 'react'
import { Spinner } from './Spinner'

export interface UsageSummary {
    plan: string
    tokensUsed: number
    costUsd: number
    cycleStart: string
    cycleEndsAt: string
    intervalDays: number
    avgPerDay: number
    status: 'ok' | 'review' | 'throttled'
    lastUsageAt?: string | null
    hasData?: boolean
}

export function ProfileModal({
    fullName,
    email,
    initials,
    planLabel,
    usage,
    usageLoading,
    usageError,
    onClose,
    onSignOut,
}: {
    fullName: string
    email: string
    initials: string
    planLabel: string
    usage: UsageSummary | null
    usageLoading: boolean
    usageError: string | null
    onClose: () => void
    onSignOut: () => void
}) {
    const [isSigningOut, setIsSigningOut] = useState(false)
    const activePlanLabel = planLabel || 'Free'
    const usageStatusLabel = usage ? getUsageStatusLabel(usage.status) : null
    const usageStatusClass = usage ? getUsageStatusClass(usage.status) : ''
    const resetDate = usage ? formatDateDisplay(usage.cycleEndsAt) : null

    const handleSignOut = async () => {
        setIsSigningOut(true)
        try {
            await onSignOut()
        } catch (error) {
            console.error('Error signing out:', error)
            setIsSigningOut(false)
        }
        // Note: If sign out is successful, the component will likely unmount/redirect
        // so we don't need to reset the state in that case
    }

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
        >
            <div
                className="relative max-w-md w-full rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl p-6 space-y-5"
                onClick={(event) => event.stopPropagation()}
            >
                <button
                    type="button"
                    onClick={onClose}
                    className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
                    aria-label="Close profile details"
                >
                    ✕
                </button>

                <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center text-xl font-semibold text-gray-800 dark:text-gray-200">
                        {initials}
                    </div>
                    <div>
                        <p className="text-lg font-semibold text-gray-900 dark:text-white">{fullName}</p>
                        <p className="text-sm text-gray-600 dark:text-gray-300">{email}</p>
                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400 mt-1">
                            {activePlanLabel} plan
                        </p>
                    </div>
                </div>

                <div className="rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/60 p-4">
                    <div className="flex items-center justify-between">
                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Usage this cycle</p>
                        {!usageLoading && usageStatusLabel ? (
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${usageStatusClass}`}>
                                {usageStatusLabel}
                            </span>
                        ) : null}
                    </div>
                    <div className="mt-2 space-y-1.5">
                        {usageLoading ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">Calculating...</p>
                        ) : usageError ? (
                            <p className="text-sm text-red-500">{usageError}</p>
                        ) : usage ? (
                            <>
                                <p className="text-2xl font-semibold text-gray-900 dark:text-white">
                                    {formatTokens(usage.tokensUsed)} tokens
                                </p>
                                <p className="text-sm text-gray-500 dark:text-gray-400">
                                    Est. internal cost {formatCurrency(usage.costUsd)}
                                </p>
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    Resets on {resetDate}
                                </p>
                            </>
                        ) : (
                            <p className="text-sm text-gray-500 dark:text-gray-400">No usage recorded yet</p>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={handleSignOut}
                        disabled={isSigningOut}
                        className="rounded-xl bg-red-500 text-white py-2 text-sm font-semibold shadow-md hover:bg-red-600 transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                        {isSigningOut ? (
                            <>
                                <Spinner size={16} className="text-white" />
                                <span>Signing out...</span>
                            </>
                        ) : (
                            'Log Out'
                        )}
                    </button>
                    <button
                        type="button"
                        className="rounded-xl bg-purple-600 text-white py-2 text-sm font-semibold shadow-md hover:bg-purple-500 transition-colors"
                    >
                        {usage?.plan === 'legacy_free' ? 'Upgrade Plan' : 'Manage Plan'}
                    </button>
                </div>

                <div className="text-xs text-gray-500 dark:text-gray-400 text-center">
                    Need help? <span className="text-purple-600 dark:text-purple-400 font-semibold">support@flowsurf.ai</span>
                </div>
            </div>
        </div>
    )
}

export function formatPlanLabel(plan: string): string {
    if (!plan) return 'Free'
    return plan
        .split('_')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ')
}

function formatTokens(value: number): string {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
    if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`
    return value.toString()
}

function formatCurrency(value: number): string {
    return `$${value.toFixed(2)}`
}

function formatDateDisplay(value?: string): string {
    if (!value) return '—'
    try {
        return new Date(value).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric'
        })
    } catch {
        return value
    }
}

function getUsageStatusLabel(status: UsageSummary['status']): string {
    switch (status) {
        case 'review':
            return 'Review usage'
        case 'throttled':
            return 'Needs attention'
        default:
            return 'On track'
    }
}

function getUsageStatusClass(status: UsageSummary['status']): string {
    switch (status) {
        case 'review':
            return 'bg-amber-100 text-amber-700'
        case 'throttled':
            return 'bg-red-100 text-red-700'
        default:
            return 'bg-emerald-100 text-emerald-700'
    }
}
