'use client';

import { createBoundStore } from './create-store';
import { persist } from 'zustand/middleware';

interface AISettingsState {
  isLowCostMode: boolean;
  toggleLowCostMode: () => void;
  setLowCostMode: (enabled: boolean) => void;
}

const STORAGE_KEY = 'ai-settings-preference';

export const useAISettingsStore = createBoundStore<AISettingsState>(
  persist(
    (set) => ({
      isLowCostMode: false, // Default value, will be overwritten by persist

      toggleLowCostMode: () => set((state: AISettingsState) => ({ isLowCostMode: !state.isLowCostMode })),

      setLowCostMode: (enabled: boolean) => set({ isLowCostMode: enabled }),
    }),
    {
      name: STORAGE_KEY, // unique name for localStorage key
    }
  ) as any
);
