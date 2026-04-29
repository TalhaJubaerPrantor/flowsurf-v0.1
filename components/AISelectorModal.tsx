'use client'

/**
 * AI Service Selector Component
 *
 * Allows users to select which AI service to use for chat:
 * - OpenAI (GPT-4, default)
 * - Gemini (with File Search + Mem0)
 * - Claude (Anthropic)
 *
 * Displays relevant configuration options for selected service
 */

import React, { useState, useEffect } from 'react'
import { Check, ChevronDown, Brain, Sparkles, Zap } from 'lucide-react'

export type AIServiceType = 'openai' | 'gemini' | 'claude'

export interface AIServiceConfig {
  service: AIServiceType
  model: string
  useFileSearch: boolean
  useMemory: boolean
  fileSearchStoreName?: string
  metadata?: Record<string, any>
}

interface AISelectorProps {
  selectedService: AIServiceType
  onServiceChange: (service: AIServiceType, config: AIServiceConfig) => void
  onClose?: () => void
  fileSearchStoreId?: string
  allowGemini?: boolean
  allowClaude?: boolean
}

interface ServiceInfo {
  id: AIServiceType
  name: string
  description: string
  icon: React.ReactNode
  model: string
  features: string[]
  color: string
  recommended?: boolean
}

const SERVICES: Record<AIServiceType, ServiceInfo> = {
  openai: {
    id: 'openai',
    name: 'OpenAI GPT-4',
    description: 'Fast and reliable with context awareness',
    icon: <Sparkles className="w-5 h-5" />,
    model: 'gpt-4-turbo',
    features: ['Fast responses', 'Context awareness', 'Reliable'],
    color: 'from-green-500 to-emerald-600',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini 2.5 Flash',
    description: 'Advanced RAG with File Search + Memory',
    icon: <Brain className="w-5 h-5" />,
    model: 'gemini-2.5-flash',
    features: [
      'File Search (RAG)',
      'Mem0 Memory',
      'Semantic Search',
      'Document Awareness',
      'Context Memory',
    ],
    color: 'from-blue-500 to-cyan-600',
    recommended: true,
  },
  claude: {
    id: 'claude',
    name: 'Claude 3.5 Sonnet',
    description: 'Advanced reasoning with fine details',
    icon: <Zap className="w-5 h-5" />,
    model: 'claude-3-5-sonnet-20241022',
    features: ['Long context', 'Advanced reasoning', 'Nuanced understanding'],
    color: 'from-orange-500 to-red-600',
  },
}

/**
 * AI Service Selector Modal
 */
export default function AISelectorModal({
  selectedService,
  onServiceChange,
  fileSearchStoreId,
  allowGemini = true,
  allowClaude = false,
}: AISelectorProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [localService, setLocalService] = useState<AIServiceType>(selectedService)
  const [useFileSearch, setUseFileSearch] = useState(true)
  const [useMemory, setUseMemory] = useState(true)

  useEffect(() => {
    setLocalService(selectedService)
  }, [selectedService])

  const handleServiceSelect = (service: AIServiceType) => {
    setLocalService(service)
    const config: AIServiceConfig = {
      service,
      model: SERVICES[service].model,
      useFileSearch: service === 'gemini' && useFileSearch,
      useMemory: service === 'gemini' && useMemory,
      fileSearchStoreName: fileSearchStoreId,
    }
    onServiceChange(service, config)
    setIsOpen(false)
  }

  const selectedServiceInfo = SERVICES[localService]
  const availableServices = Object.values(SERVICES).filter((service) => {
    if (service.id === 'claude' && !allowClaude) return false
    if (service.id === 'gemini' && !allowGemini) return false
    return true
  })

  return (
    <div className="w-full">
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 
          bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100
          hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors
          flex items-center justify-between group`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`p-2 rounded-lg bg-gradient-to-br ${selectedServiceInfo.color} text-white`}
          >
            {selectedServiceInfo.icon}
          </div>
          <div className="text-left">
            <div className="font-semibold text-sm">{selectedServiceInfo.name}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {selectedServiceInfo.model}
            </div>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-gray-500 dark:text-gray-400 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute mt-2 w-full max-w-sm bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-50">
          <div className="p-4 space-y-2">
            {availableServices.map((service) => (
              <button
                key={service.id}
                onClick={() => handleServiceSelect(service.id)}
                className={`w-full p-4 rounded-lg border-2 transition-all text-left
                  ${
                    localService === service.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                      : 'border-gray-200 dark:border-gray-600 hover:border-gray-300 dark:hover:border-gray-500'
                  }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3 flex-1">
                    <div
                      className={`p-2 rounded-lg bg-gradient-to-br ${service.color} text-white mt-1`}
                    >
                      {service.icon}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <div className="font-semibold text-gray-900 dark:text-gray-100">
                          {service.name}
                        </div>
                        {service.recommended && (
                          <span className="text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 px-2 py-1 rounded">
                            Recommended
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                        {service.description}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-500 mt-2">
                        {service.model}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-3">
                        {service.features.map((feature) => (
                          <span
                            key={feature}
                            className="text-xs bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-1 rounded"
                          >
                            {feature}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  {localService === service.id && (
                    <Check className="w-5 h-5 text-blue-500 flex-shrink-0" />
                  )}
                </div>
              </button>
            ))}
          </div>

          {/* Gemini-specific options */}
          {localService === 'gemini' && (
            <div className="border-t border-gray-200 dark:border-gray-700 p-4 space-y-3">
              <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Gemini Options
              </div>

              {/* File Search Toggle */}
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useFileSearch}
                  onChange={(e) => setUseFileSearch(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-blue-500"
                />
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    Enable File Search RAG
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Search and cite documents
                  </div>
                </div>
              </label>

              {/* Memory Toggle */}
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useMemory}
                  onChange={(e) => setUseMemory(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-blue-500"
                />
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    Enable Mem0 Memory
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Remember conversation context
                  </div>
                </div>
              </label>

              {/* Store ID Display */}
              {fileSearchStoreId && useFileSearch && (
                <div className="mt-3 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
                  <div className="text-xs font-medium text-blue-900 dark:text-blue-200">
                    File Search Store
                  </div>
                  <div className="text-xs text-blue-700 dark:text-blue-300 mt-1 break-all font-mono">
                    {fileSearchStoreId}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="border-t border-gray-200 dark:border-gray-700 p-4 flex gap-2">
            <button
              onClick={() => setIsOpen(false)}
              className="flex-1 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300
                hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Close overlay when clicking outside */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/0 z-40"
          onClick={() => setIsOpen(false)}
        />
      )}
    </div>
  )
}
