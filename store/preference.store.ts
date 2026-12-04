import {
  getPreferences,
  resetPreferences as apiResetPreferences,
} from "@/lib/api";
import type { Preferences } from "@/lib/schema";
import { create } from "zustand";

type PreferencesState = {
  preferences: Preferences | null;
  isLoading: boolean;
  /** True once the first fetch has settled (success or failure). */
  hasFetchedOnce: boolean;
  error: string | null;

  fetchPreferences: (force?: boolean) => Promise<void>;
  setPreferences: (preferences: Preferences) => void;
  /** Restore the server-side Starter defaults. */
  resetPreferences: () => Promise<Preferences>;
  clearPreferences: () => void;
  clearError: () => void;
};

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  preferences: null,
  isLoading: false,
  hasFetchedOnce: false,
  error: null,

  fetchPreferences: async (force = false) => {
    const { preferences, isLoading } = get();
    if (isLoading) return;
    if (preferences && !force) return;
    set({ isLoading: true, error: null });

    try {
      const preferences = await getPreferences();
      set({ preferences });
    } catch (error) {
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to load your preferences.",
      });

      throw error;
    } finally {
      set({ isLoading: false, hasFetchedOnce: true });
    }
  },

  setPreferences: (preferences) => {
    set({ preferences, error: null, hasFetchedOnce: true });
  },

  resetPreferences: async () => {
    const preferences = await apiResetPreferences();
    set({ preferences, error: null, hasFetchedOnce: true });
    return preferences;
  },

  clearPreferences: () => {
    set({
      preferences: null,
      error: null,
      isLoading: false,
      hasFetchedOnce: false,
    });
  },

  clearError: () => {
    set({ error: null });
  },
}));
