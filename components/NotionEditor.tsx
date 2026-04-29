'use client'

import { useEditor, EditorContent } from '@tiptap/react'
import { BubbleMenu, FloatingMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Link from '@tiptap/extension-link'
import Underline from '@tiptap/extension-underline'
import BubbleMenuExtension from '@tiptap/extension-bubble-menu'
import FloatingMenuExtension from '@tiptap/extension-floating-menu'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import { Table } from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import Highlight from '@tiptap/extension-highlight'
import Typography from '@tiptap/extension-typography'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import HorizontalRule from '@tiptap/extension-horizontal-rule'
import { common, createLowlight } from 'lowlight'
import { useCallback, useEffect, useState, useRef } from 'react'
import {
    Bold, Italic, Underline as UnderlineIcon,
    List, ListOrdered, CheckSquare,
    Heading1, Heading2, Heading3,
    Link as LinkIcon, Quote, Code,
    Type, Highlighter, Trash2, Plus,
    Table as TableIcon, Minus
} from 'lucide-react'

// Initialize lowlight
const lowlightInstance = createLowlight(common)

interface NotionEditorProps {
    value: string
    onChange: (html: string) => void
    placeholder?: string
    className?: string
}

export const NotionEditor = ({
    value,
    onChange,
    placeholder = "Type '/' for commands...",
    className = "",
}: NotionEditorProps) => {
    const [isMounted, setIsMounted] = useState(false)
    const [selectedIndex, setSelectedIndex] = useState(0)
    const [slashSearch, setSlashSearch] = useState<string | null>(null)

    useEffect(() => {
        setIsMounted(true)
    }, [])

    const editor = useEditor({
        extensions: [
            StarterKit.configure({
                bulletList: {
                    keepMarks: true,
                    keepAttributes: false,
                },
                orderedList: {
                    keepMarks: true,
                    keepAttributes: false,
                },
                codeBlock: false, // Disable default code block to use lowlight
            }),
            BubbleMenuExtension,
            FloatingMenuExtension,
            CodeBlockLowlight.configure({
                lowlight: lowlightInstance,
            }),
            Placeholder.configure({
                placeholder,
            }),
            Link.configure({
                openOnClick: false,
                HTMLAttributes: {
                    class: 'text-blue-500 underline cursor-pointer',
                },
            }),
            Underline,
            TaskList,
            TaskItem.configure({
                nested: true,
            }),
            Table.configure({
                resizable: true,
            }),
            TableRow,
            TableHeader,
            TableCell,
            Highlight.configure({ multicolor: true }),
            Typography,
            HorizontalRule.configure({
                HTMLAttributes: {
                    class: 'my-8 border-t-2 border-gray-200 dark:border-gray-700',
                },
            }),
        ],
        content: value,
        immediatelyRender: false,
        onUpdate: ({ editor }) => {
            onChange(editor.getHTML())
            const { $from } = editor.state.selection;
            const text = $from.parent.textContent;
            if (text.startsWith('/')) {
                setSlashSearch(text.slice(1));
            } else if (slashSearch !== null) {
                setSlashSearch(null);
            }
        },
        onSelectionUpdate: ({ editor }) => {
            const { $from } = editor.state.selection;
            const text = $from.parent.textContent;
            if (text.startsWith('/')) {
                setSlashSearch(text.slice(1));
            } else if (slashSearch !== null) {
                setSlashSearch(null);
            }
        },
        editorProps: {
            attributes: {
                class: 'prose prose-base dark:prose-invert focus:outline-none max-w-none min-h-[150px] px-4 py-8 pb-20 prose-h1:text-3xl prose-h2:text-2xl prose-h3:text-xl prose-ul:list-disc prose-ol:list-decimal',
            },
            handleKeyDown: (view, event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter') {
                    const { state } = view
                    const { selection } = state
                    const { $from } = selection
                    const currentLineText = $from.parent.textContent

                    if (currentLineText.startsWith('/')) {
                        const cmds = filteredCommandsRef.current
                        if (cmds.length === 0) return false

                        if (event.key === 'ArrowDown') {
                            event.preventDefault()
                            setSelectedIndex(prev => (prev + 1) % cmds.length)
                            return true
                        }
                        if (event.key === 'ArrowUp') {
                            event.preventDefault()
                            setSelectedIndex(prev => (prev - 1 + cmds.length) % cmds.length)
                            return true
                        }
                        if (event.key === 'Enter') {
                            event.preventDefault()
                            const selectedCommand = cmds[selectedIndexRef.current]
                            if (selectedCommand) {
                                selectedCommand.command()
                                setSlashSearch(null) // Close menu
                            }
                            return true
                        }
                    }
                }
                return false
            }
        },
    })

    // Sync content if value changes externally (and it's different)
    useEffect(() => {
        if (editor && value !== editor.getHTML()) {
            // Small optimization: only set content if it's significantly different to prevent cursor jumps
            if (Math.abs(value.length - editor.getHTML().length) > 10 || !editor.isFocused) {
                editor.commands.setContent(value, { emitUpdate: false })
            }
        }
    }, [value, editor])

    // List of available commands
    const commands = [
        {
            title: "Heading 1",
            icon: <Heading1 className="w-4 h-4 text-gray-500" />,
            command: () => {
                editor?.chain().focus().deleteRange({ from: editor.state.selection.$from.start(), to: editor.state.selection.$from.pos }).setNode('heading', { level: 1 }).run();
            },
            search: "h1"
        },
        {
            title: "Heading 2",
            icon: <Heading2 className="w-4 h-4 text-gray-500" />,
            command: () => {
                editor?.chain().focus().deleteRange({ from: editor.state.selection.$from.start(), to: editor.state.selection.$from.pos }).setNode('heading', { level: 2 }).run();
            },
            search: "h2"
        },
        {
            title: "Heading 3",
            icon: <Heading3 className="w-4 h-4 text-gray-500" />,
            command: () => {
                editor?.chain().focus().deleteRange({ from: editor.state.selection.$from.start(), to: editor.state.selection.$from.pos }).setNode('heading', { level: 3 }).run();
            },
            search: "h3"
        },
        {
            title: "Bullet List",
            icon: <List className="w-4 h-4 text-gray-500" />,
            command: () => {
                editor?.chain().focus().deleteRange({ from: editor.state.selection.$from.start(), to: editor.state.selection.$from.pos }).toggleBulletList().run();
            },
            search: "bullet"
        },
        {
            title: "To-do List",
            icon: <CheckSquare className="w-4 h-4 text-gray-500" />,
            command: () => {
                editor?.chain().focus().deleteRange({ from: editor.state.selection.$from.start(), to: editor.state.selection.$from.pos }).toggleTaskList().run();
            },
            search: "todo"
        },
        {
            title: "Code Block",
            icon: <Code className="w-4 h-4 text-gray-500" />,
            command: () => {
                editor?.chain().focus().deleteRange({ from: editor.state.selection.$from.start(), to: editor.state.selection.$from.pos }).toggleCodeBlock().run();
            },
            search: "code"
        },
        {
            title: "Table",
            icon: <TableIcon className="w-4 h-4 text-gray-500" />,
            command: () => {
                editor?.chain().focus().deleteRange({ from: editor.state.selection.$from.start(), to: editor.state.selection.$from.pos }).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
            },
            search: "table"
        },
        {
            title: "Divider",
            icon: <Minus className="w-4 h-4 text-gray-500" />,
            command: () => {
                editor?.chain().focus().deleteRange({ from: editor.state.selection.$from.start(), to: editor.state.selection.$from.pos }).setHorizontalRule().run();
            },
            search: "divider"
        }
    ]

    const filteredCommands = slashSearch !== null
        ? commands.filter(item => {
            const search = slashSearch.toLowerCase()
            return item.title.toLowerCase().includes(search) || item.search.toLowerCase().includes(search)
        })
        : []

    // Reset selected index when search changes
    useEffect(() => {
        setSelectedIndex(0)
    }, [slashSearch])

    // Refs for keyboard handler (since handleKeyDown is defined only once)
    const selectedIndexRef = useRef(selectedIndex)
    const filteredCommandsRef = useRef(filteredCommands)

    useEffect(() => {
        selectedIndexRef.current = selectedIndex
        filteredCommandsRef.current = filteredCommands
    }, [selectedIndex, filteredCommands])

    if (!isMounted || !editor) {
        return <div className="animate-pulse bg-gray-50 dark:bg-gray-900/50 rounded h-[150px]" />
    }

    return (
        <div className={`relative notion-editor-container overflow-y-auto h-full scrollbar-hide ${className}`}>
            {/* Bubble Menu for Selections */}
            {editor && (
                <BubbleMenu
                    editor={editor}
                    pluginKey="selectionMenu"
                    updateDelay={0}
                    shouldShow={({ state }) => {
                        const { selection } = state
                        const { $from } = selection
                        const text = $from.parent.textContent
                        return !text.startsWith('/') && !selection.empty
                    }}
                    options={{ placement: 'top' }}
                >
                    <div className="flex items-center gap-0.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-xl rounded-lg p-1 overflow-hidden">
                        {/* ... same buttons ... */}
                        <button
                            onClick={() => editor.chain().focus().toggleBold().run()}
                            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-75 ${editor.isActive('bold') ? 'text-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'text-gray-600 dark:text-gray-300'}`}
                            title="Bold"
                        >
                            <Bold className="w-3.5 h-3.5" />
                        </button>
                        <button
                            onClick={() => editor.chain().focus().toggleItalic().run()}
                            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-75 ${editor.isActive('italic') ? 'text-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'text-gray-600 dark:text-gray-300'}`}
                            title="Italic"
                        >
                            <Italic className="w-3.5 h-3.5" />
                        </button>
                        <button
                            onClick={() => editor.chain().focus().toggleUnderline().run()}
                            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-75 ${editor.isActive('underline') ? 'text-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'text-gray-600 dark:text-gray-300'}`}
                            title="Underline"
                        >
                            <UnderlineIcon className="w-3.5 h-3.5" />
                        </button>
                        <div className="w-[1px] h-3.5 bg-gray-200 dark:bg-gray-700 mx-1" />

                        <button
                            onClick={() => {
                                const url = window.prompt('URL', editor.getAttributes('link').href)
                                if (url) {
                                    editor.chain().focus().setLink({ href: url }).run()
                                } else if (url === '') {
                                    editor.chain().focus().unsetLink().run()
                                }
                            }}
                            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-75 ${editor.isActive('link') ? 'text-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'text-gray-600 dark:text-gray-300'}`}
                            title="Link"
                        >
                            <LinkIcon className="w-3.5 h-3.5" />
                        </button>

                        <button
                            onClick={() => editor.chain().focus().toggleHighlight().run()}
                            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-75 ${editor.isActive('highlight') ? 'text-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'text-gray-600 dark:text-gray-300'}`}
                            title="Highlight"
                        >
                            <Highlighter className="w-3.5 h-3.5" />
                        </button>

                        <div className="w-[1px] h-3.5 bg-gray-200 dark:bg-gray-700 mx-1" />

                        <button
                            onClick={() => editor.chain().focus().toggleCode().run()}
                            className={`p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-75 ${editor.isActive('code') ? 'text-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'text-gray-600 dark:text-gray-300'}`}
                            title="Inline Code"
                        >
                            <Code className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </BubbleMenu>
            )}

            {/* Floating Menu (Empty line hint) */}
            {editor && (
                <FloatingMenu
                    editor={editor}
                    pluginKey="floatingHint"
                    options={{ placement: 'top-start' }}
                    shouldShow={({ state }) => {
                        const { selection } = state
                        const { $from } = selection
                        return $from.parent.content.size === 0
                    }}
                >
                    <div className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm rounded-lg px-2 py-1 animate-in fade-in duration-300 opacity-50 hover:opacity-100 transition-opacity">
                        <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500 uppercase tracking-tight">Type &apos;/&apos; for commands</span>
                        <div className="flex gap-1.5 border-l border-gray-100 dark:border-gray-700 pl-2">
                            <Heading1 className="w-3 h-3 text-gray-300" />
                            <List className="w-3 h-3 text-gray-300" />
                            <CheckSquare className="w-3 h-3 text-gray-300" />
                            <TableIcon className="w-3 h-3 text-gray-300" />
                        </div>
                    </div>
                </FloatingMenu>
            )}

            {/* Slash Command Menu (Bubble Menu triggered by /) */}
            {editor && slashSearch !== null && (
                <BubbleMenu
                    editor={editor}
                    pluginKey="slashMenu"
                    updateDelay={0}
                    shouldShow={() => slashSearch !== null}
                    options={{
                        placement: 'bottom-start',
                        offset: 8
                    }}
                >
                    <div className="flex flex-col bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl rounded-xl p-1.5 min-w-[220px] transition-all duration-150 max-h-[300px] overflow-y-auto scrollbar-hide">
                        <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 px-2 py-1 uppercase tracking-wider mb-1 border-b border-gray-100 dark:border-gray-700 pb-1 mb-1.5">Commands</p>
                        <div className="space-y-0.5">
                            {filteredCommands.map((item, index) => (
                                <button
                                    key={index}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        item.command();
                                    }}
                                    className={`w-full flex items-center gap-3 px-2 py-1.5 text-sm rounded-lg transition-colors group ${index === selectedIndex ? 'bg-gray-100 dark:bg-gray-700 text-blue-500' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50'}`}
                                >
                                    <div className={`w-7 h-7 flex items-center justify-center rounded border transition-colors ${index === selectedIndex ? 'bg-white dark:bg-gray-800 border-blue-200' : 'bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 group-hover:bg-white dark:group-hover:bg-gray-800'}`}>
                                        {item.icon}
                                    </div>
                                    <span className="font-medium">{item.title}</span>
                                    {index === selectedIndex && <div className="ml-auto w-1 h-1 rounded-full bg-blue-500" />}
                                </button>
                            ))}
                        </div>
                    </div>
                </BubbleMenu>
            )}

            <EditorContent editor={editor} />

            <style jsx global>{`
        .notion-editor-container .ProseMirror .is-empty:first-child::before {
          content: attr(data-placeholder);
          float: left;
          color: #adb5bd;
          pointer-events: none;
          height: 0;
        }
        .notion-editor-container .ProseMirror {
          min-height: 100%;
        }
        .notion-editor-container .ProseMirror h1 {
          font-size: 2.25rem !important;
          font-weight: 700 !important;
          margin-top: 1.5rem !important;
          margin-bottom: 0.5rem !important;
          color: inherit !important;
        }
        .notion-editor-container .ProseMirror h2 {
          font-size: 1.875rem !important;
          font-weight: 700 !important;
          margin-top: 1.25rem !important;
          margin-bottom: 0.5rem !important;
          color: inherit !important;
        }
        .notion-editor-container .ProseMirror h3 {
          font-size: 1.5rem !important;
          font-weight: 700 !important;
          margin-top: 1rem !important;
          margin-bottom: 0.5rem !important;
          color: inherit !important;
        }
        .notion-editor-container .ProseMirror ul:not([data-type="taskList"]) {
          list-style-type: disc !important;
          padding-left: 2rem !important;
          margin-top: 1rem !important;
          margin-bottom: 1rem !important;
        }
        .notion-editor-container .ProseMirror ul:not([data-type="taskList"]) li {
          list-style-type: disc !important;
          margin-bottom: 0.5rem !important;
        }
        .notion-editor-container .ProseMirror ol {
          list-style-type: decimal !important;
          padding-left: 2rem !important;
          margin-top: 1rem !important;
          margin-bottom: 1rem !important;
        }
        .notion-editor-container .ProseMirror ol li {
          list-style-type: decimal !important;
          margin-bottom: 0.5rem !important;
        }
        .notion-editor-container .ProseMirror ul[data-type="taskList"] {
          list-style: none !important;
          padding: 0 !important;
        }
        .notion-editor-container .ProseMirror ul[data-type="taskList"] li {
          display: flex;
          align-items: flex-start;
          gap: 0.75rem;
          margin-bottom: 0.5rem;
        }
        .notion-editor-container .ProseMirror ul[data-type="taskList"] label {
          user-select: none;
          margin-top: 0.2rem;
        }
        .notion-editor-container .ProseMirror ul[data-type="taskList"] div {
          flex: 1;
        }
        .notion-editor-container .ProseMirror table {
          border-collapse: collapse;
          table-layout: fixed;
          width: 100%;
          margin: 0;
          overflow: hidden;
        }
        .notion-editor-container .ProseMirror td,
        .notion-editor-container .ProseMirror th {
          min-width: 1em;
          border: 2px solid #ced4da;
          padding: 3px 5px;
          vertical-align: top;
          box-sizing: border-box;
          position: relative;
        }
        .dark .notion-editor-container .ProseMirror td,
        .dark .notion-editor-container .ProseMirror th {
          border-color: #374151;
        }
        .notion-editor-container .ProseMirror th {
          font-weight: bold;
          text-align: left;
          background-color: #f8f9fa;
        }
        .dark .notion-editor-container .ProseMirror th {
          background-color: #111827;
        }
        .notion-editor-container .ProseMirror .selectedCell:after {
          z-index: 2;
          position: absolute;
          content: "";
          left: 0; right: 0; top: 0; bottom: 0;
          background: rgba(200, 200, 255, 0.4);
          pointer-events: none;
        }
        .notion-editor-container .ProseMirror .column-resize-handle {
          position: absolute;
          right: -2px;
          top: 0;
          bottom: -2px;
          width: 4px;
          background-color: #adf;
          pointer-events: none;
        }
        .notion-editor-container .ProseMirror pre {
          background: #0d0d0d;
          color: #fff;
          font-family: 'JetBrainsMono', monospace;
          padding: 0.75rem 1rem;
          border-radius: 0.5rem;
        }
        .notion-editor-container .ProseMirror code {
          color: inherit;
          padding: 0;
          background: none;
          font-size: 0.8rem;
        }
        .notion-editor-container .ProseMirror .hljs-comment,
        .notion-editor-container .ProseMirror .hljs-quote { color: #616161; }
        .notion-editor-container .ProseMirror .hljs-variable,
        .notion-editor-container .ProseMirror .hljs-template-variable,
        .notion-editor-container .ProseMirror .hljs-attribute,
        .notion-editor-container .ProseMirror .hljs-tag,
        .notion-editor-container .ProseMirror .hljs-name,
        .notion-editor-container .ProseMirror .hljs-regexp,
        .notion-editor-container .ProseMirror .hljs-link,
        .notion-editor-container .ProseMirror .hljs-name,
        .notion-editor-container .ProseMirror .hljs-selector-id,
        .notion-editor-container .ProseMirror .hljs-selector-class { color: #f98181; }
        .notion-editor-container .ProseMirror .hljs-number,
        .notion-editor-container .ProseMirror .hljs-meta,
        .notion-editor-container .ProseMirror .hljs-built_in,
        .notion-editor-container .ProseMirror .hljs-builtin-name,
        .notion-editor-container .ProseMirror .hljs-literal,
        .notion-editor-container .ProseMirror .hljs-type,
        .notion-editor-container .ProseMirror .hljs-params { color: #fbbc88; }
        .notion-editor-container .ProseMirror .hljs-string,
        .notion-editor-container .ProseMirror .hljs-symbol,
        .notion-editor-container .ProseMirror .hljs-bullet { color: #b9f18d; }
        .notion-editor-container .ProseMirror .hljs-title,
        .notion-editor-container .ProseMirror .hljs-section { color: #faf594; }
        .notion-editor-container .ProseMirror .hljs-keyword,
        .notion-editor-container .ProseMirror .hljs-selector-tag { color: #70cfa6; }
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
        </div>
    )
}
