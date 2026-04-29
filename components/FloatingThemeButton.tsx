'use client'

import { useState, useEffect, useRef } from 'react'
import { Sun, Moon, Monitor, Check } from 'lucide-react'
import { useThemeStore, type Theme } from '@/lib/stores/theme-store'

export default function FloatingThemeButton() {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const theme = useThemeStore((state) => state.theme)
  const setTheme = useThemeStore((state) => state.setTheme)

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  const handleThemeChange = (newTheme: Theme) => {
    setTheme(newTheme)
    setIsOpen(false)
  }

  const themeOptions = [
    { value: 'system' as Theme, label: 'System', icon: Monitor },
    { value: 'light' as Theme, label: 'Light', icon: Sun },
    { value: 'dark' as Theme, label: 'Dark', icon: Moon },
  ]

  const currentThemeOption = themeOptions.find((opt) => opt.value === theme)
  const CurrentIcon = currentThemeOption?.icon || Monitor

  return (
    <div
      className="fixed bottom-6 right-6 z-[9999]"
      ref={dropdownRef}
    >
      {/* Dropdown Menu (appears above button) */}
      {isOpen && (
        <div
          className="
            absolute bottom-full right-0 mb-2
            w-40
            bg-white dark:bg-gray-900
            border border-gray-200 dark:border-gray-700
            rounded-xl shadow-xl
            backdrop-blur-xl
            overflow-hidden
          "
        >
          {themeOptions.map((option) => {
            const Icon = option.icon
            const isActive = theme === option.value

            return (
              <button
                key={option.value}
                onClick={() => handleThemeChange(option.value)}
                className="
                  w-full flex items-center gap-3 px-4 py-2.5
                  text-sm font-medium
                  text-gray-700 dark:text-gray-300
                  hover:bg-gray-100 dark:hover:bg-gray-800
                  transition-colors duration-150
                  first:rounded-t-xl last:rounded-b-xl
                "
              >
                <Icon className="w-4 h-4" />
                <span className="flex-1 text-left">{option.label}</span>
                {isActive && <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
              </button>
            )
          })}
        </div>
      )}

      {/* Floating Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="
          flex items-center justify-center
          w-14 h-14
          bg-white dark:bg-gray-900
          border border-gray-200 dark:border-gray-700
          rounded-full shadow-lg
          text-gray-700 dark:text-gray-300
          hover:shadow-xl hover:scale-105
          active:scale-95
          transition-all duration-200
          focus:outline-none focus:ring-2 focus:ring-indigo-500/50
        "
        aria-label="Toggle theme"
      >
        <CurrentIcon className="w-5 h-5" />
      </button>
    </div>
  )
}

