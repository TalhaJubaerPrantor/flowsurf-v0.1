import { create } from 'zustand'

interface ChatSelectionStore {
  selectedChatNodeIds: Set<string>
  toggleChatNode: (nodeId: string) => void
  selectChatNode: (nodeId: string) => void
  deselectChatNode: (nodeId: string) => void
  clearSelection: () => void
  isSelected: (nodeId: string) => boolean
  getSelectedCount: () => number
}

export const useChatSelectionStore = create<ChatSelectionStore>((set, get) => ({
  selectedChatNodeIds: new Set<string>(),

  toggleChatNode: (nodeId: string) => {
    set((state) => {
      const newSet = new Set(state.selectedChatNodeIds)
      if (newSet.has(nodeId)) {
        newSet.delete(nodeId)
      } else {
        newSet.add(nodeId)
      }
      return { selectedChatNodeIds: newSet }
    })
  },

  selectChatNode: (nodeId: string) => {
    set((state) => {
      const newSet = new Set(state.selectedChatNodeIds)
      newSet.add(nodeId)
      return { selectedChatNodeIds: newSet }
    })
  },

  deselectChatNode: (nodeId: string) => {
    set((state) => {
      const newSet = new Set(state.selectedChatNodeIds)
      newSet.delete(nodeId)
      return { selectedChatNodeIds: newSet }
    })
  },

  clearSelection: () => {
    set({ selectedChatNodeIds: new Set<string>() })
  },

  isSelected: (nodeId: string) => {
    return get().selectedChatNodeIds.has(nodeId)
  },

  getSelectedCount: () => {
    return get().selectedChatNodeIds.size
  },
}))

