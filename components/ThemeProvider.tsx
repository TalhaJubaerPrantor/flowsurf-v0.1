'use client'

import { useEffect } from 'react'
import { useThemeStore, getSystemTheme } from '@/lib/stores/theme-store'

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useThemeStore((state) => state.theme)
  const setResolvedTheme = useThemeStore((state) => state.setResolvedTheme)

  useEffect(() => {
    // Function to update the resolved theme and apply dark class
    const updateTheme = (systemTheme?: 'light' | 'dark') => {
      const system = systemTheme ?? getSystemTheme()
      const resolved = theme === 'system' ? system : theme
      
      setResolvedTheme(resolved)
      
      // Apply or remove dark class on html element
      const root = document.documentElement
      if (resolved === 'dark') {
        root.classList.add('dark')
      } else {
        root.classList.remove('dark')
      }
    }

    // Initial theme application
    updateTheme()

    // Listen for system theme changes
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (e: MediaQueryListEvent) => {
      if (theme === 'system') {
        updateTheme(e.matches ? 'dark' : 'light')
      }
    }

    // Add listener
    mediaQuery.addEventListener('change', handleChange)

    // Cleanup
    return () => {
      mediaQuery.removeEventListener('change', handleChange)
    }
  }, [theme, setResolvedTheme])

  return <>{children}</>
}

