'use client'

import { CloseButton, Sidebar, SidebarBody } from '@/components/ui/sidebar'
import { signOut } from '@/lib/actions/auth'
import { createClient } from '@/lib/supabase/client'
import type { Profile } from '@/lib/types/database'
import { useFlowsStore } from '@/lib/stores/flows-store'
import { PanelLeftOpen } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'

interface UsageSummary {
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

interface CanvasSidebarProps {
  active?: 'canvases' | 'community' | 'roadmap'
  onSignOut?: () => void
  userEmail?: string
  children?: ReactNode | ((context: { collapsed: boolean }) => ReactNode)
  collapsed?: boolean
  onCollapseChange?: (collapsed: boolean) => void
  hideHamburger?: boolean
  currentCanvasId?: string
}

export const SIDEBAR_WIDTH_EXPANDED = 300
export const SIDEBAR_WIDTH_COLLAPSED = 60

export default function CanvasSidebar({
  onSignOut,
  userEmail: propUserEmail,
  children,
  collapsed,
  onCollapseChange,
  hideHamburger = false,
  currentCanvasId,
}: CanvasSidebarProps) {
  const router = useRouter()
  const flows = useFlowsStore((state) => state.flows)
  const upsertFlow = useFlowsStore((state) => state.upsertFlow)
  const [userEmail, setUserEmail] = useState<string>(propUserEmail || '')
  const [userProfile, setUserProfile] = useState<Profile | null>(null)
  const [googleFullName, setGoogleFullName] = useState<string | null>(null)
  const [, setIsLoading] = useState(true)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [usageError, setUsageError] = useState<string | null>(null)
  const [isRenaming, setIsRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState('')

  // Internal state for uncontrolled mode
  const [internalOpen, setInternalOpen] = useState(false)

  // Determine effective state (controlled vs uncontrolled)
  const isControlled = collapsed !== undefined
  const open = isControlled ? !collapsed : internalOpen

  const setOpen = (value: boolean | ((prev: boolean) => boolean)) => {
    const newOpen = typeof value === 'function' ? value(open) : value

    if (!isControlled) {
      setInternalOpen(newOpen)
    }

    if (onCollapseChange) {
      onCollapseChange(!newOpen)
    }
  }

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const supabase = createClient()
        const { data: { user }, error } = await supabase.auth.getUser()

        if (error) {
          console.error('Error fetching user:', error)
          setUserEmail('')
        } else if (user?.email) {
          setUserEmail(user.email)

          // Get Google full name from user metadata
          const googleName = user.user_metadata?.full_name || user.user_metadata?.name
          if (googleName) {
            setGoogleFullName(googleName)
          }

          // Fetch user profile to get full name
          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single()

          if (profileError) {
            console.error('Error fetching user profile:', profileError)
          } else {
            setUserProfile(profile)
          }
        } else {
          setUserEmail('')
        }
      } catch (error) {
        console.error('Error fetching user:', error)
        setUserEmail('')
      } finally {
        setIsLoading(false)
      }
    }

    // If email is provided as prop, use it, otherwise fetch from Supabase
    if (propUserEmail) {
      setUserEmail(propUserEmail)
      setIsLoading(false)
    } else {
      fetchUser()
    }
  }, [propUserEmail])

  useEffect(() => {
    let active = true

    const loadUsage = async () => {
      setUsageLoading(true)
      setUsageError(null)

      try {
        const response = await fetch('/api/usage/summary', {
          cache: 'no-store'
        })
        if (!response.ok) {
          throw new Error('Failed to load usage summary')
        }
        const data = await response.json()
        if (active) {
          setUsageSummary(data)
        }
      } catch (error) {
        console.warn('Usage summary fetch failed:', error)
        if (active) {
          setUsageSummary(null)
          setUsageError('Usage data unavailable')
        }
      } finally {
        if (active) {
          setUsageLoading(false)
        }
      }
    }

    if (showProfileModal) {
      loadUsage()
    }

    return () => {
      active = false
    }
  }, [showProfileModal])

  const handleSignOut = async () => {
    try {
      if (onSignOut) {
        await onSignOut()
      } else {
        await signOut()
      }
    } catch (error) {
      console.error('Error signing out:', error)
      try {
        const supabase = createClient()
        await supabase.auth.signOut()
        router.push('/')
        router.refresh()
      } catch (clientError) {
        console.error('Client sign out error:', clientError)
        router.push('/')
      }
    }
  }

  // Get current flow
  const currentFlow = currentCanvasId ? flows.find(f => f.id === currentCanvasId) : null
  const currentFlowTitle = currentFlow?.title || 'Untitled Flow'

  // Handle rename
  const handleRenameStart = () => {
    setIsRenaming(true)
    setRenameValue(currentFlowTitle)
  }

  const handleRenameSubmit = async () => {
    if (!currentCanvasId || !renameValue.trim() || renameValue.trim() === currentFlowTitle) {
      setIsRenaming(false)
      setRenameValue('')
      return
    }

    try {
      const response = await fetch(`/api/flows/${currentCanvasId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rename', title: renameValue.trim() }),
      })
      if (!response.ok) {
        throw new Error(await response.text())
      }
      const data = await response.json()
      if (data?.flow) {
        upsertFlow(data.flow)
      }
      setIsRenaming(false)
      setRenameValue('')
    } catch (error) {
      console.error('Failed to rename flow:', error)
      setIsRenaming(false)
      setRenameValue('')
    }
  }

  const handleRenameCancel = () => {
    setIsRenaming(false)
    setRenameValue('')
  }

  const displayEmail = userEmail || 'User'
  const resolvedFullName = googleFullName || userProfile?.full_name || displayEmail || 'User'
  const firstName = resolvedFullName.split(' ')[0] || 'User'
  const initials = resolvedFullName
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase())
    .join('')
    .slice(0, 2) || 'U'

  const extendedProfile = userProfile as (Profile & { plan?: string | null; remaining_credits?: number | null }) | null
  const planLabel = usageSummary?.plan
    ? formatPlanLabel(usageSummary.plan)
    : extendedProfile?.plan
      ? formatPlanLabel(extendedProfile.plan)
      : 'Free'

  const customContent =
    typeof children === 'function'
      ? (children as (context: { collapsed: boolean }) => ReactNode)({ collapsed: !open })
      : children

  return (
    <>
      <div className="fixed top-0 left-0 h-full z-50">
        {/* Collapsed Sidebar Header - visible when sidebar is closed and not in focus mode */}
        {!open && !hideHamburger && (
          <div className="fixed top-4 left-4 z-40 flex items-center gap-3 px-3 py-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-md hidden md:flex">
            {/* Flowsurf Icon */}
            <Link
              href="/canvas"
              className="flex-shrink-0"
            >
              <Image
                src="/fav_black.png"
                alt="FlowSurf"
                width={24}
                height={24}
                className="h-6 w-6 object-contain"
              />
            </Link>

            {/* Flow Name with Rename */}
            <div className="flex-1 min-w-0">
              {isRenaming ? (
                <input
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={handleRenameSubmit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleRenameSubmit()
                    } else if (e.key === 'Escape') {
                      handleRenameCancel()
                    }
                  }}
                  autoFocus
                  className="w-full px-2 py-1 text-sm font-medium bg-white dark:bg-gray-800 border border-blue-500 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <div
                  onDoubleClick={handleRenameStart}
                  className="text-sm font-medium text-gray-700 dark:text-gray-300 truncate cursor-pointer hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
                  title="Double-click to rename"
                >
                  {currentFlowTitle}
                </div>
              )}
            </div>

            {/* Expand Button */}
            <button
              onClick={() => setOpen(true)}
              className="flex-shrink-0 p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4 text-gray-600 dark:text-gray-400" />
            </button>
          </div>
        )}

        <Sidebar open={open} setOpen={setOpen}>
          <SidebarBody className="justify-between gap-10 bg-white/95 dark:bg-gray-900/95 backdrop-blur border-r border-black/10 dark:border-white/10">
            <div className="flex flex-col flex-1 overflow-y-auto overflow-x-hidden">
              {/* Header with Logo and Icons */}
              <div className="flex items-center justify-between mb-2">
                <Logo />
                <CloseButton />
              </div>

              <div className="mt-2 flex flex-col gap-2 flex-1">
                {customContent}
              </div>
            </div>

            <div>
              <div
                className="flex items-center gap-2 cursor-pointer p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                onClick={() => setShowProfileModal(true)}
              >
                <div className="h-7 w-7 shrink-0 rounded-full bg-neutral-300 dark:bg-neutral-600 flex items-center justify-center text-xs font-bold text-neutral-700 dark:text-neutral-200">
                  {initials}
                </div>

                <div className="flex flex-col overflow-hidden">
                  <span className="text-sm font-medium text-neutral-700 dark:text-neutral-200 whitespace-nowrap truncate">
                    {firstName}
                  </span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap truncate">
                    {planLabel} Plan
                  </span>
                </div>
              </div>
            </div>
          </SidebarBody>
        </Sidebar>
      </div>

      {showProfileModal ? (
        <ProfileModal
          fullName={resolvedFullName}
          email={displayEmail}
          initials={initials}
          planLabel={planLabel}
          usage={usageSummary}
          usageLoading={usageLoading}
          usageError={usageError}
          onClose={() => setShowProfileModal(false)}
          onSignOut={handleSignOut}
        />
      ) : null}
    </>
  )
}

export const Logo = () => {
  return (
    <Link
      href="/canvas"
      className="font-normal flex items-center py-1 relative z-20"
    >
      <Image
        src="/flowsurf_logo_black.png"
        alt="FlowSurf"
        width={120}
        height={40}
        className="h-10 w-auto object-contain dark:hidden"
      />
      <Image
        src="/flowsurf_logo.png"
        alt="FlowSurf"
        width={120}
        height={40}
        className="h-10 w-auto object-contain hidden dark:block"
      />
    </Link>
  );
};


function ProfileModal({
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
  const activePlanLabel = planLabel || 'Free'
  const usageStatusLabel = usage ? getUsageStatusLabel(usage.status) : null
  const usageStatusClass = usage ? getUsageStatusClass(usage.status) : ''
  const resetDate = usage ? formatDateDisplay(usage.cycleEndsAt) : null

  return (
    <div
      className="fixed inset-0 z-100 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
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
            onClick={onSignOut}
            className="rounded-xl bg-red-500 text-white py-2 text-sm font-semibold shadow-md hover:bg-red-600 transition-colors"
          >
            Log Out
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

function formatPlanLabel(plan: string): string {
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
