import Link from 'next/link'
import { getSharedCanvas } from '@/lib/actions/canvas-sharing'

type SharedCanvasPageParams = {
  token: string
}

type SharedCanvasSearchParams = {
  password?: string
}

interface SharedCanvasPageProps {
  params: Promise<SharedCanvasPageParams>
  searchParams?: Promise<SharedCanvasSearchParams>
}

// Import the viewer component dynamically to avoid SSR issues
async function loadViewer() {
  const { default: Viewer } = await import('@/components/SharedCanvasViewer')
  return Viewer
}



export default async function SharedCanvasPage({ params, searchParams }: SharedCanvasPageProps) {
  const { token } = await params
  const resolvedSearchParams = searchParams ? await searchParams : undefined
  const password = resolvedSearchParams?.password

  // Fetch shared canvas data
  const result = await getSharedCanvas(token, password)

  // Handle errors
  if (!result.success || !result.canvas) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-8">
          <div className="text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-100 flex items-center justify-center">
              <svg className="w-8 h-8 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">
              {result.error === 'PASSWORD_REQUIRED' ? 'Password Required' : 'Canvas Not Found'}
            </h1>
            <p className="text-gray-600 mb-6">
              {result.error === 'PASSWORD_REQUIRED'
                ? 'This canvas is password protected. Please enter the password to view it.'
                : result.error === 'EXPIRED'
                  ? 'This share link has expired.'
                  : result.error === 'INCORRECT_PASSWORD'
                    ? 'Incorrect password. Please try again.'
                    : 'The shared canvas you\'re looking for doesn\'t exist or has been deleted.'}
            </p>

            {result.error === 'PASSWORD_REQUIRED' && (
              <form action={`/canvas/shared/${token}`} method="get" className="space-y-4">
                <input
                  type="password"
                  name="password"
                  placeholder="Enter password"
                  required
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <button
                  type="submit"
                  className="w-full px-4 py-2 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors font-medium"
                >
                  Access Canvas
                </button>
              </form>
            )}

            {result.error === 'INCORRECT_PASSWORD' && (
              <form action={`/canvas/shared/${token}`} method="get" className="space-y-4">
                <input
                  type="password"
                  name="password"
                  placeholder="Enter password"
                  required
                  autoFocus
                  className="w-full px-4 py-2 border border-red-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
                />
                <button
                  type="submit"
                  className="w-full px-4 py-2 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors font-medium"
                >
                  Try Again
                </button>
              </form>
            )}

            {(result.error === 'NOT_FOUND' || result.error === 'EXPIRED') && (
              <Link
                href="/"
                className="inline-block px-6 py-2 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors font-medium"
              >
                Go Home
              </Link>
            )}
          </div>
        </div>
      </div>
    )
  }

  // Success - render the canvas viewer
  const SharedCanvasViewer = await loadViewer()

  return (
    <SharedCanvasViewer
      canvasData={result.canvas.canvas_data}
      permissions={result.canvas.permissions}
      sharedBy={result.canvas.owner_name || result.canvas.created_by}
      shareToken={token}
    />
  )
}

export async function generateMetadata({ params }: { params: Promise<SharedCanvasPageParams> }) {
  const { token } = await params
  const result = await getSharedCanvas(token)

  if (!result.success || !result.canvas) {
    return {
      title: 'Canvas Not Found',
      description: 'The shared canvas you\'re looking for doesn\'t exist.',
    }
  }

  const canvasName = result.canvas.canvas_data.metadata?.canvasName || 'Shared Canvas'

  return {
    title: `${canvasName} - FlowSurf Shared Canvas`,
    description: result.canvas.canvas_data.metadata?.description || 'View this shared FlowSurf canvas',
  }
}
