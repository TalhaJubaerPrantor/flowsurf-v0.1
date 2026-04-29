'use client'

import { useEffect } from 'react'

export default function DynamicFavicon() {

  useEffect(() => {
    // Detect browser/system dark mode preference
    const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)')
    
    const updateFavicon = (isDark: boolean) => {
      const theme = isDark ? 'dark' : 'light'
      console.log('Browser theme:', theme)
      
      // Remove ALL existing favicon links
      const existingLinks = document.querySelectorAll("link[rel*='icon'], link[rel*='apple']")
      existingLinks.forEach(link => link.remove())

      // Use white icon on dark background, black icon on light background
      const faviconUrl = isDark ? '/fav_white.png' : '/fav_black.png'
      console.log('Selected favicon:', faviconUrl)
      
      // Create standard favicon
      const link = document.createElement('link')
      link.rel = 'icon'
      link.type = 'image/png'
      link.href = faviconUrl + '?v=' + Date.now()
      document.head.appendChild(link)

      // Create shortcut icon for better compatibility
      const shortcutLink = document.createElement('link')
      shortcutLink.rel = 'shortcut icon'
      shortcutLink.type = 'image/png'
      shortcutLink.href = faviconUrl + '?v=' + Date.now()
      document.head.appendChild(shortcutLink)
    }

    // Set initial favicon based on browser theme
    updateFavicon(darkModeQuery.matches)

    // Listen for browser theme changes
    const handleThemeChange = (e: MediaQueryListEvent) => {
      updateFavicon(e.matches)
    }

    darkModeQuery.addEventListener('change', handleThemeChange)

    return () => {
      darkModeQuery.removeEventListener('change', handleThemeChange)
    }
  }, [])

  return null
}
