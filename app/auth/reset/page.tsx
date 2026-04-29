'use client'

import { useEffect, useState, useTransition } from 'react'
import { useSearchParams } from 'next/navigation'
import { exchangeRecoveryCode, updatePassword } from '@/lib/actions/auth'
import { FiAlertCircle, FiLoader } from 'react-icons/fi'

export default function ResetPasswordPage() {
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const [status, setStatus] = useState<'init' | 'ready' | 'error'>('init')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const code = searchParams.get('code')
    if (!code) {
      setError('Invalid recovery link: missing code.')
      setStatus('error')
      return
    }
    startTransition(async () => {
      try {
        await exchangeRecoveryCode(code)
        setStatus('ready')
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to initialize reset'
        setError(msg)
        setStatus('error')
      }
    })
  }, [searchParams])

  const onSubmit: React.FormEventHandler<HTMLFormElement> = (e) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const password = String(formData.get('password') || '')
    const confirm = String(formData.get('confirm') || '')
    if (password !== confirm) {
      setError('Passwords do not match')
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        await updatePassword(password)
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to update password'
        setError(msg)
      }
    })
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white overflow-hidden font-sans">

      {/* Background Decoration */}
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
              Reset your password to regain access.
            </p>
          </div>

          <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl overflow-hidden p-8 sm:p-10">
            <h2 className="text-2xl font-bold text-gray-100 mb-6 text-center">Reset Password</h2>

            {error && (
              <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 flex items-start gap-3">
                <FiAlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-red-400">{error}</p>
              </div>
            )}

            {status === 'init' && (
              <div className="flex flex-col items-center justify-center py-8 text-gray-400">
                <FiLoader className="w-8 h-8 animate-spin mb-4 text-purple-500" />
                <p className="text-sm">Verifying recovery link...</p>
              </div>
            )}

            {status === 'ready' && (
              <form onSubmit={onSubmit} className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="space-y-1.5">
                  <label htmlFor="password" className="text-xs font-medium text-gray-400 ml-1">New Password</label>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    required
                    placeholder="Enter new password"
                    className="w-full h-12 px-4 rounded-xl bg-gray-900 border border-gray-700 text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="confirm" className="text-xs font-medium text-gray-400 ml-1">Confirm Password</label>
                  <input
                    id="confirm"
                    name="confirm"
                    type="password"
                    required
                    placeholder="Confirm new password"
                    className="w-full h-12 px-4 rounded-xl bg-gray-900 border border-gray-700 text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isPending}
                  className="w-full h-12 mt-4 bg-purple-600 hover:bg-purple-500 active:bg-purple-700 text-white font-semibold rounded-xl transition-all shadow-lg shadow-purple-900/20 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {isPending && <FiLoader className="w-4 h-4 animate-spin" />}
                  {isPending ? 'Updating password...' : 'Update Password'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
