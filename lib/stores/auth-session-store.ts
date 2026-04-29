'use client'

import type { Session, User } from '@supabase/supabase-js'
import { createBoundStore } from './create-store'

type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated'

interface AuthSessionState {
  session: Session | null
  user: User | null
  status: AuthStatus
  error: string | null
  lastChecked: number | null
  setSession: (session: Session | null) => void
  setStatus: (status: AuthStatus) => void
  setError: (error: string | null) => void
  markChecked: () => void
  reset: () => void
}

const initialState: Omit<AuthSessionState, 'setSession' | 'setStatus' | 'setError' | 'markChecked' | 'reset'> =
  {
    session: null,
    user: null,
    status: 'idle',
    error: null,
    lastChecked: null,
  }

export const useAuthSessionStore = createBoundStore<AuthSessionState>((set) => ({
  ...initialState,
  setSession: (session) =>
    set(() => ({
      session,
      user: session?.user ?? null,
      status: session ? 'authenticated' : 'unauthenticated',
      error: null,
      lastChecked: Date.now(),
    })),
  setStatus: (status) =>
    set(() => ({
      status,
    })),
  setError: (error) =>
    set(() => ({
      error,
    })),
  markChecked: () =>
    set((state) => ({
      lastChecked: Date.now(),
      status: state.status === 'idle' ? 'unauthenticated' : state.status,
    })),
  reset: () =>
    set(() => ({
      ...initialState,
    })),
}))

export type { AuthStatus }
