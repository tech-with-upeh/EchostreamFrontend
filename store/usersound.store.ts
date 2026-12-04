import { getUserSounds, uploadSound } from "@/lib/api";
import { ensurePreviewAudioMode } from "@/lib/audio-mode";
import type { SystemSound, UserSoundUploadResponse } from "@/lib/schema";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { create } from "zustand";

// Bumped on every playPreview call; lets a resolved-but-stale call detect
// that a newer call has since taken over, so it can dispose its own
// player instead of clobbering/racing with the active one.
let requestSeq = 0;

function disposePlayer(
  player: AudioPlayer | null,
  subscription?: { remove: () => void },
) {
  if (!player) return;
  try {
    subscription?.remove();
  } catch {
    // listener may already be gone — safe to ignore
  }
  try {
    player.pause();
    player.remove();
  } catch {
    // player may already be disposed — safe to ignore
  }
}

type UserSoundState = {
  userSounds: SystemSound[] | null;
  isLoading: boolean;
  error: string | null;

  uploading: boolean;
  uploadError: string | null;

  playingSoundId: number | null;
  loadingSoundId: number | null;
  player: AudioPlayer | null;

  fetchUserSounds: (force?: boolean) => Promise<void>;
  uploadUserSound: (
    name: string,
    asset: { uri: string; name: string; mimeType?: string | null },
  ) => Promise<UserSoundUploadResponse>;

  playPreview: (soundId: number, publicUrl: string) => Promise<void>;
  stopPreview: () => void;

  // Call when a sound is deleted/replaced server-side; stops it if it is
  // currently playing so a removed row can't keep making noise.
  evictSound: (soundId: number) => Promise<void>;

  clearUserSounds: () => void;
  clearError: () => void;
  cleanup: () => void;
};

export const useUserSoundsStore = create<UserSoundState>((set, get) => {
  // Not part of state: we don't want subscription objects triggering
  // re-renders, just want them reachable for cleanup.
  let activeSubscription: { remove: () => void } | null = null;

  const stop = () => {
    // Invalidate any request still awaiting the audio mode, so a stop/unmount
    // cannot be followed by that request playing.
    requestSeq += 1;

    const player = get().player;
    disposePlayer(player, activeSubscription ?? undefined);
    activeSubscription = null;

    set({ player: null, playingSoundId: null, loadingSoundId: null });
  };

  return {
    userSounds: null,
    isLoading: false,
    error: null,

    uploading: false,
    uploadError: null,

    playingSoundId: null,
    loadingSoundId: null,
    player: null,

    fetchUserSounds: async (force = false) => {
      const { userSounds, isLoading } = get();

      if (isLoading) return;
      // An empty list is treated as "not loaded yet": sounds can be uploaded
      // after the screen mounted, and caching [] would hide them forever.
      if (userSounds?.length && !force) return;

      set({ isLoading: true, error: null });

      try {
        const data = await getUserSounds();
        set({ userSounds: data, isLoading: false, error: null });
      } catch (err) {
        set({
          isLoading: false,
          error:
            err instanceof Error ? err.message : "Failed to load your sounds",
        });
        throw err;
      }
    },

    uploadUserSound: async (name, asset) => {
      set({ uploading: true, uploadError: null });

      try {
        const result = await uploadSound(name, asset);

        // Show it immediately without waiting on a refetch.
        set((state) => ({
          userSounds: [
            {
              id: result.id,
              name: result.name,
              public_url: result.public_url,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            ...(state.userSounds ?? []),
          ],
          uploading: false,
        }));

        return result;
      } catch (err) {
        set({
          uploading: false,
          uploadError:
            err instanceof Error ? err.message : "Failed to upload sound",
        });
        throw err;
      }
    },

    playPreview: async (soundId, publicUrl) => {
      const current = get();

      // Tapping the currently playing (or still starting) sound cancels it.
      if (
        current.playingSoundId === soundId ||
        current.loadingSoundId === soundId
      ) {
        stop();
        return;
      }

      // Stop anything currently playing before starting a new one. `stop`
      // also cancels any request that is still in flight.
      stop();
      const myRequestId = ++requestSeq;
      set({ player: null, playingSoundId: null, loadingSoundId: soundId });

      // Without this, iOS mutes previews while the ringer switch is silent.
      await ensurePreviewAudioMode();

      // A newer playPreview/stop call took over while we awaited the mode.
      if (requestSeq !== myRequestId) return;

      try {
        // Stream straight from storage instead of downloading first: this is
        // the same path live alerts use, and a failed/partial download used
        // to leave the preview silent with no error the user could see.
        const player = createAudioPlayer(publicUrl);

        set({ player, loadingSoundId: null, playingSoundId: soundId });

        player.play();

        const subscription = player.addListener(
          "playbackStatusUpdate",
          (status) => {
            if (status.didJustFinish) {
              subscription.remove();
              if (activeSubscription === subscription) {
                activeSubscription = null;
              }
              player.remove();

              set((state) => ({
                player: state.playingSoundId === soundId ? null : state.player,
                playingSoundId:
                  state.playingSoundId === soundId
                    ? null
                    : state.playingSoundId,
              }));
            }
          },
        );

        activeSubscription = subscription;
      } catch (error) {
        if (requestSeq === myRequestId) {
          set({ player: null, loadingSoundId: null, playingSoundId: null });
        }
        throw error;
      }
    },

    stopPreview: () => {
      stop();
    },

    evictSound: async (soundId) => {
      if (
        get().playingSoundId === soundId ||
        get().loadingSoundId === soundId
      ) {
        stop();
      }
    },

    clearUserSounds: () => {
      stop();
      set({ userSounds: null, error: null, isLoading: false });
    },

    clearError: () => {
      set({ error: null, uploadError: null });
    },

    cleanup: () => {
      stop();
    },
  };
});
