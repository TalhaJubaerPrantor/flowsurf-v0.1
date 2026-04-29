'use client'

import { createBoundStore } from './create-store'

export type Theme = 'system' | 'light' | 'dark'

interface ThemeState {
  theme: Theme
  setTheme: (theme: Theme) => void
  resolvedTheme: 'light' | 'dark'
  setResolvedTheme: (resolvedTheme: 'light' | 'dark') => void
}

const STORAGE_KEY = 'theme-preference'

// Helper to get initial theme from localStorage (SSR-safe)
const getStoredTheme = (): Theme => {
  if (typeof window === 'undefined') return 'system'
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored
    }
  } catch (error) {
    console.error('Failed to load theme from localStorage:', error)
  }
  return 'system'
}

// Helper to detect system theme preference
export const getSystemTheme = (): 'light' | 'dark' => {
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export const useThemeStore = createBoundStore<ThemeState>((set) => ({
  theme: getStoredTheme(),
  resolvedTheme: 'light', // Will be set by ThemeProvider on mount
  
  setTheme: (theme: Theme) => {
    set({ theme })
    
    // Persist to localStorage
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch (error) {
      console.error('Failed to save theme to localStorage:', error)
    }
  },
  
  setResolvedTheme: (resolvedTheme: 'light' | 'dark') => {
    set({ resolvedTheme })
  },
}))

