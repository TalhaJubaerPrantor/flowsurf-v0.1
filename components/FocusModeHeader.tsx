/**
 * FocusModeHeader - Header for focus mode and split mode
 * 
 * Features:
 * - Theme toggler (System/Light/Dark)
 * - Exit button to close focus mode
 * - Minimal design that doesn't distract from content
 * - Responsive and dark mode support
 */

'use client'

import { useState, useEffect, useRef } from 'react'
import { Sun, Moon, Monitor, Check, X } from 'lucide-react'
import { useThemeStore, type Theme } from '@/lib/stores/theme-store'

interface FocusModeHeaderProps {
    onExit: () => void
}

export const FocusModeHeader: React.FC<FocusModeHeaderProps> = ({
    onExit,
}) => {
    const [isThemeDropdownOpen, setIsThemeDropdownOpen] = useState(false)
    const dropdownRef = useRef<HTMLDivElement>(null)
    const theme = useThemeStore((state) => state.theme)
    const setTheme = useThemeStore((state) => state.setTheme)

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsThemeDropdownOpen(false)
            }
        }

        if (isThemeDropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside)
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
        }
    }, [isThemeDropdownOpen])

    const handleThemeChange = (newTheme: Theme) => {
        setTheme(newTheme)
        setIsThemeDropdownOpen(false)
    }

    const themeOptions = [
        { value: 'system' as Theme, label: 'System', icon: Monitor },
        { value: 'light' as Theme, label: 'Light', icon: Sun },
        { value: 'dark' as Theme, label: 'Dark', icon: Moon },
    ]

    const currentThemeOption = themeOptions.find((opt) => opt.value === theme)
    const CurrentIcon = currentThemeOption?.icon || Monitor

    return (
        <div className="h-12 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-4 flex items-center justify-between relative z-[9999]">
            {/* Left side - Theme Toggle */}
            <div className="relative" ref={dropdownRef}>
                <button
                    onClick={() => setIsThemeDropdownOpen(!isThemeDropdownOpen)}
                    className="
            flex items-center gap-2 px-3 py-1.5 rounded-lg
            text-gray-700 dark:text-gray-300
            hover:bg-gray-100 dark:hover:bg-gray-700
            transition-colors duration-200
            focus:outline-none focus:ring-2 focus:ring-indigo-500/50
          "
                    aria-label="Toggle theme"
                    title="Change theme"
                >
                    <CurrentIcon className="w-4 h-4" />
                    <span className="text-sm font-medium">{currentThemeOption?.label}</span>
                </button>

                {/* Theme Dropdown Menu */}
                {isThemeDropdownOpen && (
                    <div
                        className="
              absolute top-full left-0 mt-2
              w-40
              bg-white dark:bg-gray-900
              border border-gray-200 dark:border-gray-700
              rounded-xl shadow-lg
              backdrop-blur-xl
              overflow-hidden
              z-[10000]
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
            </div>

            {/* Right side - Exit Button */}
            <button
                onClick={onExit}
                className="
          p-2 rounded-lg
          text-gray-600 dark:text-gray-400
          hover:bg-red-50 dark:hover:bg-red-900/20
          hover:text-red-600 dark:hover:text-red-400
          transition-colors duration-200
          focus:outline-none focus:ring-2 focus:ring-red-500/50
        "
                aria-label="Exit focus mode"
                title="Exit focus mode (ESC)"
            >
                <X className="w-5 h-5" />
            </button>
        </div>
    )
}

export default FocusModeHeader
