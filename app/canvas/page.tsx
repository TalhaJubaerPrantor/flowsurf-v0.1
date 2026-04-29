'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createCanvas, getCanvases, deleteCanvas, getTrashedCanvases, restoreCanvas } from '@/lib/actions/canvas'
import { signOut } from '@/lib/actions/auth'
import { useCanvasDashboardStore } from '@/lib/stores/canvas-dashboard-store'
import { useAuthSessionStore } from '@/lib/stores/auth-session-store'
import { shallow } from '@/lib/stores'
import ThemeToggle from '@/components/ThemeToggle'
import LoadingScreen from '@/components/LoadingScreen'
import { motion, AnimatePresence } from 'framer-motion'
import { FiPlus, FiSearch, FiClock, FiHeart, FiGrid, FiLayout, FiFolder, FiUser, FiTrash2, FiCheckCircle, FiRotateCw } from 'react-icons/fi'
import { createClient } from '@/lib/supabase/client'
import type { Profile, Canvas } from '@/lib/types/database'
import { ProfileModal, UsageSummary, formatPlanLabel } from '@/components/UserProfileModal'

export default function CanvasPage() {
  const router = useRouter()
  const {
    canvases,
    isLoading,
    searchQuery,
    createStatus,
    authError,
    setLoading,
    setCanvases,
    setSearchQuery,
    startCreate,
    finishCreate,
    setAuthError,
    addCanvas,
    removeCanvas,
  } = useCanvasDashboardStore(
    (state) => ({
      canvases: state.canvases,
      isLoading: state.isLoading,
      searchQuery: state.searchQuery,
      createStatus: state.createStatus,
      authError: state.authError,
      setLoading: state.setLoading,
      setCanvases: state.setCanvases,
      setSearchQuery: state.setSearchQuery,
      startCreate: state.startCreate,
      finishCreate: state.finishCreate,
      setAuthError: state.setAuthError,
      addCanvas: state.addCanvas,
      removeCanvas: state.removeCanvas,
    }),
    shallow
  )
  const { setStatus: setAuthStatus, setError: setSessionError } =
    useAuthSessionStore(
      (state) => ({
        setStatus: state.setStatus,
        setError: state.setError,
      }),
      shallow
    )
  const isCreating = createStatus === 'creating'

  // User Profile State
  const [userEmail, setUserEmail] = useState<string>('')
  const [userProfile, setUserProfile] = useState<Profile | null>(null)
  const [googleFullName, setGoogleFullName] = useState<string | null>(null)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [usageError, setUsageError] = useState<string | null>(null)

  // Local state for favorites (persisted in localStorage)
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set())
  const [activeFilter, setActiveFilter] = useState<'all' | 'recent' | 'favorites' | 'trash'>('all')
  const [trashedCanvases, setTrashedCanvases] = useState<Canvas[]>([])

  // Delete modal state
  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean
    canvasId: string | null
    canvasTitle: string | null
    isDeleting: boolean
    showSuccess: boolean
  }>({
    isOpen: false,
    canvasId: null,
    canvasTitle: null,
    isDeleting: false,
    showSuccess: false,
  })

  // Load favorites from local storage on mount
  useEffect(() => {
    const stored = localStorage.getItem('flowsurf_favorites')
    if (stored) {
      try {
        setFavoriteIds(new Set(JSON.parse(stored)))
      } catch (e) {
        console.error('Failed to parse favorites', e)
      }
    }
  }, [])

  const toggleFavorite = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    const newFavorites = new Set(favoriteIds)
    if (newFavorites.has(id)) {
      newFavorites.delete(id)
    } else {
      newFavorites.add(id)
    }
    setFavoriteIds(newFavorites)
    localStorage.setItem('flowsurf_favorites', JSON.stringify(Array.from(newFavorites)))
  }

  // Fetch User Data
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
      }
    }

    fetchUser()
  }, [])

  // Fetch Usage Data when modal opens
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


  useEffect(() => {
    let redirectTimer: number | undefined

    const loadCanvases = async () => {
      setLoading(true)
      setAuthStatus('loading')

      try {
        const userCanvases = await getCanvases()
        setCanvases(userCanvases)
        setAuthError(null)
        setAuthStatus('authenticated')
      } catch (error) {
        console.error('Error loading canvases:', error)
        const message =
          error instanceof Error
            ? error.message
            : 'Authentication required'

        setAuthError('Authentication required')
        setSessionError(message)
        setAuthStatus('unauthenticated')

        redirectTimer = window.setTimeout(() => {
          router.push('/auth')
        }, 2000)
      } finally {
        setLoading(false)
      }
    }

    void loadCanvases()

    return () => {
      if (redirectTimer !== undefined) {
        window.clearTimeout(redirectTimer)
      }
    }
  }, [
    router,
    setAuthError,
    setAuthStatus,
    setCanvases,
    setLoading,
    setSessionError,
  ])

  // Load trashed canvases when trash filter is active
  useEffect(() => {
    if (activeFilter === 'trash') {
      const loadTrashed = async () => {
        try {
          const trashed = await getTrashedCanvases()
          setTrashedCanvases(trashed)
        } catch (error) {
          console.error('Error loading trashed canvases:', error)
        }
      }
      void loadTrashed()
    }
  }, [activeFilter])

  const handleCreateCanvas = async () => {
    startCreate()
    try {
      const formData = new FormData()
      formData.append('title', 'Untitled')

      const newCanvas = await createCanvas(formData)
      if (newCanvas) {
        addCanvas(newCanvas)
        router.push(`/canvas/${newCanvas.id}`)
      }
    } catch (error) {
      console.error('Error creating canvas:', error)
    } finally {
      finishCreate()
    }
  }

  const handleSignOut = async () => {
    try {
      await signOut()
      router.push('/')
    } catch (error) {
      console.error('Error signing out:', error)
    }
  }

  const handleDeleteClick = (e: React.MouseEvent, canvasId: string, canvasTitle: string) => {
    e.stopPropagation() // Prevent navigation to canvas
    setDeleteModalState({
      isOpen: true,
      canvasId,
      canvasTitle,
      isDeleting: false,
      showSuccess: false,
    })
  }

  const handleDeleteConfirm = async () => {
    const { canvasId } = deleteModalState
    if (!canvasId) return

    setDeleteModalState(prev => ({ ...prev, isDeleting: true }))

    try {
      await deleteCanvas(canvasId)
      // Remove from local state first for immediate UI update
      removeCanvas(canvasId)
      // Also remove from favorites if it was favorited
      if (favoriteIds.has(canvasId)) {
        const newFavorites = new Set(favoriteIds)
        newFavorites.delete(canvasId)
        setFavoriteIds(newFavorites)
        localStorage.setItem('flowsurf_favorites', JSON.stringify(Array.from(newFavorites)))
      }
      // Refresh canvas list from server to ensure consistency
      const userCanvases = await getCanvases()
      setCanvases(userCanvases)
      // Also refresh trashed canvases if trash view is active
      if (activeFilter === 'trash') {
        const trashed = await getTrashedCanvases()
        setTrashedCanvases(trashed)
      }

      // Show success message
      setDeleteModalState(prev => ({ ...prev, isDeleting: false, showSuccess: true }))

      // Close modal after 1.5 seconds
      setTimeout(() => {
        setDeleteModalState({
          isOpen: false,
          canvasId: null,
          canvasTitle: null,
          isDeleting: false,
          showSuccess: false,
        })
      }, 1500)
    } catch (error) {
      console.error('Error deleting canvas:', error)
      // Close modal on error
      setDeleteModalState({
        isOpen: false,
        canvasId: null,
        canvasTitle: null,
        isDeleting: false,
        showSuccess: false,
      })
      // Reload canvases on error to ensure UI consistency
      try {
        const userCanvases = await getCanvases()
        setCanvases(userCanvases)
      } catch (reloadError) {
        console.error('Error reloading canvases:', reloadError)
      }
    }
  }

  const handleDeleteCancel = () => {
    setDeleteModalState({
      isOpen: false,
      canvasId: null,
      canvasTitle: null,
      isDeleting: false,
      showSuccess: false,
    })
  }

  // Handle ESC key to close delete modal
  useEffect(() => {
    if (!deleteModalState.isOpen || deleteModalState.isDeleting || deleteModalState.showSuccess) return

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setDeleteModalState({
          isOpen: false,
          canvasId: null,
          canvasTitle: null,
          isDeleting: false,
          showSuccess: false,
        })
      }
    }

    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [deleteModalState.isOpen, deleteModalState.isDeleting, deleteModalState.showSuccess])

  // Filter and sort canvases
  const processedCanvases = useMemo(() => {
    // Use trashed canvases when trash filter is active
    const sourceCanvases = activeFilter === 'trash' ? trashedCanvases : canvases

    let result = sourceCanvases.filter((canvas) =>
      canvas.title.toLowerCase().includes(searchQuery.toLowerCase())
    )

    if (activeFilter === 'favorites') {
      result = result.filter(c => favoriteIds.has(c.id))
    }

    // Sort based on filter
    if (activeFilter === 'trash') {
      // Sort trashed items by archived_at (most recently deleted first)
      result.sort((a, b) => {
        const aDate = a.archived_at ? new Date(a.archived_at).getTime() : 0
        const bDate = b.archived_at ? new Date(b.archived_at).getTime() : 0
        return bDate - aDate
      })
    } else if (activeFilter === 'recent') {
      result.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    } else {
      // Default sort (e.g. created_at or updated_at)
      result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    }

    return result
  }, [canvases, trashedCanvases, searchQuery, activeFilter, favoriteIds])

  // Format date for display
  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    })
  }

  // Calculate days remaining until permanent deletion
  const getDaysUntilPermanentDeletion = (archivedAt: string | null | undefined): number => {
    if (!archivedAt) return 15
    const archivedDate = new Date(archivedAt)
    const now = new Date()
    const daysSinceArchived = Math.floor((now.getTime() - archivedDate.getTime()) / (1000 * 60 * 60 * 24))
    return Math.max(0, 15 - daysSinceArchived)
  }

  // Handle restore from trash
  const handleRestoreCanvas = async (e: React.MouseEvent, canvasId: string) => {
    e.stopPropagation()
    try {
      await restoreCanvas(canvasId)
      // Refresh both regular and trashed canvases
      const userCanvases = await getCanvases()
      setCanvases(userCanvases)
      if (activeFilter === 'trash') {
        const trashed = await getTrashedCanvases()
        setTrashedCanvases(trashed)
      }
    } catch (error) {
      console.error('Error restoring canvas:', error)
    }
  }

  // User details
  const displayEmail = userEmail || 'User'
  const resolvedFullName = googleFullName || userProfile?.full_name || displayEmail || 'User'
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

  if (authError) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-black flex items-center justify-center">
        <div className="text-center p-8 bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-800 max-w-sm w-full mx-4">
          <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Authentication Required</h3>
          <p className="text-gray-600 dark:text-gray-400 mb-6">You need to sign in to access your canvases.</p>
          <div className="flex justify-center">
            <div className="w-6 h-6 border-2 border-purple-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        </div>
      </div>
    )
  }

  if (isLoading) {
    return <LoadingScreen message="Loading canvases..." />
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 font-sans transition-colors duration-300">
      <div className="flex-1 p-6 md:p-10 max-w-7xl mx-auto w-full">

        {/* Header Section */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight mb-2 text-gray-900 dark:text-white">
              Canvases
            </h1>
            <p className="text-gray-500 dark:text-gray-400 text-base">
              Manage and organize your creative flows
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Search Bar - Desktop */}
            <div className="hidden md:block relative w-64 group">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <FiSearch className="h-4 w-4 text-gray-400 group-focus-within:text-purple-500 transition-colors" />
              </div>
              <input
                type="text"
                placeholder="Search workflows..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="
                  block w-full pl-10 pr-4 py-2
                  bg-white dark:bg-gray-800
                  border border-gray-200 dark:border-gray-700
                  rounded-lg shadow-sm
                  text-sm text-gray-900 dark:text-gray-100 
                  placeholder-gray-400 dark:placeholder-gray-500
                  focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500
                  transition-all duration-200
                "
              />
            </div>

            <ThemeToggle />

            <button
              onClick={handleCreateCanvas}
              disabled={isCreating}
              className="
                bg-purple-600 hover:bg-purple-700 active:bg-purple-800
                text-white shadow-lg shadow-purple-900/20
                px-4 py-2 rounded-lg
                flex items-center gap-2
                disabled:opacity-70 disabled:cursor-not-allowed disabled:transform-none
                transition-all duration-200 hover:-translate-y-0.5
                text-sm font-semibold
              "
            >
              {isCreating ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <FiPlus className="w-4 h-4" />
              )}
              <span>{isCreating ? 'Creating...' : 'New Canvas'}</span>
            </button>

            {/* User Avatar - Replaces Sign Out */}
            <div
              className="relative ml-2 cursor-pointer group"
              onClick={() => setShowProfileModal(true)}
            >
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center text-white font-semibold shadow-md border-2 border-transparent group-hover:border-purple-300 transition-all">
                <FiUser className="w-5 h-5" />
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Search */}
        <div className="md:hidden mb-6 relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <FiSearch className="h-4 w-4 text-gray-400" />
          </div>
          <input
            type="text"
            placeholder="Search workflows..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="
                block w-full pl-10 pr-4 py-2.5
                bg-white dark:bg-gray-800
                border border-gray-200 dark:border-gray-700
                rounded-lg shadow-sm
                text-sm text-gray-900 dark:text-gray-100 
                placeholder-gray-400 dark:placeholder-gray-500
                focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500
              "
          />
        </div>

        {/* Filters/Stats Bar */}
        <div className="flex items-center justify-between mb-6 overflow-x-auto pb-2 scrollbar-none">
          <div className="flex gap-2">
            <button
              onClick={() => setActiveFilter('all')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors ${activeFilter === 'all'
                ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/50'
                : 'bg-transparent hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 border-transparent'
                }`}
            >
              All Flows <span className="ml-1 opacity-70">({canvases?.length || 0})</span>
            </button>
            <button
              onClick={() => setActiveFilter('recent')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors ${activeFilter === 'recent'
                ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/50'
                : 'bg-transparent hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 border-transparent'
                }`}
            >
              Recent
            </button>
            <button
              onClick={() => setActiveFilter('favorites')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors ${activeFilter === 'favorites'
                ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/50'
                : 'bg-transparent hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 border-transparent'
                }`}
            >
              Favorites <span className="ml-1 opacity-70">({favoriteIds.size})</span>
            </button>
            <button
              onClick={() => setActiveFilter('trash')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors ${activeFilter === 'trash'
                ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/50'
                : 'bg-transparent hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 border-transparent'
                }`}
            >
              <FiTrash2 className="inline w-4 h-4 mr-1" />
              Trash <span className="ml-1 opacity-70">({trashedCanvases?.length || 0})</span>
            </button>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-gray-400">
            <button className="p-1.5 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
              <FiGrid className="w-4 h-4" />
            </button>
            <button className="p-1.5 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
              <FiLayout className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Canvas Grid */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="
            grid grid-cols-1 gap-4
            sm:grid-cols-2
            lg:grid-cols-3
            xl:grid-cols-4
          "
        >
          <AnimatePresence>
            {processedCanvases.map((canvas) => (
              <motion.div
                key={canvas.id}
                layout
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                onClick={activeFilter === 'trash' ? undefined : () => router.push(`/canvas/${canvas.id}`)}
                className={`group relative flex flex-col bg-white dark:bg-gray-800 border rounded-xl overflow-hidden transition-all duration-200 ${activeFilter === 'trash'
                  ? 'border-red-200 dark:border-red-800/50 cursor-default opacity-75'
                  : 'border-gray-200 dark:border-gray-700 cursor-pointer hover:border-purple-500/50 hover:shadow-lg hover:shadow-purple-500/5'
                  }`}
              >
                <div className="p-5 flex flex-col h-full">
                  <div className="flex items-start justify-between mb-3">
                    <div className={`
                      w-10 h-10 rounded-lg
                      flex items-center justify-center
                      ${activeFilter === 'trash'
                        ? 'bg-red-100 dark:bg-red-900/20 text-red-600 dark:text-red-400'
                        : 'bg-purple-100 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400'}
                    `}>
                      {activeFilter === 'trash' ? (
                        <FiTrash2 className="w-5 h-5" />
                      ) : (
                        <FiFolder className="w-5 h-5" />
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {activeFilter === 'trash' ? (
                        <button
                          onClick={(e) => handleRestoreCanvas(e, canvas.id)}
                          className="text-gray-400 hover:text-green-600 transition-colors p-1"
                          title="Restore canvas"
                        >
                          <FiRotateCw className="w-5 h-5" />
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={(e) => toggleFavorite(e, canvas.id)}
                            className="text-gray-400 hover:text-red-500 transition-colors p-1"
                            title={favoriteIds.has(canvas.id) ? 'Remove from favorites' : 'Add to favorites'}
                          >
                            <FiHeart className={`w-5 h-5 ${favoriteIds.has(canvas.id) ? 'fill-red-500 text-red-500' : ''}`} />
                          </button>
                          <button
                            onClick={(e) => handleDeleteClick(e, canvas.id, canvas.title)}
                            className="text-gray-400 hover:text-red-600 transition-colors p-1"
                            title="Delete canvas"
                          >
                            <FiTrash2 className="w-5 h-5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 text-left">
                    <h3 className={`text-base font-semibold truncate mb-1 transition-colors ${activeFilter === 'trash'
                      ? 'text-gray-600 dark:text-gray-400'
                      : 'text-gray-900 dark:text-gray-100 group-hover:text-purple-600 dark:group-hover:text-purple-400'
                      }`}>
                      {canvas.title}
                    </h3>

                    <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                      {activeFilter === 'trash' ? (
                        <>
                          <div className="flex items-center gap-1">
                            <FiClock className="w-3 h-3" />
                            <span>Deleted {formatDate(new Date(canvas.archived_at || canvas.updated_at))}</span>
                          </div>
                          <div className="flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                            <span>
                              {getDaysUntilPermanentDeletion(canvas.archived_at) > 0
                                ? `${getDaysUntilPermanentDeletion(canvas.archived_at)} days left`
                                : 'Expired'}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center gap-1">
                          <FiClock className="w-3 h-3" />
                          <span>{formatDate(new Date(canvas.updated_at))}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>

        {/* Empty State */}
        {processedCanvases.length === 0 && !isLoading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center py-20 bg-white/50 dark:bg-gray-800/50 rounded-2xl border border-dashed border-gray-300 dark:border-gray-700"
          >
            <div className="
              w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-2xl
              flex items-center justify-center
              mx-auto mb-4 stroke-1
            ">
              <FiFolder className="w-8 h-8 text-gray-400 dark:text-gray-500" />
            </div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-1">
              {searchQuery
                ? 'No flows found'
                : activeFilter === 'favorites'
                  ? 'No favorites yet'
                  : activeFilter === 'trash'
                    ? 'Trash is empty'
                    : 'Ready to start flowing?'}
            </h3>
            <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-sm mx-auto text-sm">
              {searchQuery
                ? `We couldn't find any canvases matching "${searchQuery}".`
                : activeFilter === 'favorites'
                  ? 'Mark canvases as favorites to see them here.'
                  : activeFilter === 'trash'
                    ? 'Deleted canvases will appear here and be permanently deleted after 15 days.'
                    : 'Create your first canvas to begin mapping your ideas.'
              }
            </p>
            {!searchQuery && activeFilter !== 'favorites' && activeFilter !== 'trash' && (
              <button
                onClick={handleCreateCanvas}
                disabled={isCreating}
                className="
                  bg-purple-600 text-white
                  px-6 py-2.5 rounded-lg
                  hover:bg-purple-700 active:scale-95
                  transition-all duration-200
                  font-medium shadow-lg shadow-purple-900/20 text-sm
                "
              >
                {isCreating ? 'Creating...' : 'Create First Canvas'}
              </button>
            )}
            {activeFilter === 'favorites' && (
              <button
                onClick={() => setActiveFilter('all')}
                className="
                    text-purple-600 hover:text-purple-500 text-sm font-medium
                "
              >
                Go back to all flows
              </button>
            )}
            {activeFilter === 'trash' && (
              <button
                onClick={() => setActiveFilter('all')}
                className="
                    text-purple-600 hover:text-purple-500 text-sm font-medium
                "
              >
                Go back to all flows
              </button>
            )}
          </motion.div>
        )}

        {/* User Profile Modal */}
        {showProfileModal && (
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
        )}

        {/* Delete Confirmation Modal */}
        {deleteModalState.isOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center">
            {/* Backdrop */}
            <div
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
              onClick={!deleteModalState.isDeleting ? handleDeleteCancel : undefined}
            />

            {/* Modal */}
            <div className="relative bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
              {deleteModalState.showSuccess ? (
                /* Success State */
                <div className="p-6">
                  <div className="flex flex-col items-center justify-center text-center py-4">
                    <div className="w-16 h-16 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center mb-4">
                      <FiCheckCircle className="w-8 h-8 text-green-600 dark:text-green-400" />
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
                      Canvas Deleted
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      The canvas has been successfully deleted.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Header */}
                  <div className="bg-red-50 dark:bg-red-900/20 px-6 py-4 border-b border-red-100 dark:border-red-800">
                    <div className="flex items-center gap-3">
                      <div className="shrink-0 w-10 h-10 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center">
                        <FiTrash2 className="w-5 h-5 text-red-600 dark:text-red-400" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                          Delete Canvas?
                        </h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          This action cannot be undone
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Content */}
                  <div className="px-6 py-4">
                    {deleteModalState.isDeleting ? (
                      /* Loading State */
                      <div className="flex flex-col items-center justify-center py-8">
                        <div className="w-12 h-12 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mb-4"></div>
                        <p className="text-gray-700 dark:text-gray-300">
                          Deleting canvas...
                        </p>
                      </div>
                    ) : (
                      <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                        Are you sure you want to delete <span className="font-semibold text-red-600 dark:text-red-400">&quot;{deleteModalState.canvasTitle}&quot;</span>?
                        This will permanently remove the canvas and all its content.
                      </p>
                    )}

                    {!deleteModalState.isDeleting && (
                      <div className="mt-4 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                        <div className="flex gap-2">
                          <svg
                            className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                            fill="currentColor"
                            viewBox="0 0 20 20"
                          >
                            <path
                              fillRule="evenodd"
                              d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                              clipRule="evenodd"
                            />
                          </svg>
                          <p className="text-sm text-amber-800 dark:text-amber-200">
                            All nodes, edges, and data in this canvas will be permanently removed.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  {!deleteModalState.isDeleting && (
                    <div className="px-6 py-4 bg-gray-50 dark:bg-gray-900/50 border-t border-gray-200 dark:border-gray-700 flex items-center justify-end gap-3">
                      <button
                        onClick={handleDeleteCancel}
                        className="px-4 py-2 text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleDeleteConfirm}
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors font-medium shadow-sm hover:shadow-md flex items-center gap-2"
                      >
                        <FiTrash2 className="w-4 h-4" />
                        Delete Canvas
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
