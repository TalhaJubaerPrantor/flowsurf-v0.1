'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuthSessionStore } from '@/lib/stores/auth-session-store'
import { shallow } from '@/lib/stores'
import ThemeToggle from './ThemeToggle'

export default function FloatingNavbar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const router = useRouter()
  const { user, status } = useAuthSessionStore(
    (state) => ({
      user: state.user,
      status: state.status,
    }),
    shallow
  )

  const isAuthenticated = status === 'authenticated' && !!user
  const primaryCtaHref = isAuthenticated ? '/' : '/auth'
  const primaryCtaLabel = isAuthenticated ? 'Open Workspace' : 'Sign In'

  const handlePrimaryAction = () => {
    router.push(primaryCtaHref)
    setMenuOpen(false)
  }

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10)
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <nav
      className={`fixed top-4 left-1/2 -translate-x-1/2 z-50
        w-[98%] md:w-[92%] max-w-7xl
        rounded-2xl border backdrop-blur-xl
        transition-all duration-500 ease-in-out
        flex items-center justify-between px-8 py-3
        ${scrolled
          ? 'bg-white/80 border-gray-300 shadow-xl'
          : 'bg-white/50 border-gray-200 shadow-md'
        }
        dark:bg-gray-900/70 dark:border-gray-700 dark:shadow-gray-900/50
      `}
    >
      {/* Logo Section */}
      <Link href='/' className="flex items-center gap-2 select-none">

        <span className="text-xl font-semibold text-gray-900 dark:text-white">
          FlowSurf
        </span>
        <span className="bg-gradient-to-r from-indigo-600 to-purple-500 text-white text-xs font-semibold px-2 py-0.5 rounded-full">
          AI
        </span>

      </Link>

      {/* Desktop Menu */}
      <div className="hidden md:flex items-center gap-6 font-medium text-gray-700 dark:text-gray-300">
        <Link href="#" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition">Option1</Link>
        <Link href="#" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition">Option2</Link>

        <ThemeToggle />

        <button
          type="button"
          onClick={handlePrimaryAction}
          className="ml-4 px-5 py-2 rounded-xl 
          bg-gradient-to-r from-indigo-600 to-cyan-600 
          text-white font-semibold shadow-md hover:shadow-lg 
          hover:scale-105 active:scale-95 transition-all duration-200"
        >
          {primaryCtaLabel}
        </button>
      </div>

      {/* Mobile Menu Button */}
      <button
        onClick={() => setMenuOpen(!menuOpen)}
        className="md:hidden p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition"
      >
        <div className="flex flex-col justify-center w-5 h-5">
          {!menuOpen ? (
            <>
              <span className="block w-5 h-[2px] bg-gray-900 dark:bg-white mb-1"></span>
              <span className="block w-5 h-[2px] bg-gray-900 dark:bg-white mb-1"></span>
              <span className="block w-5 h-[2px] bg-gray-900 dark:bg-white"></span>
            </>
          ) : (
            <span className="text-2xl leading-none text-gray-900 dark:text-white">&times;</span>
          )}
        </div>
      </button>

      {/* Mobile Dropdown */}
      <div
        className={`absolute top-full left-0 w-full 
          bg-white dark:bg-gray-900/90 border border-gray-200 dark:border-gray-700 
          rounded-2xl mt-2 shadow-lg backdrop-blur-xl 
          flex flex-col items-center gap-3 py-4 
          transition-all duration-500 ease-in-out
          ${menuOpen
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 -translate-y-4 pointer-events-none'
          }
        `}
      >
        <Link href="#" className="text-gray-800 dark:text-gray-200 hover:text-indigo-600 dark:hover:text-indigo-400 transition">Option1</Link>
        <Link href="#" className="text-gray-800 dark:text-gray-200 hover:text-indigo-600 dark:hover:text-indigo-400 transition">Option2</Link>
        <button
          type="button"
          onClick={handlePrimaryAction}
          className="mt-2 px-5 py-2 rounded-xl 
          bg-gradient-to-r from-indigo-600 to-cyan-600 
          text-white font-semibold shadow-md hover:shadow-lg 
          hover:scale-105 active:scale-95 transition-all duration-200"
        >
          {primaryCtaLabel}
        </button>
      </div>
    </nav>
  )
}
