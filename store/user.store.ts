import { getCurrentUser, getTikTokImage } from "@/lib/api";
import { clearSentryUser, identifySentryUser } from "@/lib/sentry";
import type { UserProfile } from "@/lib/schema";
import { create } from "zustand";

type UserState = {
  user: UserProfile | null;
  isLoading: boolean;
  error: string | null;

  fetchUser: (force?: boolean) => Promise<void>;
  /** Apply a TikTok avatar right away, before the stored image is ready. */
  applyTikTokImage: (ttImage: string | null) => void;
  /** Fetch and store the TikTok image when the profile has none yet. */
  fetchTikTokImage: () => Promise<void>;
  applyLocalPlan: (
    plan: "essential" | "pro",
    subscriptionEndsAt: string,
  ) => void;
  clearUser: () => void;
  clearError: () => void;
};

// Deduplicate image fetches across screens (dashboard + settings).
let ttImagePromise: Promise<string | null> | null = null;

export const useUserStore = create<UserState>((set, get) => ({
  user: null,
  isLoading: false,
  error: null,

  fetchUser: async (force = false) => {
    const { user, isLoading } = get();
    if (isLoading) return;
    if (user && !force) return;
    set({ isLoading: true, error: null });
    try {
      const user = await getCurrentUser();
      identifySentryUser(user);
      set({ user });
    } catch (error) {
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to load your profile.",
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  applyTikTokImage: (ttImage) =>
    set((state) => ({
      user: state.user ? { ...state.user, tt_image: ttImage } : state.user,
    })),

  fetchTikTokImage: async () => {
    const { user } = get();
    if (!user || user.tt_image) return;

    if (!ttImagePromise) {
      ttImagePromise = getTikTokImage()
        .then((response) => response.tt_image || null)
        .finally(() => {
          ttImagePromise = null;
        });
    }

    const ttImage = await ttImagePromise;
    if (ttImage) {
      set((state) => ({
        user: state.user ? { ...state.user, tt_image: ttImage } : state.user,
      }));
    }
  },

  applyLocalPlan: (plan, subscriptionEndsAt) =>
    set((state) => ({
      user: state.user
        ? {
            ...state.user,
            plan,
            subscription_status: "active",
            subscription_ends_at: subscriptionEndsAt,
          }
        : state.user,
    })),

  clearUser: () => {
    clearSentryUser();
    set({ user: null, error: null, isLoading: false });
  },

  clearError: () => set({ error: null }),
}));
