'use client'

import { useState, useMemo, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, Search } from 'lucide-react'

interface ChatMergePanelProps {
  isOpen: boolean
  onClose: () => void
  selectedNodeIds: string[]
  onMerge: (method: string, options: Record<string, any>) => void
  nodes?: Array<{ id: string; data: { label?: string; messages?: any[] } }>
}

const MERGE_CATEGORIES = [
  {
    id: 'concatenation',
    name: 'Concatenation Methods',
    description: 'Simple ordering and arrangement.',
    options: [
      { id: 'sequential', label: 'Sequential Append', description: 'Chat A → Chat B in order.' },
      { id: 'reverse', label: 'Reverse Sequential', description: 'Chat B → Chat A.' },
      { id: 'interleaved', label: 'Interleaved by timestamp', description: 'Merge chronologically if chats overlap in time.' },
      { id: 'alternating', label: 'Alternating messages', description: 'A1, B1, A2, B2... (useful for comparison).' },
    ],
  },
  {
    id: 'summarization',
    name: 'Summarization Approaches',
    description: 'Condense and synthesize.',
    options: [
      { id: 'full-narrative', label: 'Full narrative summary', description: 'Prose essay combining both.' },
      { id: 'executive', label: 'Executive summary', description: 'High-level overview with key points.' },
      { id: 'hierarchical', label: 'Hierarchical summary', description: 'Main themes → subtopics → details.' },
      { id: 'abstract-detailed', label: 'Abstract + detailed sections', description: 'TL;DR followed by full content.' },
      { id: 'per-message', label: 'Per-message summaries', description: 'Condense each exchange, then combine.' },
      { id: 'progressive', label: 'Progressive summarization', description: 'Multiple tiers of detail.' },
    ],
  },
  {
    id: 'extraction',
    name: 'Content Extraction',
    description: 'Extract specific information types.',
    options: [
      { id: 'key-insights', label: 'Key insights only', description: 'Extract conclusions, learnings, discoveries.' },
      { id: 'qa', label: 'Questions and answers', description: 'Q&A format from both chats.' },
      { id: 'action-items', label: 'Action items/decisions', description: 'Practical takeaways only.' },
      { id: 'code-formulas', label: 'Code/formulas only', description: 'Technical content extraction.' },
      { id: 'facts-data', label: 'Facts and data', description: 'Strip away conversational fluff.' },
      { id: 'quotes', label: 'Quotes and citations', description: 'Important statements preserved verbatim.' },
    ],
  },
  {
    id: 'semantic',
    name: 'Semantic Organization',
    description: 'Organize by meaning and themes.',
    options: [
      { id: 'topic-clustering', label: 'Topic clustering', description: 'Group by themes across both chats.' },
      { id: 'category-based', label: 'Category-based', description: 'Organize into predefined sections.' },
      { id: 'concept-hierarchy', label: 'Concept hierarchy', description: 'Tree structure of ideas.' },
      { id: 'faq', label: 'FAQ format', description: 'Convert to question-answer pairs.' },
      { id: 'problem-solution', label: 'Problem-solution structure', description: 'Organize around challenges and resolutions.' },
      { id: 'chronological', label: 'Chronological narrative', description: 'Tell the "story" of both explorations.' },
    ],
  },
  {
    id: 'analytical',
    name: 'Analytical Merges',
    description: 'Compare and analyze differences.',
    options: [
      { id: 'compare-contrast', label: 'Compare and contrast', description: 'Side-by-side analysis of differences.' },
      { id: 'agreement-matrix', label: 'Agreement/disagreement matrix', description: 'Show where chats align or conflict.' },
      { id: 'contradiction-resolution', label: 'Contradiction resolution', description: 'Identify conflicts and propose resolutions.' },
      { id: 'evolution-tracking', label: 'Evolution tracking', description: 'Show how understanding changed over time.' },
      { id: 'confidence-scoring', label: 'Confidence scoring', description: 'Rate reliability of different claims.' },
      { id: 'source-attribution', label: 'Source attribution', description: 'Tag each insight with origin chat.' },
    ],
  },
  {
    id: 'synthesis',
    name: 'Synthesis Methods',
    description: 'Create unified knowledge structures.',
    options: [
      { id: 'unified-kb', label: 'Unified knowledge base', description: 'Create single coherent document.' },
      { id: 'knowledge-graph', label: 'Knowledge graph', description: 'Nodes and relationships.' },
      { id: 'comprehensive-guide', label: 'Comprehensive guide', description: 'Tutorial or how-to format.' },
      { id: 'research-paper', label: 'Research paper format', description: 'Introduction, methods, findings, conclusion.' },
      { id: 'lesson-plan', label: 'Lesson plan', description: 'Educational structure with progression.' },
      { id: 'reference-manual', label: 'Reference manual', description: 'Index-style organization.' },
    ],
  },
  {
    id: 'filtering',
    name: 'Filtering & Selection',
    description: 'Select and prioritize content.',
    options: [
      { id: 'importance-weighted', label: 'Importance-weighted merge', description: 'Keep only high-value content.' },
      { id: 'relevance-query', label: 'Relevance to query', description: 'Merge based on specific question/goal.' },
      { id: 'recency', label: 'Recency filtering', description: 'Prioritize newer information.' },
      { id: 'model-based', label: 'Model-based selection', description: 'Keep only responses from specific AI.' },
      { id: 'user-focus', label: 'User message focus', description: 'Emphasize questions over answers.' },
      { id: 'deduplication', label: 'Deduplication', description: 'Remove redundant information.' },
    ],
  },
  {
    id: 'visual',
    name: 'Visual/Structural Formats',
    description: 'Format as visual structures.',
    options: [
      { id: 'mind-map', label: 'Mind map', description: 'Visual branching structure.' },
      { id: 'outline', label: 'Outline/bullet hierarchy', description: 'Nested list format.' },
      { id: 'table', label: 'Table/matrix', description: 'Spreadsheet comparison.' },
      { id: 'timeline', label: 'Timeline', description: 'Temporal progression.' },
      { id: 'flowchart', label: 'Flowchart', description: 'Decision tree or process flow.' },
      { id: 'kanban', label: 'Kanban/columns', description: 'Status-based organization.' },
      { id: 'network', label: 'Network diagram', description: 'Relationship visualization.' },
    ],
  },
  {
    id: 'interactive',
    name: 'Interactive Formats',
    description: 'Create interactive experiences.',
    options: [
      { id: 'side-by-side', label: 'Side-by-side view', description: 'Parallel scrolling.' },
      { id: 'tabbed', label: 'Tabbed interface', description: 'Switch between chats or sections.' },
      { id: 'linked', label: 'Linked navigation', description: 'Hyperlinked cross-references.' },
      { id: 'searchable', label: 'Searchable database', description: 'Query-based access.' },
      { id: 'diff', label: 'Diff view', description: 'Git-style comparison.' },
      { id: 'expandable', label: 'Expandable sections', description: 'Collapsible detail levels.' },
    ],
  },
  {
    id: 'hybrid',
    name: 'Hybrid Intelligence Methods',
    description: 'Combine multiple perspectives.',
    options: [
      { id: 'debate', label: 'Debate format', description: 'Present as dialogue between perspectives.' },
      { id: 'consensus', label: 'Consensus building', description: 'Merge where agreement exists.' },
      { id: 'ensemble', label: 'Ensemble approach', description: 'Combine predictions/recommendations.' },
      { id: 'meta-analysis', label: 'Meta-analysis', description: 'Analyze the conversations themselves.' },
      { id: 'argument-mapping', label: 'Argument mapping', description: 'Claims, evidence, reasoning structure.' },
      { id: 'citation-network', label: 'Citation network', description: 'Track idea dependencies.' },
    ],
  },
  {
    id: 'context-aware',
    name: 'Context-Aware Merges',
    description: 'Maintain conversation context.',
    options: [
      { id: 'threading', label: 'Conversational threading', description: 'Maintain dialogue flow.' },
      { id: 'branch-preservation', label: 'Branch preservation', description: 'Keep discussion branches intact.' },
      { id: 'context-injection', label: 'Context injection', description: 'Add explanatory bridges between chats.' },
      { id: 'persona-based', label: 'Persona-based', description: 'Organize by who said what.' },
      { id: 'intent-based', label: 'Intent-based', description: 'Group by user goals.' },
      { id: 'outcome-focused', label: 'Outcome-focused', description: 'Organize around achievements.' },
    ],
  },
  {
    id: 'transformation',
    name: 'Transformation Outputs',
    description: 'Transform into different formats.',
    options: [
      { id: 'anki', label: 'Anki flashcards', description: 'Spaced repetition format.' },
      { id: 'blog', label: 'Blog post', description: 'Public-facing article.' },
      { id: 'meeting-notes', label: 'Meeting notes', description: 'Professional summary format.' },
      { id: 'technical-docs', label: 'Technical documentation', description: 'API-style reference.' },
      { id: 'story', label: 'Story/narrative', description: 'Creative interpretation.' },
      { id: 'presentation', label: 'Presentation slides', description: 'Deck format with key points.' },
    ],
  },
  {
    id: 'advanced',
    name: 'Advanced AI Processing',
    description: 'AI-powered analysis and processing.',
    options: [
      { id: 'fact-extraction', label: 'Fact extraction + verification', description: 'Pull claims, check consistency.' },
      { id: 'concept-distillation', label: 'Concept distillation', description: 'Identify core principles.' },
      { id: 'pattern-recognition', label: 'Pattern recognition', description: 'Find recurring themes.' },
      { id: 'gap-analysis', label: 'Gap analysis', description: 'Identify what\'s missing.' },
      { id: 'quality-scoring', label: 'Quality scoring', description: 'Rate answer quality across chats.' },
      { id: 'recommendation-synthesis', label: 'Recommendation synthesis', description: 'Merge conflicting advice into best path.' },
    ],
  },
  {
    id: 'metadata',
    name: 'Metadata Preservation',
    description: 'Preserve context and history.',
    options: [
      { id: 'full-context', label: 'Full context merge', description: 'Keep all system prompts, timestamps, models.' },
      { id: 'audit-trail', label: 'Audit trail format', description: 'Maintain complete history.' },
      { id: 'attribution', label: 'Attribution layer', description: 'Always show source chat for each piece.' },
      { id: 'version-control', label: 'Version control', description: 'Track changes and reasoning.' },
      { id: 'lineage', label: 'Lineage tracking', description: 'Show which chat influenced what.' },
    ],
  },
]

export default function ChatMergePanel({
  isOpen,
  onClose,
  selectedNodeIds,
  onMerge,
  nodes = [],
}: ChatMergePanelProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('concatenation')
  const [selectedMethod, setSelectedMethod] = useState<string>('sequential')
  const [searchQuery, setSearchQuery] = useState('')
  const [isMounted, setIsMounted] = useState(false)

  // Ensure component only renders on client to avoid hydration issues
  useEffect(() => {
    setIsMounted(true)
  }, [])

  // ALL HOOKS MUST BE CALLED BEFORE ANY CONDITIONAL RETURNS
  const selectedCategoryData = MERGE_CATEGORIES.find((cat) => cat.id === selectedCategory)
  
  const filteredCategories = useMemo(() => {
    if (!searchQuery) return MERGE_CATEGORIES
    const query = searchQuery.toLowerCase()
    return MERGE_CATEGORIES.filter(
      (cat) =>
        cat.name.toLowerCase().includes(query) ||
        cat.description.toLowerCase().includes(query) ||
        cat.options.some((opt) => opt.label.toLowerCase().includes(query) || opt.description.toLowerCase().includes(query))
    )
  }, [searchQuery])

  const filteredMethods = useMemo(() => {
    if (!selectedCategoryData) return []
    if (!searchQuery) return selectedCategoryData.options
    const query = searchQuery.toLowerCase()
    return selectedCategoryData.options.filter(
      (opt) => opt.label.toLowerCase().includes(query) || opt.description.toLowerCase().includes(query)
    )
  }, [selectedCategoryData, searchQuery])

  // Get node labels for display - ensure this is consistent
  const selectedNodeLabels = useMemo(() => {
    return selectedNodeIds.map((id) => {
      const node = nodes.find((n) => n.id === id)
      return node?.data?.label || 'New Chat'
    })
  }, [selectedNodeIds, nodes])

  const selectedMethodData = selectedCategoryData?.options.find((opt) => opt.id === selectedMethod)

  // NOW we can do conditional returns after all hooks
  if (!isOpen || !isMounted) return null

  const handleMerge = () => {
    if (!selectedMethod) return
    onMerge(selectedMethod, {
      preserveTimestamps: true,
      includeMetadata: true,
      removeDuplicates: false,
    })
    onClose()
  }

  // Use portal to render outside normal DOM hierarchy to avoid hydration issues
  const modalContent = (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-7xl max-h-[90vh] flex flex-col m-4 overflow-hidden">
        {/* Header */}
        <div className="bg-black dark:bg-white px-8 py-6">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <h2 className="text-3xl font-bold text-white dark:text-black mb-2">Merge Conversations</h2>
              <p className="text-gray-300 dark:text-gray-700 text-sm">
                Combine {selectedNodeIds.length} conversation{selectedNodeIds.length !== 1 ? 's' : ''} using advanced merge techniques.
              </p>
              {/* Selected conversations as pills */}
              <div className="flex items-center gap-2 mt-4 flex-wrap">
                {selectedNodeLabels.map((label, index) => (
                  <span
                    key={index}
                    className="px-3 py-1.5 bg-white/20 dark:bg-black/20 backdrop-blur-sm text-white dark:text-black rounded-full text-sm font-medium border border-white/30 dark:border-black/30"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-white/20 dark:hover:bg-black/20 rounded-lg transition-colors ml-4"
              aria-label="Close"
            >
              <X className="w-6 h-6 text-white dark:text-black" />
            </button>
          </div>
        </div>

        {/* Main Content - Three Columns */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Column - Categories */}
          <div className="w-80 border-r border-gray-200 dark:border-gray-700 flex flex-col bg-gray-50 dark:bg-gray-800/50">
            {/* Search */}
            <div className="p-4 border-b border-gray-200 dark:border-gray-700">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search methods..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white dark:text-gray-100"
                />
              </div>
            </div>

            {/* Categories List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {filteredCategories.map((category) => {
                const isSelected = selectedCategory === category.id
                return (
                  <button
                    key={category.id}
                    onClick={() => {
                      setSelectedCategory(category.id)
                      // Auto-select first method in category
                      if (category.options.length > 0) {
                        setSelectedMethod(category.options[0].id)
                      }
                    }}
                    className={`w-full text-left p-4 rounded-xl transition-all ${
                      isSelected
                        ? 'bg-black dark:bg-white text-white dark:text-black shadow-lg'
                        : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700'
                    }`}
                  >
                    <div className="font-semibold text-sm mb-1">{category.name}</div>
                    <div className={`text-xs ${isSelected ? 'text-white/90 dark:text-black/90' : 'text-gray-500 dark:text-gray-400'}`}>
                      {category.description}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Middle Column - Methods */}
          <div className="w-96 border-r border-gray-200 dark:border-gray-700 flex flex-col bg-white dark:bg-gray-900">
            <div className="p-6 border-b border-gray-200 dark:border-gray-700">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                {selectedCategoryData?.name}
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                {filteredMethods.length} method{filteredMethods.length !== 1 ? 's' : ''} available
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {filteredMethods.map((method) => {
                const isSelected = selectedMethod === method.id
                return (
                  <label
                    key={method.id}
                    className={`flex items-start p-4 rounded-xl border-2 cursor-pointer transition-all ${
                      isSelected
                        ? 'border-black dark:border-white bg-gray-100 dark:bg-gray-800 shadow-md'
                        : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 bg-white dark:bg-gray-800'
                    }`}
                  >
                    <input
                      type="radio"
                      name="merge-method"
                      value={method.id}
                      checked={isSelected}
                      onChange={(e) => setSelectedMethod(e.target.value)}
                      className="mt-1 mr-4 w-5 h-5 text-black dark:text-white focus:ring-black dark:focus:ring-white"
                    />
                    <div className="flex-1">
                      <div className={`font-medium text-sm mb-1 ${isSelected ? 'text-black dark:text-white' : 'text-gray-900 dark:text-gray-100'}`}>
                        {method.label}
                      </div>
                      <div className={`text-xs ${isSelected ? 'text-gray-700 dark:text-gray-300' : 'text-gray-500 dark:text-gray-400'}`}>
                        {method.description}
                      </div>
                    </div>
                  </label>
                )
              })}
            </div>
          </div>

          {/* Right Column - Preview */}
          <div className="flex-1 flex flex-col bg-gray-50 dark:bg-gray-800/50">
            <div className="p-6 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Preview</h3>
                <span className="px-3 py-1 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-full text-xs font-medium">
                  Live Preview
                </span>
              </div>
              {selectedMethodData && (
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">{selectedMethodData.label}</p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border border-gray-200 dark:border-gray-700">
                <h4 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
                  {selectedMethodData?.label || 'Sequential'} Merge
                </h4>
                <div className="space-y-3">
                  {selectedNodeLabels.map((label, index) => (
                    <div key={index} className="p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                      <div className="font-medium text-sm text-gray-700 dark:text-gray-300">
                        Chat {index + 1}: {label}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        {selectedMethodData?.description || 'Messages will be merged in order'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-8 py-4 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700">
          <div className="text-sm text-gray-600 dark:text-gray-400">
            Using <span className="font-semibold text-gray-900 dark:text-gray-100">{selectedMethodData?.label || 'Sequential Append'}</span> merge method.
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-6 py-2.5 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors font-medium"
            >
              Cancel
            </button>
            <button
              onClick={handleMerge}
              disabled={!selectedMethod}
              className="px-6 py-2.5 bg-black dark:bg-white text-white dark:text-black rounded-lg hover:bg-gray-800 dark:hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all font-medium shadow-lg"
            >
              Create Merged Note
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  // Only render portal on client side to avoid hydration issues
  if (typeof window === 'undefined') return null

  return createPortal(modalContent, document.body)
}
