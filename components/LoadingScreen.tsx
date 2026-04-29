'use client'

import { useState, useEffect } from 'react'

const TIPS = [
  'Press space and use mouse to move the whole canvas.',
  'You can drag flows from the left sidebar',
  'You can see multiple connectors when you hover a node',
]

interface LoadingScreenProps {
  message?: string
}

export default function LoadingScreen({ message = 'Loading...' }: LoadingScreenProps) {
  const [currentTip, setCurrentTip] = useState(TIPS[0])

  useEffect(() => {
    // Select a random tip on mount
    const randomIndex = Math.floor(Math.random() * TIPS.length)
    setCurrentTip(TIPS[randomIndex])

    // Change tip every 3 seconds
    const interval = setInterval(() => {
      const randomIndex = Math.floor(Math.random() * TIPS.length)
      setCurrentTip(TIPS[randomIndex])
    }, 3000)

    return () => clearInterval(interval)
  }, [])

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
      <div className="text-center max-w-2xl px-6 w-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600 dark:border-purple-400 mx-auto mb-6"></div>
        <p className="text-gray-600 dark:text-gray-400 mb-8 text-lg">{message}</p>
        
        {/* Tip section */}
        <div className="mt-8 pt-8 border-t border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-3 justify-center overflow-x-auto">
            <svg
              className="w-6 h-6 text-purple-600 dark:text-purple-400 flex-shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <p className="text-lg md:text-xl text-gray-700 dark:text-gray-300 transition-opacity duration-500 whitespace-nowrap">
              {currentTip}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

