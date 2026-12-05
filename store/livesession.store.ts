import { buildLiveSocketUrl, startLive, stopLive } from "@/lib/api";
import {
  startBackgroundKeepAlive,
  stopBackgroundKeepAlive,
} from "@/lib/background-audio";
import {
  dropPendingLiveAudio,
  playLiveBuffer,
  playLiveUrl,
  stopLiveAudio,
} from "@/lib/live-audio";
import { friendlyLiveError } from "@/lib/live-errors";
import { isOfflineConfirmed, subscribeNetwork } from "@/lib/network";
import type {
  LiveFeedEvent,
  LiveFeedKind,
  LiveSessionPhase,
} from "@/lib/schema";
import { reportError, reportWarning } from "@/store/error.store";
import { useLiveStatusStore } from "@/store/livestatus.store";
import { setAudioModeAsync } from "expo-audio";
import { AppState } from "react-native";
import { create } from "zustand";

const READY_TIMEOUT_MS = 6_000;
const MAX_EVENTS = 200;
const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const ACTIVE_STATUSES = new Set([
  "waiting",
  "connecting",
  "ready",
  "running",
  "started",
]);

type SocketMessage = {
  type?: string;
  [key: string]: unknown;
};

interface LiveSessionState {
  phase: LiveSessionPhase;
  error: string | null;
  socketConnected: boolean;
  username: string | null;
  events: LiveFeedEvent[];
  isStarting: boolean;
  isStopping: boolean;

  /** POST /v1/live/start, then open the websocket and wait for `ready`. */
  startSession: () => Promise<void>;
  /** Close the websocket, stop TikTok, and clear audio. */
  stopSession: () => Promise<void>;
  /** Resume an existing backend session, or start one if none is running. */
  ensureSession: () => Promise<void>;
  /** Attach the websocket to an already-running session. */
  connectSocket: () => Promise<void>;
  /**
   * Local-only teardown for logout, session expiry and account deletion,
   * when the API is about to become unusable. Never calls the server.
   */
  resetLocalSession: () => void;
}

function getErrorMessage(value: unknown, fallback: string) {
  if (value instanceof Error && value.message) return value.message;
  if (typeof value === "string" && value.trim()) return value;
  return fallback;
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

function asCount(value: unknown, fallback = 1) {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? count : fallback;
}

/** Server sends volume as 0-100; players take 0..1. */
function asVolume(value: unknown): number | undefined {
  const volume = Number(value);
  if (!Number.isFinite(volume)) return undefined;
  return Math.min(1, Math.max(0, volume / 100));
}

function asKind(value: unknown): LiveFeedKind {
  return value === "gift" ||
    value === "like" ||
    value === "follow" ||
    value === "join" ||
    value === "test"
    ? value
    : "comment";
}

function appendEvent(events: LiveFeedEvent[], entry: LiveFeedEvent) {
  const next = [...events, entry];
  return next.length > MAX_EVENTS ? next.slice(next.length - MAX_EVENTS) : next;
}

function closeMessage(code: number, reason?: string) {
  if (code === 4401) {
    return "Your session expired. Please sign in again.";
  }
  if (code === 4409) {
    return friendlyLiveError(
      reason,
      "A live audio stream is already connected for this account.",
    );
  }
  return friendlyLiveError(reason, "The live audio connection closed.");
}

export const useLiveSessionStore = create<LiveSessionState>((set, get) => {
  let socket: WebSocket | null = null;
  let connectPromise: Promise<void> | null = null;
  let startPromise: Promise<void> | null = null;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let restartAttempts = 0;
  let sessionGeneration = 0;
  let eventSeq = 0;
  let activeTtsId: string | null = null;
  const ttsBuffers = new Map<string, Uint8Array[]>();

  const publishStatus = (
    status: string,
    username: string | null,
    error: string | null = null,
  ) => {
    useLiveStatusStore
      .getState()
      .setLiveStatus({ status, username: username ?? "", error });
  };

  const clearRestartTimer = () => {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  const detachAndClose = () => {
    const current = socket;
    socket = null;
    if (!current) return;
    current.onopen = null;
    current.onmessage = null;
    current.onerror = null;
    current.onclose = null;
    try {
      current.close();
    } catch {
      // Already closed.
    }
  };

  const resetTtsBuffers = () => {
    ttsBuffers.clear();
    activeTtsId = null;
  };

  const handleTiktokStatus = (message: SocketMessage) => {
    const status = asString(message.status) ?? "";
    const username = asString(message.username) ?? get().username;
    const error = asString(message.error);

    if (status === "ready" || status === "running" || status === "started") {
      restartAttempts = 0;
      set({ phase: "live", username, error: null });
      publishStatus(status, username, null);
    } else if (status === "waiting") {
      set({ phase: "waiting", username, error: null });
      publishStatus(status, username, null);
    } else if (status === "connecting") {
      set({
        phase: get().phase === "starting" ? "starting" : "connecting",
        username,
      });
      publishStatus(status, username, error);
    } else if (status === "stopping") {
      set({ phase: "stopping", username });
      publishStatus(status, username, error);
    } else if (status === "failed") {
      // The matching `error` frame surfaces the toast; don't report twice.
      const detail = friendlyLiveError(
        error,
        "The live session failed. End the session and try again.",
      );
      set({ phase: "error", username, error: detail });
      publishStatus("failed", username, detail);
    } else if (status === "stopped") {
      set({ phase: "idle", username, socketConnected: false });
      publishStatus("stopped", username, null);
    }
  };

  const markEventPhase = (
    id: string | null,
    key: string,
    message: SocketMessage,
    phase: LiveFeedEvent["phase"],
  ) => {
    set((state) => {
      let matched = false;
      const events = state.events.map((event) => {
        const matches = id ? event.id === id : event.key === key;
        if (!matches) return event;
        matched = true;
        return {
          ...event,
          phase,
          text: asString(message.comment) ?? event.text,
          username: asString(message.username) ?? event.username,
          gift: asString(message.gift) ?? event.gift,
          count: asCount(message.count, event.count),
          alertType: asString(message.alert_type) ?? event.alertType,
        };
      });

      if (matched) return { events };

      // The start frame was missed (reconnect race); still show the event.
      const fallback: LiveFeedEvent = {
        key,
        id,
        kind: asKind(message.event_type),
        username: asString(message.username),
        text: asString(message.comment) ?? "",
        gift: asString(message.gift),
        count: asCount(message.count),
        alertType: asString(message.alert_type) ?? "tts",
        phase,
        createdAt: Date.now(),
      };
      return { events: appendEvent(events, fallback) };
    });
  };

  const handleStatus = (message: SocketMessage) => {
    const id = message.id == null ? null : String(message.id);
    const key = id ? `id:${id}` : `local:${++eventSeq}`;
    const phase = message.event;
    const alertType = asString(message.alert_type) ?? "tts";

    if (phase === "start") {
      set((state) => {
        const existing = id
          ? state.events.findIndex((event) => event.id === id)
          : -1;

        if (existing >= 0) {
          const events = state.events.slice();
          events[existing] = {
            ...events[existing],
            text: asString(message.comment) ?? events[existing].text,
            username: asString(message.username) ?? events[existing].username,
            gift: asString(message.gift) ?? events[existing].gift,
            count: asCount(message.count, events[existing].count),
            alertType,
            phase: "start",
          };
          return { events };
        }

        return {
          events: appendEvent(state.events, {
            key,
            id,
            kind: asKind(message.event_type),
            username: asString(message.username),
            text: asString(message.comment) ?? "",
            gift: asString(message.gift),
            count: asCount(message.count),
            alertType,
            phase: "start",
            createdAt: Date.now(),
          }),
        };
      });

      if (alertType === "tts" && id) {
        if (activeTtsId && activeTtsId !== id) ttsBuffers.delete(activeTtsId);
        activeTtsId = id;
        ttsBuffers.set(id, []);
      }
      return;
    }

    if (phase === "play" || phase === "end") {
      markEventPhase(id, key, message, phase);
    }

    if (phase === "play") {
      playLiveUrl(
        asString(message.system_sound_url) ??
          asString(message.custom_audio_url),
        asVolume(message.volume),
      );
      return;
    }

    if (phase === "end" && alertType === "tts") {
      const ttsId = activeTtsId ?? id;
      const chunks = ttsId ? ttsBuffers.get(ttsId) : undefined;
      if (ttsId) ttsBuffers.delete(ttsId);
      if (activeTtsId === ttsId) activeTtsId = null;

      if (ttsId && chunks?.length) {
        const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        playLiveBuffer(merged.buffer, ttsId, asVolume(message.volume));
      }
    }
  };

  const handleSocketError = (message: SocketMessage) => {
    const detail = friendlyLiveError(
      message.detail,
      "The live stream reported an error. End the session and try again.",
    );
    const id = message.id == null ? null : String(message.id);

    if (id) markEventPhase(id, `id:${id}`, message, "error");
    set({ error: detail });
    reportError("Live session: " + detail);
  };

  const handleBinary = (data: ArrayBuffer) => {
    if (!activeTtsId) return;
    const chunks = ttsBuffers.get(activeTtsId);
    if (!chunks) return;
    chunks.push(new Uint8Array(data.slice(0)));
  };

  function openSocket() {
    return new Promise<void>((resolve, reject) => {
      let url: string;
      try {
        url = buildLiveSocketUrl();
      } catch (error) {
        reject(error);
        return;
      }

      detachAndClose();

      let settled = false;
      let timeout: ReturnType<typeof setTimeout> | null = null;

      const settleOk = () => {
        if (settled) return;
        settled = true;
        if (timeout) clearTimeout(timeout);
        resolve();
      };

      const settleError = (error: unknown) => {
        if (settled) return;
        settled = true;
        if (timeout) clearTimeout(timeout);
        reject(error);
      };

      const ws = new WebSocket(url);
      socket = ws;
      ws.binaryType = "arraybuffer";

      timeout = setTimeout(() => {
        if (ws.readyState === WebSocket.OPEN) {
          settleOk();
          return;
        }
        settleError(
          new Error("Timed out connecting to the live audio stream."),
        );
        detachAndClose();
      }, READY_TIMEOUT_MS);

      ws.onopen = () => {
        set({ socketConnected: true });
        if (get().phase === "starting") set({ phase: "connecting" });
      };

      ws.onmessage = (event) => {
        if (typeof event.data === "string") {
          let message: SocketMessage;
          try {
            message = JSON.parse(event.data) as SocketMessage;
          } catch {
            return;
          }

          if (message.type === "ready") {
            set({
              socketConnected: true,
              username: asString(message.tiktok_username) ?? get().username,
            });
            settleOk();
            return;
          }

          if (message.type === "tiktok_status") {
            handleTiktokStatus(message);
            if (
              message.status === "ready" ||
              message.status === "running" ||
              message.status === "started"
            ) {
              settleOk();
            }
            return;
          }

          if (message.type === "status") {
            handleStatus(message);
            return;
          }

          if (message.type === "error") {
            handleSocketError(message);
          }
          return;
        }

        if (event.data instanceof ArrayBuffer) {
          handleBinary(event.data);
          return;
        }

        // Some platforms deliver binary frames as Blobs.
        const blob = event.data as unknown as { arrayBuffer?: () => Promise<ArrayBuffer> };
        if (typeof blob?.arrayBuffer === "function") {
          void blob
            .arrayBuffer()
            .then((buffer) => handleBinary(buffer))
            .catch(() => {});
        }
      };

      ws.onerror = () => {
        settleError(
          new Error("Unable to reach the live audio stream. Check your connection."),
        );
      };

      ws.onclose = (event) => {
        if (socket === ws) socket = null;
        set({ socketConnected: false });

        if (!settled) {
          // The caller awaiting connectSocket() handles the failure state.
          settleError(new Error(closeMessage(event.code, event.reason)));
          return;
        }

        if (get().phase === "stopping" || get().phase === "idle") return;

        if (event.code === 4401) {
          const detail = closeMessage(event.code, event.reason);
          set({ phase: "error", error: detail });
          publishStatus("failed", get().username, detail);
          reportError("Live session: " + detail);
          return;
        }

        if (event.code === 4409) {
          const detail = closeMessage(event.code, event.reason);
          set({ phase: "error", error: detail });
          publishStatus("failed", get().username, detail);
          reportError("Live session: " + detail);
          return;
        }

        // Network drops, app suspension while the user is in another app, and
        // TikTok hiccups all arrive here. None of them should end the session:
        // retry with jittered exponential backoff for as long as the user still
        // has a session open, and resume on foreground/network recovery.
        scheduleReconnect();
      };
    });
  }

  function reconnectDelay(attempt: number) {
    const base = Math.min(
      RECONNECT_BASE_MS * 2 ** Math.min(attempt, 6),
      RECONNECT_MAX_MS,
    );
    // ±20% jitter so a fleet of clients does not reconnect in lockstep.
    return Math.round(base * (0.8 + Math.random() * 0.4));
  }

  function scheduleReconnect() {
    if (restartTimer) return;

    const phase = get().phase;
    if (phase === "stopping" || phase === "idle") return;

    // Do not dial a radio that is known to be down; subscribeNetwork resumes
    // the session as soon as connectivity returns.
    if (isOfflineConfirmed()) {
      set({ phase: "connecting", error: null });
      return;
    }

    const delay = reconnectDelay(restartAttempts);
    restartAttempts += 1;

    set({ phase: "connecting", error: null });
    reportWarning("Connection lost. Reconnecting…");
    // Keep the audio session alive through the gap, or iOS suspends us while
    // we are waiting to retry. Drop alerts that went stale while the socket
    // was down — a late backlog is worse than silence.
    startBackgroundKeepAlive();
    dropPendingLiveAudio();

    restartTimer = setTimeout(() => {
      restartTimer = null;
      const current = get().phase;
      if (current === "stopping" || current === "idle") return;

      void (async () => {
        // If the backend still holds the session (it keeps it for a grace
        // window after a drop), re-attaching the socket is enough and keeps
        // the feed intact. Otherwise rebuild the session.
        try {
          await useLiveStatusStore.getState().fetchLiveStatus(true);
          const status = useLiveStatusStore.getState().status;
          if (status && ACTIVE_STATUSES.has(status.status)) {
            set({
              phase:
                status.status === "waiting"
                  ? "waiting"
                  : status.status === "connecting"
                    ? "connecting"
                    : "live",
              error: null,
            });
            await get().connectSocket();
            restartAttempts = 0;
            return;
          }
        } catch {
          // Status probe failed; fall through to a full restart.
        }

        try {
          await begin(true);
        } catch {
          if (get().phase !== "stopping" && get().phase !== "idle") {
            scheduleReconnect();
          }
        }
      })();
    }, delay);
  }

  async function begin(isRetry: boolean) {
    if (get().isStarting || get().isStopping) return;

    const generation = sessionGeneration;

    set({
      isStarting: true,
      error: null,
      socketConnected: false,
      phase: isRetry ? "connecting" : "starting",
      events: isRetry ? get().events : [],
    });

    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        // Alerts must mix with the user's game audio instead of interrupting
        // it, and a mixable session is far less likely to be torn down when a
        // foreground game activates its own audio session.
        shouldPlayInBackground: true,
        interruptionMode: "mixWithOthers",
      });
    } catch {
      // Audio mode is best-effort; playback still works with the default.
    }

    // Hold an audio session for the whole live session so iOS does not suspend
    // us during the silent gaps between alerts (see lib/background-audio.ts).
    startBackgroundKeepAlive();

    try {
      const result = await startLive();
      if (generation !== sessionGeneration) {
        try {
          await stopLive();
        } catch {
          // Superseded by a stop; nothing else to do.
        }
        return;
      }

      if (!isRetry) restartAttempts = 0;

      const username = asString(result.username) ?? get().username;
      const nextPhase =
        result.status === "ready" ||
        result.status === "running" ||
        result.status === "started"
          ? "live"
          : result.status === "waiting"
            ? "waiting"
            : "connecting";
      if (nextPhase === "live") restartAttempts = 0;
      set({ username, phase: nextPhase });
      publishStatus(result.status, username, asString(result.error));

      await get().connectSocket();

      if (generation !== sessionGeneration) {
        detachAndClose();
        return;
      }

      // The socket may already have reported a newer status (waiting →
      // connecting → ready) while this continuation was queued. Only clear the
      // starting flags; never overwrite the fresher phase with the start
      // response.
      const currentPhase = get().phase;
      if (
        currentPhase === "error" ||
        currentPhase === "stopping" ||
        currentPhase === "idle"
      ) {
        set({ isStarting: false });
      } else {
        set({ isStarting: false, error: null });
      }
    } catch (error) {
      if (generation !== sessionGeneration) return;

      // A failed connect may also have queued an auto-restart from onclose.
      clearRestartTimer();
      const detail = friendlyLiveError(
        error,
        "Failed to start the live session. End the session and try again.",
      );
      set({
        phase: "error",
        isStarting: false,
        socketConnected: false,
        error: detail,
      });
      publishStatus("failed", get().username, detail);
      reportError("Failed to start live session: " + detail);

      detachAndClose();
      stopLiveAudio();
      // The silent player was started before the request; a terminal failure
      // must not leave it looping forever with no session behind it.
      stopBackgroundKeepAlive();
      resetTtsBuffers();
      try {
        await stopLive();
      } catch {
        // Best-effort cleanup.
      }
      throw error;
    }
  }

  return {
    phase: "idle",
    error: null,
    socketConnected: false,
    username: null,
    events: [],
    isStarting: false,
    isStopping: false,

    startSession: () => {
      if (startPromise) return startPromise;
      clearRestartTimer();
      startPromise = begin(false).finally(() => {
        startPromise = null;
      });
      return startPromise;
    },

    resetLocalSession: () => {
      sessionGeneration += 1;
      clearRestartTimer();
      detachAndClose();
      stopLiveAudio();
      stopBackgroundKeepAlive();
      resetTtsBuffers();
      useLiveStatusStore.getState().clearLiveStatus();
      set({
        isStarting: false,
        isStopping: false,
        phase: "idle",
        socketConnected: false,
        error: null,
        events: [],
        username: null,
      });
    },

    stopSession: async () => {
      if (get().isStopping) return;

      sessionGeneration += 1;
      clearRestartTimer();
      set({ isStopping: true, phase: "stopping", error: null });
      detachAndClose();
      stopLiveAudio();
      stopBackgroundKeepAlive();
      resetTtsBuffers();

      try {
        await stopLive();
      } catch (error) {
        reportWarning(
          "The live session was closed locally, but the server did not confirm: " +
            getErrorMessage(error, "unknown error"),
        );
      }

      publishStatus("stopped", get().username, null);
      set({
        isStarting: false,
        isStopping: false,
        phase: "idle",
        socketConnected: false,
        error: null,
        events: [],
      });
    },

    connectSocket: () => {
      if (connectPromise) return connectPromise;
      if (socket && socket.readyState === WebSocket.OPEN) {
        return Promise.resolve();
      }

      connectPromise = openSocket().finally(() => {
        connectPromise = null;
      });
      return connectPromise;
    },

    ensureSession: async () => {
      const state = get();
      if (state.isStarting || state.isStopping) return;

      if (
        socket &&
        socket.readyState === WebSocket.OPEN &&
        (state.phase === "live" ||
          state.phase === "waiting" ||
          state.phase === "connecting" ||
          state.phase === "starting")
      ) {
        return;
      }

      const generation = sessionGeneration;

      try {
        await useLiveStatusStore.getState().fetchLiveStatus(true);
        if (generation !== sessionGeneration) return;

        const status = useLiveStatusStore.getState().status;

        if (status && ACTIVE_STATUSES.has(status.status)) {
          const nextPhase =
            status.status === "waiting"
              ? "waiting"
              : status.status === "connecting"
                ? "connecting"
                : "live";
          set({
            phase: nextPhase,
            username: asString(status.username) ?? state.username,
          });
          await get().connectSocket();
          if (generation !== sessionGeneration) return;
          restartAttempts = 0;
          return;
        }
      } catch {
        // Fall through and start a fresh session.
      }

      if (generation !== sessionGeneration) return;
      await get().startSession();
    },
  };
});

/**
 * Resume the session the moment the app regains focus or connectivity
 * returns, instead of waiting out the backoff timer. This is what makes
 * "open a game, come back" and "walk through a dead zone" feel seamless.
 */
AppState.addEventListener("change", (nextState) => {
  if (nextState !== "active") return;

  const state = useLiveSessionStore.getState();
  if (
    state.phase !== "live" &&
    state.phase !== "waiting" &&
    state.phase !== "connecting"
  )
    return;

  startBackgroundKeepAlive();
  void state.ensureSession().catch(() => {
    // Recovery exhausted its own retries; the onclose path owns the next one.
  });
});

subscribeNetwork((status) => {
  if (status !== "online") return;

  const state = useLiveSessionStore.getState();
  if (
    state.phase !== "live" &&
    state.phase !== "waiting" &&
    state.phase !== "connecting"
  )
    return;

  startBackgroundKeepAlive();
  void state.ensureSession().catch(() => {});
});
