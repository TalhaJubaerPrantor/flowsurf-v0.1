'use client'

import { useEffect, useTransition } from 'react'
import { useSearchParams } from 'next/navigation'
import { signInWithGoogle, signUpWithEmail, requestPasswordReset, signInWithEmail } from '@/lib/actions/auth'
import { useAuthUIStore } from '@/lib/stores/auth-ui-store'
import { useAuthSessionStore } from '@/lib/stores/auth-session-store'
import { shallow } from '@/lib/stores'
import { FiLoader, FiCheck, FiAlertCircle } from 'react-icons/fi'

export default function AuthPage() {
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const {
    view,
    pendingAction,
    error,
    successMessage,
    startAction,
    resolveAction,
    setError: setAuthUIError,
    clearFeedback,
    setView,
  } = useAuthUIStore(
    (state) => ({
      view: state.view,
      pendingAction: state.pendingAction,
      error: state.error,
      successMessage: state.successMessage,
      startAction: state.startAction,
      resolveAction: state.resolveAction,
      setError: state.setError,
      clearFeedback: state.clearFeedback,
      setView: state.setView,
    }),
    shallow
  )
  const { setStatus, setError: setSessionError } = useAuthSessionStore(
    (state) => ({
      setStatus: state.setStatus,
      setError: state.setError,
    }),
    shallow
  )

  const isSignUp = view !== 'signin'
  const isLoading = pendingAction !== null || isPending

  // Handle URL-based auth errors
  useEffect(() => {
    const errorParam = searchParams.get('error')
    const messageParam = searchParams.get('message')

    if (errorParam) {
      let errorMessage = 'Authentication failed. Please try again.'
      switch (errorParam) {
        case 'oauth_error':
          errorMessage = 'OAuth authentication failed. Please try again.'
          break
        case 'auth_callback_error':
          errorMessage = messageParam || 'Authentication callback failed. Please try again.'
          break
        case 'unexpected_error':
          errorMessage = 'An unexpected error occurred. Please try again.'
          break
        case 'no_code':
          errorMessage = 'Invalid authentication request. Please try again.'
          break
      }
      setAuthUIError(errorMessage)
      setSessionError(errorMessage)
      setStatus('unauthenticated')
    } else if (messageParam) {
      resolveAction({ successMessage: messageParam })
    } else {
      clearFeedback()
    }
  }, [clearFeedback, resolveAction, searchParams, setAuthUIError, setSessionError, setStatus])

  const handleEmailSignUp = async (formData: FormData) => {
    clearFeedback()
    startAction('email-signup')
    setStatus('loading')

    startTransition(async () => {
      try {
        await signUpWithEmail(formData)
        resolveAction()
        setStatus('authenticated')
      } catch (err: any) {
        const digest = (err as any)?.digest as string | undefined
        if (digest && digest.startsWith('NEXT_REDIRECT')) {
          return
        }
        const message = err instanceof Error ? err.message : 'An error occurred'
        if (message.includes('An account with this email already exists')) {
          setView('signin')
        }
        resolveAction({ error: message })
        setStatus('unauthenticated')
        setSessionError(message)
      }
    })
  }

  const handleEmailLogin = async (formData: FormData) => {
    clearFeedback()
    startAction('email-signin')
    setStatus('loading')

    startTransition(async () => {
      try {
        await signInWithEmail(formData)
        resolveAction()
        setStatus('authenticated')
      } catch (err: any) {
        const digest = (err as any)?.digest as string | undefined
        // Next.js redirect throws an error with this digest. We should ignore it.
        if (digest?.startsWith('NEXT_REDIRECT')) {
          return
        }
        const message = err instanceof Error ? err.message : 'An error occurred'
        resolveAction({ error: message })
        setStatus('unauthenticated')
        setSessionError(message)
      }
    })
  }

  const handleGoogleSignIn = async () => {
    clearFeedback()
    startAction('google')
    setStatus('loading')

    startTransition(async () => {
      try {
        const currentOrigin = window.location.origin
        await signInWithGoogle(currentOrigin)
        resolveAction()
      } catch (err: any) {
        const digest = (err as any)?.digest as string | undefined
        if (digest?.startsWith('NEXT_REDIRECT')) {
          return
        }
        const message = err instanceof Error ? err.message : 'An error occurred'
        resolveAction({ error: message })
        setStatus('unauthenticated')
        setSessionError(message)
      }
    })
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white overflow-hidden font-sans">

      {/* Left Decoration (Optional - can be just centered if preferred, but a split is often nice. 
          Given the request for minimalism, let's Stick to a centered column within the main container 
          but adding some background flair) 
      */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-[20%] -left-[10%] w-[50%] h-[50%] bg-purple-900/10 rounded-full blur-[120px]" />
        <div className="absolute top-[20%] right-[10%] w-[30%] h-[30%] bg-blue-900/10 rounded-full blur-[100px]" />
      </div>

      <div className="relative col-span-2 flex flex-col items-center justify-center p-6 sm:p-12 z-10">

        <div className="w-full max-w-md space-y-8">
          {/* Logo / Branding */}
          <div className="flex flex-col items-center justify-center text-center">
            <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-gray-200 to-gray-400">
              FlowSurf
            </h1>
            <p className="mt-2 text-gray-400 text-sm">
              Your infinite canvas for thoughts and ideas.
            </p>
          </div>

          <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl overflow-hidden p-8 sm:p-10">

            {/* Tabs */}
            <div className="flex w-full mb-8 border-b border-gray-700">
              <button
                onClick={() => setView('signin')}
                className={`flex-1 pb-4 text-sm font-medium transition-all relative ${!isSignUp ? 'text-white' : 'text-gray-500 hover:text-gray-300'
                  }`}
              >
                Sign In
                {!isSignUp && (
                  <div className="absolute bottom-0 left-0 w-full h-0.5 bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.5)]" />
                )}
              </button>
              <button
                onClick={() => setView('signup')}
                className={`flex-1 pb-4 text-sm font-medium transition-all relative ${isSignUp ? 'text-white' : 'text-gray-500 hover:text-gray-300'
                  }`}
              >
                Create Account
                {isSignUp && (
                  <div className="absolute bottom-0 left-0 w-full h-0.5 bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.5)]" />
                )}
              </button>
            </div>

            {/* Feedback Messages */}
            {error && (
              <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 flex items-start gap-3">
                <FiAlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-red-400">{error}</p>
              </div>
            )}

            {successMessage && !error && (
              <div className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-3">
                <FiCheck className="w-5 h-5 text-emerald-500 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-emerald-400">{successMessage}</p>
              </div>
            )}

            {/* Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const formData = new FormData(e.currentTarget)
                if (isSignUp) {
                  handleEmailSignUp(formData)
                } else {
                  handleEmailLogin(formData)
                }
              }}
              className="space-y-5"
            >
              {isSignUp && (
                <div className="space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-300">
                  <label className="text-xs font-medium text-gray-400 ml-1">Full Name</label>
                  <input
                    name="fullName"
                    type="text"
                    required={isSignUp}
                    placeholder="Your Name"
                    disabled={isLoading}
                    className="w-full h-12 px-4 rounded-xl bg-gray-900 border border-gray-700 text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-gray-400 ml-1">Email Address</label>
                <input
                  name="email"
                  type="email"
                  required
                  placeholder="you@domain.com"
                  disabled={isLoading}
                  className="w-full h-12 px-4 rounded-xl bg-gray-900 border border-gray-700 text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-gray-400 ml-1">Password</label>
                <input
                  name="password"
                  type="password"
                  required
                  placeholder="••••••••"
                  disabled={isLoading}
                  className="w-full h-12 px-4 rounded-xl bg-gray-900 border border-gray-700 text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all"
                />
                {!isSignUp && (
                  <button
                    type="button"
                    onClick={() => {
                      clearFeedback()
                      startAction('password-reset')
                      const form = document.querySelector('form') as HTMLFormElement
                      // Simple inline logic for calling requestPasswordReset if we had the email
                      // But since we are redesigning, let's keep it simple. 
                      // The original code tried to grab formData from the form.
                      // We can try to grab just the email input.
                      const emailInput = form.querySelector('input[name="email"]') as HTMLInputElement;
                      if (emailInput && emailInput.value) {
                        // Logic to call reset
                        // For now, let's just trigger the same logic as before but cleaner
                        const formData = new FormData();
                        formData.append('email', emailInput.value);
                        requestPasswordReset(formData).then(() => {
                          resolveAction({ successMessage: 'If an account exists, a reset email has been sent.' })
                        }).catch(err => {
                          resolveAction({ error: err.message })
                        })
                      } else {
                        resolveAction({ error: 'Please enter your email to reset password.' })
                      }
                    }}
                    disabled={isLoading}
                    className="text-xs text-gray-500 hover:text-purple-400 transition-colors float-right mt-1 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Forgot password?
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-12 mt-6 bg-purple-600 hover:bg-purple-500 active:bg-purple-700 text-white font-semibold rounded-xl transition-all shadow-lg shadow-purple-900/20 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {isLoading && <FiLoader className="w-4 h-4 animate-spin" />}
                {isLoading
                  ? (isSignUp ? 'Creating account...' : 'Signing in...')
                  : (isSignUp ? 'Create Account' : 'Sign In')
                }
              </button>
            </form>

            <div className="relative my-8">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-700"></div>
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-gray-800 px-3 text-gray-500">Or continue with</span>
              </div>
            </div>

            <button
              onClick={handleGoogleSignIn}
              disabled={isLoading}
              className="w-full h-12 bg-gray-900 hover:bg-gray-950 border border-gray-700 hover:border-gray-600 text-gray-300 font-medium rounded-xl transition-all flex items-center justify-center gap-3 disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {isLoading && pendingAction === 'google' ? (
                <FiLoader className="w-5 h-5 animate-spin" />
              ) : (
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path
                    fill="#EA4335"
                    d="M12 2c2.43 0 4.62.87 6.35 2.31l-2.58 2.58C14.85 6.34 13.49 5.79 12 5.79 8.97 5.79 6.43 7.94 5.53 10.65l-3.7-2.87C3.21 4.82 7.28 2 12 2z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M23.49 12.27c0-.76-.07-1.5-.21-2.21H12v4.21h6.48c-.28 1.45-1.12 2.69-2.34 3.54v2.93h3.79c2.22-2.04 3.56-5.06 3.56-8.47z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c3.18 0 5.85-1.05 7.8-2.86l-3.79-2.93c-1.04.7-2.36 1.1-3.99 1.1-3.06 0-5.65-2.06-6.57-4.83l-3.79 2.92C3.76 20.26 7.55 23 12 23z"
                  />
                  <path
                    fill="#4285F4"
                    d="M5.43 13.47A7.994 7.994 0 0 1 5.43 10.5V7.57H1.64A11 11 0 0 0 1 12c0 1.74.42 3.38 1.17 4.83l3.26-2.5z"
                  />
                </svg>
              )}
              <span>{isLoading && pendingAction === 'google' ? 'Signing in...' : 'Google'}</span>
            </button>

          </div>
        </div>
      </div>
    </div >
  )
}
