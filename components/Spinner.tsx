'use client'

import React from 'react'

interface SpinnerProps {
  size?: number
  className?: string
}

export const Spinner = ({ size = 16, className = '' }: SpinnerProps) => (
  <svg
    className={`animate-spin text-current ${className}`}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8v2a6 6 0 100 12v2a8 8 0 01-8-8z"
    />
  </svg>
)

export default Spinner

