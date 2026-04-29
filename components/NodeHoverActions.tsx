'use client'

import type { ComponentPropsWithoutRef, ReactElement } from 'react'
import { Bookmark, BookmarkCheck, Copy, X, Maximize2, Import, Pencil } from 'lucide-react'
import { Spinner } from './Spinner'

interface NodeHoverActionsProps {
  isVisible: boolean
  onDuplicate: () => void
  onBookmark: () => void
  onDelete: () => void
  isDuplicating?: boolean
  isBookmarking?: boolean
  isDeleting?: boolean
  isBookmarked?: boolean
  onImport?: () => void
  onRename?: () => void
  className?: string
  size?: 'sm' | 'md'
  variant?: 'light' | 'dark'
}

const buttonBaseClasses =
  'flex items-center justify-center rounded-full transition-colors border shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2'

const iconSizeMap = {
  sm: 14,
  md: 16,
} as const

const sizeClassMap = {
  sm: 'w-7 h-7',
  md: 'w-8 h-8',
} as const

const backgroundVariants = {
  light: {
    base: 'bg-white/90 border-gray-200 text-gray-600 hover:text-gray-900 hover:bg-white',
    destructive:
      'bg-white/90 border-gray-200 text-red-500 hover:text-red-600 hover:border-red-300',
  },
  dark: {
    base: 'bg-gray-900/70 border-gray-700 text-gray-300 hover:text-white hover:bg-gray-800',
    destructive:
      'bg-gray-900/70 border-gray-700 text-red-400 hover:text-red-300 hover:border-red-400',
  },
} as const



const mergeClasses = (...classes: Array<string | undefined>) =>
  classes.filter(Boolean).join(' ')

type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  icon: ReactElement
  'aria-label': string
  loading?: boolean
  variantClass: string
}

const ActionButton = ({
  icon,
  loading,
  className,
  variantClass,
  ...props
}: ButtonProps) => {
  // `ReactElement` has `props` typed as `unknown` by default.
  // Safely extract `size` if present on the icon's props.
  const iconProps: any = (icon as any)?.props
  const iconSizeFromProps: number | undefined =
    iconProps && typeof iconProps.size === 'number' ? iconProps.size : undefined

  const spinnerSize = iconSizeFromProps ?? 16

  return (
    <button
      type="button"
      {...props}
      className={mergeClasses(buttonBaseClasses, variantClass, className)}
      disabled={loading || props.disabled}
    >
      {loading ? <Spinner size={spinnerSize} className="text-current" /> : icon}
    </button>
  )
}

export function NodeHoverActions({
  isVisible,
  onDuplicate,
  onBookmark,
  onDelete,
  isBookmarking = false,
  isDuplicating = false,
  isDeleting = false,
  isBookmarked = false,
  onFullscreen,
  isFullscreen = false,
  className,
  size = 'md',
  variant = 'light',
  onImport,
  onRename,
}: NodeHoverActionsProps & { onFullscreen?: () => void; isFullscreen?: boolean }) {
  const classes = backgroundVariants[variant]
  const iconSize = iconSizeMap[size]
  const buttonSizeClass = sizeClassMap[size]
  return (
    <div
      className={mergeClasses(
        'absolute top-3 right-3 z-[250] flex items-center gap-2 transition-opacity duration-150',
        isVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        className
      )}
    >
      {onFullscreen && (
        <ActionButton
          aria-label="Expand fullscreen"
          onClick={(event) => {
            event.stopPropagation()
            onFullscreen()
          }}
          icon={<Maximize2 size={iconSize} strokeWidth={1.7} />}
          loading={isFullscreen}
          variantClass={mergeClasses(classes.base, buttonSizeClass)}
        />
      )}


      {onImport && (
        <ActionButton
          aria-label="Import Notion node"
          onClick={(event) => {
            event.stopPropagation()
            onImport()
          }}
          icon={<Import size={iconSize} strokeWidth={1.7} />}
          variantClass={mergeClasses(classes.base, buttonSizeClass)}
        />
      )}
      {onRename && (
        <ActionButton
          aria-label="Rename node"
          onClick={(event) => {
            event.stopPropagation()
            onRename()
          }}
          icon={<Pencil size={iconSize} strokeWidth={1.7} />}
          variantClass={mergeClasses(classes.base, buttonSizeClass)}
        />
      )}
      <ActionButton
        aria-label="Duplicate node"
        onClick={(event) => {
          event.stopPropagation()
          onDuplicate()
        }}
        icon={<Copy size={iconSize} strokeWidth={1.7} />}
        loading={isDuplicating}
        variantClass={mergeClasses(classes.base, buttonSizeClass)}
      />
      <ActionButton
        aria-label="Bookmark node"
        onClick={(event) => {
          event.stopPropagation()
          onBookmark()
        }}
        icon={isBookmarked ? <BookmarkCheck size={iconSize} strokeWidth={1.7} fill="currentColor" /> : <Bookmark size={iconSize} strokeWidth={1.7} />}
        loading={isBookmarking}
        variantClass={mergeClasses(classes.base, buttonSizeClass)}
      />
      <ActionButton
        aria-label="Delete node"
        onClick={(event) => {
          event.stopPropagation()
          onDelete()
        }}
        icon={<X size={iconSize} strokeWidth={1.7} />}
        loading={isDeleting}
        variantClass={mergeClasses(classes.destructive, buttonSizeClass)}
      />


    </div>
  )
}

export default NodeHoverActions
