/**
 * Persistence Utilities
 * 
 * Provides localStorage persistence and server sync hooks for Zustand stores.
 * Includes debouncing to prevent excessive writes and optimistic updates.
 */

export interface PersistConfig {
  key: string
  debounceMs?: number
  syncToServer?: boolean
  serverSyncUrl?: string
}

/**
 * Persist state to localStorage
 */
export const persistToLocal = <T = unknown>(key: string, getStateFn: () => T): void => {
  try {
    const payload = JSON.stringify(getStateFn())
    localStorage.setItem(key, payload)
  } catch (e) {
    console.warn(`Failed to persist to localStorage [${key}]:`, e)
  }
}

/**
 * Load state from localStorage
 */
export const loadFromLocal = <T = unknown>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch (e) {
    console.warn(`Failed to load from localStorage [${key}]:`, e)
    return null
  }
}

/**
 * Clear persisted state from localStorage
 */
export const clearFromLocal = (key: string): void => {
  try {
    localStorage.removeItem(key)
  } catch (e) {
    console.warn(`Failed to clear from localStorage [${key}]:`, e)
  }
}

/**
 * Debounce utility for batch persistence
 */
export const debounce = <T extends (...args: any[]) => any>(
  fn: T,
  ms: number
): ((...args: Parameters<T>) => void) => {
  let timeoutId: NodeJS.Timeout | null = null

  return (...args: Parameters<T>) => {
    if (timeoutId) {
      clearTimeout(timeoutId)
    }

    timeoutId = setTimeout(() => {
      fn(...args)
      timeoutId = null
    }, ms)
  }
}

/**
 * Create a persistence subscription for a Zustand store
 * Returns an unsubscribe function
 * 
 * Usage in component:
 * ```tsx
 * useEffect(() => {
 *   const unsub = createPersistSubscription(
 *     useFocusModeStore,
 *     'flowsurf_focus',
 *     (s) => ({ expandedNodes: s.expandedNodes, splitModeState: s.splitModeState }),
 *     { debounceMs: 300 }
 *   )
 *   return unsub
 * }, [])
 * ```
 */
export const createPersistSubscription = <T, U>(
  store: { subscribe: (selector: (state: T) => U, callback: (state: U) => void) => () => void },
  key: string,
  selector: (state: T) => U,
  config: Omit<PersistConfig, 'key'> = {}
): (() => void) => {
  const { debounceMs = 300, syncToServer = false, serverSyncUrl } = config

  const debouncedPersist = debounce((state: U) => {
    persistToLocal(key, () => state)

    // Server sync hook (if enabled)
    if (syncToServer && serverSyncUrl) {
      syncToServerAsync(key, state, serverSyncUrl).catch(err => {
        console.warn('Server sync failed:', err)
      })
    }
  }, debounceMs)

  return store.subscribe(selector, debouncedPersist)
}

/**
 * Sync state to server (optimistic)
 * This is a placeholder - implement your server API logic here
 */
export const syncToServerAsync = async <T>(
  key: string,
  state: T,
  url: string
): Promise<void> => {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        key,
        state,
        timestamp: Date.now()
      })
    })

    if (!response.ok) {
      throw new Error(`Server sync failed: ${response.statusText}`)
    }
  } catch (error) {
    throw error
  }
}

/**
 * Load state from server
 * This is a placeholder - implement your server API logic here
 */
export const loadFromServerAsync = async <T>(
  key: string,
  url: string
): Promise<T | null> => {
  try {
    const response = await fetch(`${url}?key=${encodeURIComponent(key)}`)

    if (!response.ok) {
      throw new Error(`Server load failed: ${response.statusText}`)
    }

    const data = await response.json()
    return data.state as T
  } catch (error) {
    console.warn('Failed to load from server:', error)
    return null
  }
}

/**
 * Merge local and server state (conflict resolution)
 * Strategy: Last-Write-Wins (LWW) based on timestamp
 */
export const mergeStates = <T extends { timestamp?: number }>(
  localState: T | null,
  serverState: T | null
): T | null => {
  if (!localState && !serverState) return null
  if (!localState) return serverState
  if (!serverState) return localState

  // Use timestamps for conflict resolution
  const localTime = localState.timestamp || 0
  const serverTime = serverState.timestamp || 0

  return localTime > serverTime ? localState : serverState
}

/**
 * Initialize persistence with server sync
 * 
 * Usage:
 * ```tsx
 * useEffect(() => {
 *   const unsub = initializePersistence(
 *     useFocusModeStore,
 *     {
 *       key: 'flowsurf_focus',
 *       debounceMs: 300,
 *       syncToServer: true,
 *       serverSyncUrl: '/api/state/sync'
 *     },
 *     (s) => ({
 *       expandedNodes: s.expandedNodes,
 *       splitModeState: s.splitModeState,
 *       timestamp: Date.now()
 *     })
 *   )
 *   return unsub
 * }, [])
 * ```
 */
export const initializePersistence = async <T, U extends { timestamp?: number }>(
  store: {
    subscribe: (selector: (state: T) => U, callback: (state: U) => void) => () => void
    setState: (partial: Partial<T>) => void
  },
  config: PersistConfig,
  selector: (state: T) => U
): Promise<() => void> => {
  const { key, syncToServer = false, serverSyncUrl } = config

  // Load initial state
  const localState = loadFromLocal<U>(key)
  let serverState: U | null = null

  if (syncToServer && serverSyncUrl) {
    serverState = await loadFromServerAsync<U>(key, serverSyncUrl)
  }

  // Merge and apply
  const mergedState = mergeStates(localState, serverState)
  if (mergedState) {
    store.setState(mergedState as unknown as Partial<T>)
  }

  // Subscribe to changes
  return createPersistSubscription(store, key, selector, config)
}

/**
 * Batch persistence for multiple stores
 * Useful when you want to persist multiple stores together
 */
export const createBatchPersist = (
  stores: Array<{
    store: { getState: () => unknown; subscribe: (callback: (state: unknown) => void) => () => void };
    key: string;
    selector: (state: unknown) => unknown;
    config?: Omit<PersistConfig, 'key'>;
  }>,
  debounceMs: number = 300
): (() => void) => {
  const unsubscribers = stores.map(({ store, key, selector, config = {} }) => {
    return createPersistSubscription(store, key, selector, { ...config, debounceMs })
  })

  // Return a function that unsubscribes all
  return () => {
    unsubscribers.forEach(unsub => unsub())
  }
}
