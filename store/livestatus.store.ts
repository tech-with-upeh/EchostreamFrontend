import { getLiveStatus } from "@/lib/api";
import type { LiveStatus } from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { create } from "zustand";

interface LiveStatusState {
  status: LiveStatus | null;
  isLoading: boolean; // true only for the very first fetch ever
  hasFetchedOnce: boolean;
  fetchLiveStatus: (force?: boolean) => Promise<void>;
  /** Update the cached status without a round-trip (websocket state, start/stop). */
  setLiveStatus: (status: LiveStatus) => void;
  /** Forget the cached status when the owning account signs out. */
  clearLiveStatus: () => void;
}

export const useLiveStatusStore = create<LiveStatusState>((set, get) => ({
  status: null,
  isLoading: false,
  hasFetchedOnce: false,

  fetchLiveStatus: async (force = false) => {
    const { hasFetchedOnce } = get();

    // First-ever fetch: show loading state.
    // Subsequent fetches: keep showing cached `status`, fetch silently.
    if (!hasFetchedOnce || force) {
      set({ isLoading: true });
    }

    try {
      const data = await getLiveStatus();
      set({ status: data, isLoading: false, hasFetchedOnce: true });
    } catch (err) {
      reportError("Failed to load live status: " + err);
      // Keep whatever we already had cached; just stop loading.
      set({ isLoading: false, hasFetchedOnce: true });
    }
  },

  setLiveStatus: (status) =>
    set({ status, isLoading: false, hasFetchedOnce: true }),

  clearLiveStatus: () =>
    set({ status: null, isLoading: false, hasFetchedOnce: false }),
}));
