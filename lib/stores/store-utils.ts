'use client'

import { useEffect, useRef, useState } from 'react'
import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/shim/with-selector'
import type { StoreApi } from 'zustand'

type EqualityFn<T> = (a: T, b: T) => boolean

export function useIsHydrated(): boolean {
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
    setIsHydrated(true)
  }, [])

  return isHydrated
}

/**
 * Reads from a store while avoiding hydration mismatches.
 * Falls back to server snapshot until the component hydrates.
 */
export function useHydratedStore<TState, Selected>(
  store: StoreApi<TState>,
  selector: (state: TState) => Selected,
  equalityFn?: EqualityFn<Selected>
): Selected {
  const snapshotRef = useRef(selector(store.getState()))
  const selectedState = useSyncExternalStoreWithSelector(
    store.subscribe,
    store.getState,
    store.getState,
    selector,
    equalityFn
  )
  const isHydrated = useIsHydrated()

  return isHydrated ? selectedState : snapshotRef.current
}

export { shallow } from 'zustand/shallow'
