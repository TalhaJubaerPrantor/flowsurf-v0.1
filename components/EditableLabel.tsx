'use client'

import { useState, useRef, useEffect } from 'react'
import { Pencil } from 'lucide-react'

interface EditableLabelProps {
  label: string
  nodeId: string
  className?: string
  onUpdate?: (newLabel: string) => void
  placeholder?: string
  maxLength?: number
  showEditIcon?: boolean
}

export function EditableLabel({
  label,
  nodeId,
  className = '',
  onUpdate,
  placeholder = 'Enter label...',
  maxLength = 100,
  showEditIcon = false,
}: EditableLabelProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editedLabel, setEditedLabel] = useState(label)
  const inputRef = useRef<HTMLInputElement>(null)

  // Update local state when label prop changes
  useEffect(() => {
    setEditedLabel(label)
  }, [label])

  // Focus input when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  // Expose edit function via custom event listener
  useEffect(() => {
    const handleStartEdit = (event: Event) => {
      const customEvent = event as CustomEvent<{ nodeId: string }>
      if (customEvent.detail?.nodeId === nodeId) {
        setIsEditing(true)
      }
    }

    window.addEventListener('start-edit-label', handleStartEdit)
    return () => {
      window.removeEventListener('start-edit-label', handleStartEdit)
    }
  }, [nodeId])

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    setIsEditing(true)
  }

  const handleBlur = () => {
    saveLabel()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      saveLabel()
    } else if (e.key === 'Escape') {
      setEditedLabel(label) // Reset to original
      setIsEditing(false)
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value
    if (maxLength && newValue.length > maxLength) return
    setEditedLabel(newValue)
  }

  const saveLabel = () => {
    const trimmedLabel = editedLabel.trim()
    if (trimmedLabel && trimmedLabel !== label) {
      // Dispatch event to update node data
      window.dispatchEvent(
        new CustomEvent('update-node-data', {
          detail: {
            nodeId,
            data: { label: trimmedLabel },
          },
        })
      )
      // Call optional callback
      onUpdate?.(trimmedLabel)
    } else if (!trimmedLabel) {
      // Reset to original if empty
      setEditedLabel(label)
    }
    setIsEditing(false)
  }

  const handleEditClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    setIsEditing(true)
  }

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={editedLabel}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
        className={`${className} bg-transparent border border-blue-400 rounded px-1 py-0.5 outline-none focus:ring-2 focus:ring-blue-300`}
        placeholder={placeholder}
        maxLength={maxLength}
      />
    )
  }

  return (
    <div className="flex items-center gap-1 group">
      <span
        className={`${className} cursor-text select-none`}
        onDoubleClick={handleDoubleClick}
        title="Double-click to rename"
      >
        {label || placeholder}
      </span>
      {showEditIcon && (
        <button
          onClick={handleEditClick}
          className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded"
          aria-label="Rename node"
          title="Click to rename"
        >
          <Pencil className="w-3 h-3" strokeWidth={2} />
        </button>
      )}
    </div>
  )
}

export default EditableLabel

