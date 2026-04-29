'use client'

import { createBoundStore } from './create-store'

export type AuthView = 'signup' | 'signin' | 'reset'
export type AuthAction = 'email-signup' | 'email-signin' | 'google' | 'password-reset'

interface AuthUIState {
  view: AuthView
  pendingAction: AuthAction | null
  error: string | null
  successMessage: string | null
  setView: (view: AuthView) => void
  startAction: (action: AuthAction) => void
  resolveAction: (options?: { error?: string | null; successMessage?: string | null }) => void
  setError: (error: string | null) => void
  clearFeedback: () => void
  reset: () => void
}

const initialState: Omit<
  AuthUIState,
  'setView' | 'startAction' | 'resolveAction' | 'setError' | 'clearFeedback' | 'reset'
> = {
  view: 'signup',
  pendingAction: null,
  error: null,
  successMessage: null,
}

export const useAuthUIStore = createBoundStore<AuthUIState>((set) => ({
  ...initialState,
  setView: (view) =>
    set(() => ({
      view,
      error: null,
      successMessage: null,
    })),
  startAction: (action) =>
    set(() => ({
      pendingAction: action,
      error: null,
      successMessage: null,
    })),
  resolveAction: (options) =>
    set((state) => ({
      pendingAction: null,
      error: options?.error ?? null,
      successMessage: options?.successMessage ?? state.successMessage,
    })),
  setError: (error) =>
    set(() => ({
      error,
      pendingAction: null,
    })),
  clearFeedback: () =>
    set(() => ({
      error: null,
      successMessage: null,
    })),
  reset: () =>
    set(() => ({
      ...initialState,
    })),
}))
