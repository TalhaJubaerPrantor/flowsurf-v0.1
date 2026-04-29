'use client'

import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/shim/with-selector'
import {
  createStore as createVanillaStore,
  type StateCreator,
  type StoreApi,
} from 'zustand/vanilla'

type EqualityFn<T> = (a: T, b: T) => boolean

type BoundStoreHook<TState> = {
  (): TState
  <Selected>(
    selector: (state: TState) => Selected,
    equalityFn?: EqualityFn<Selected>
  ): Selected
} & StoreApi<TState>

/**
 * Helper for creating a vanilla store with a bound React hook.
 * Keeps Zustand initialization colocated while allowing SSR-safe access to the store API.
 */
export function createBoundStore<TState>(
  initializer: StateCreator<TState>
): BoundStoreHook<TState> {
  const store = createVanillaStore(initializer)

  const useBoundStore = ((selector?: unknown, equalityFn?: unknown) => {
    const finalSelector =
      typeof selector === 'function'
        ? (selector as (state: TState) => unknown)
        : (state: TState) => state

    return useSyncExternalStoreWithSelector(
      store.subscribe,
      store.getState,
      store.getState,
      finalSelector,
      equalityFn as EqualityFn<unknown> | undefined
    )
  }) as BoundStoreHook<TState>

  useBoundStore.getState = store.getState
  useBoundStore.setState = store.setState
  useBoundStore.subscribe = store.subscribe

  return useBoundStore
}

export type { StateCreator, StoreApi }
