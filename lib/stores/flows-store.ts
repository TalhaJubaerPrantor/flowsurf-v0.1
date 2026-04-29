import { create } from 'zustand'
import type { Canvas } from '@/lib/types/database'

export interface FlowSummary extends Pick<Canvas, 'id' | 'title' | 'created_at' | 'updated_at'> {
  archived_at?: string | null
}

interface FlowsState {
  flows: FlowSummary[]
  selectedFlowId: string | null
  isLoading: boolean
  error: string | null
  setFlows: (flows: FlowSummary[]) => void
  setSelectedFlow: (id: string | null) => void
  upsertFlow: (flow: FlowSummary) => void
  removeFlow: (id: string) => void
  setLoading: (value: boolean) => void
  setError: (message: string | null) => void
  reset: () => void
}

function sortFlows(flows: FlowSummary[]) {
  return [...flows].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  )
}

export const useFlowsStore = create<FlowsState>((set) => ({
  flows: [],
  selectedFlowId: null,
  isLoading: false,
  error: null,
  setFlows: (flows) => set({ flows: sortFlows(flows) }),
  setSelectedFlow: (id) => set({ selectedFlowId: id }),
  upsertFlow: (flow) =>
    set((state) => {
      const existingIndex = state.flows.findIndex((item) => item.id === flow.id)
      const updatedFlows = [...state.flows]
      if (existingIndex >= 0) {
        updatedFlows[existingIndex] = { ...updatedFlows[existingIndex], ...flow }
      } else {
        updatedFlows.push(flow)
      }
      return { flows: sortFlows(updatedFlows) }
    }),
  removeFlow: (id) =>
    set((state) => ({
      flows: state.flows.filter((flow) => flow.id !== id),
      selectedFlowId: state.selectedFlowId === id ? null : state.selectedFlowId,
    })),
  setLoading: (value) => set({ isLoading: value }),
  setError: (message) => set({ error: message }),
  reset: () => set({ flows: [], selectedFlowId: null, isLoading: false, error: null }),
}))
