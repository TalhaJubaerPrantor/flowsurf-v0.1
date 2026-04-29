'use client'

import { Sun } from 'lucide-react'
import { useThemeStore } from '@/lib/stores/theme-store'

export default function ThemeToggle() {
  const setTheme = useThemeStore((state) => state.setTheme)
  
  // Determine if dark mode is active (either explicitly set or system preference)
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme)
  const isDarkMode = resolvedTheme === 'dark'

  const handleToggle = () => {
    // Toggle between light and dark (removing system option for simplicity)
    setTheme(isDarkMode ? 'light' : 'dark')
  }

  return (
    <button
      onClick={handleToggle}
      className="w-full flex items-center justify-between p-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
    >
      <div className="flex items-center gap-2">
        <Sun className="w-4 h-4 text-gray-600 dark:text-gray-400" />
        <div className="text-left">
          <div className="text-sm text-gray-700 dark:text-gray-300">
            {isDarkMode ? 'Dark Mode' : 'Light Mode'}
          </div>
        </div>
      </div>
      
      {/* Toggle Switch */}
      <div className={`w-9 h-5 rounded-full transition-colors ${
        isDarkMode ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
      }`}>
        <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform ${
          isDarkMode ? 'translate-x-4 mt-0.5 ml-0.5' : 'translate-x-0.5 mt-0.5'
        }`} />
      </div>
    </button>
  )
}
