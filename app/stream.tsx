import { useAppTheme } from "@/hooks/use-theme-color";
import { getAccessToken, startLive, stopLive } from "@/lib/api";
import { reportError } from "@/store/error.store";
import { usePreferencesStore } from "@/store/preference.store";
import { Ionicons } from "@expo/vector-icons";
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { useKeepAwake } from "expo-keep-awake";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BackHandler,
  Dimensions,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  FadeInUp,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

type EventType =
  | "info"
  | "comment"
  | "gift"
  | "follow"
  | "like"
  | "tts"
  | "sound"
  | "error";

type WsStatus = "connecting" | "connected" | "disconnected";

type StreamEvent = {
  id: string;
  type: EventType;
  message: string;
  time: string;
};

const { width, height } = Dimensions.get("window");
const MAX_EVENTS = 200;

// ---------- helpers ----------

function getWebSocketUrl(token: string): string {
  const backendUrl = (process.env.EXPO_PUBLIC_BACKEND_URL ?? "").replace(
    /\/$/,
    "",
  );
  if (!backendUrl) throw new Error("Backend URL is not configured");
  const wsBase = backendUrl.replace(/^http/, "ws");
  return `${wsBase}/ws/v1/tts?token=${token}`;
}

function formatTime(d: Date) {
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Base64 encoder (avoids relying on btoa for binary data in React Native)
function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out +=
      B64[(n >> 18) & 63] +
      B64[(n >> 12) & 63] +
      B64[(n >> 6) & 63] +
      B64[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + "==";
  } else if (rem === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + "=";
  }
  return out;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

// Plays one audio source (local file or remote URL) and resolves when it finishes.
function playUri(
  uri: string,
  activeRef: React.MutableRefObject<AudioPlayer | null>,
): Promise<void> {
  return new Promise<void>((resolve) => {
    const player = createAudioPlayer({ uri });
    activeRef.current = player;

    const sub = player.addListener("playbackStatusUpdate", (status) => {
      if (status.didJustFinish) {
        sub.remove();
        player.remove();
        if (activeRef.current === player) activeRef.current = null;
        resolve();
      }
    });

    player.play();
  });
}

// ---------- screen ----------

export default function StreamScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const preferences = usePreferencesStore((state) => state.preferences);
  const tiktokUsername = preferences?.tiktok_username ?? null;

  const [wsStatus, setWsStatus] = useState<WsStatus>("connecting");
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const counter = useRef(0);
  const mountedRef = useRef(true);
  const exitingRef = useRef(false);

  // TTS audio buffering and playback
  const ttsChunksRef = useRef<Uint8Array[]>([]);
  const playQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activePlayerRef = useRef<AudioPlayer | null>(null);

  useKeepAwake();

  const isLive = wsStatus === "connected";

  const pushEvent = useCallback((type: EventType, message: string) => {
    counter.current += 1;
    const entry: StreamEvent = {
      id: `${Date.now()}-${counter.current}`,
      type,
      message,
      time: formatTime(new Date()),
    };
    setEvents((prev) => [...prev, entry].slice(-MAX_EVENTS));
  }, []);

  const stopActivePlayer = useCallback(() => {
    const player = activePlayerRef.current;
    if (!player) return;
    try {
      player.pause();
      player.remove();
    } catch {
      // already released
    }
    activePlayerRef.current = null;
  }, []);

  // Sequential playback: items never overlap.
  const enqueuePlayback = useCallback(
    (label: string, job: () => Promise<void>) => {
      playQueueRef.current = playQueueRef.current
        .then(async () => {
          if (!mountedRef.current) return;
          await job();
        })
        .catch((err) => {
          const detail = err instanceof Error ? err.message : String(err);
          pushEvent("error", `${label} failed to play: ${detail}`);
        });
    },
    [pushEvent],
  );

  // Turns the buffered binary chunks for one TTS item into a file and plays it.
  const flushTts = useCallback(() => {
    const chunks = ttsChunksRef.current;
    ttsChunksRef.current = [];
    if (chunks.length === 0) return;

    const audio = concatBytes(chunks);
    const kb = (audio.byteLength / 1024).toFixed(1);
    enqueuePlayback("TTS audio", async () => {
      pushEvent("tts", `Playing TTS audio (${kb} KB)`);
      const path = `${FileSystem.cacheDirectory}tts-${Date.now()}.mp3`;
      await FileSystem.writeAsStringAsync(path, bytesToBase64(audio), {
        encoding: FileSystem.EncodingType.Base64,
      });
      await playUri(path, activePlayerRef);
      FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
    });
  }, [enqueuePlayback, pushEvent]);

  const closeWebSocket = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // already closing or closed
      }
      wsRef.current = null;
    }
    ttsChunksRef.current = [];
  }, []);

  // Allow audio to play in silent mode and in the background.
  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "duckOthers",
    }).catch(() => {});
  }, []);

  // Start the live session, then connect the WebSocket.
  useEffect(() => {
    mountedRef.current = true;

    const startAndConnect = async () => {
      if (!tiktokUsername) {
        pushEvent("error", "Live not started: no TikTok account connected");
        setWsStatus("disconnected");
        return;
      }

      try {
        pushEvent("info", `Starting live session for @${tiktokUsername}…`);
        const liveStatus = await startLive();
        pushEvent("info", `Session: ${liveStatus.status || "unknown"}`);
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        reportError("Failed to start live session: " + detail);
        pushEvent("error", `Failed to start live session: ${detail}`);
        setWsStatus("disconnected");
        return;
      }

      const token = getAccessToken();
      if (!token) {
        pushEvent("error", "No access token available for WebSocket");
        setWsStatus("disconnected");
        return;
      }

      let wsUrl: string;
      try {
        wsUrl = getWebSocketUrl(token);
      } catch {
        pushEvent("error", "Backend URL is not configured");
        setWsStatus("disconnected");
        return;
      }

      pushEvent("info", "Connecting to WebSocket…");

      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer"; // binary TTS chunks arrive as ArrayBuffer
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        setWsStatus("connected");
        pushEvent("info", "WebSocket connected");
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;

        // Binary frame = a piece of the current TTS mp3
        if (typeof event.data !== "string") {
          ttsChunksRef.current.push(new Uint8Array(event.data as ArrayBuffer));
          return;
        }

        let msg: Record<string, any>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          pushEvent("error", "Failed to parse WebSocket message");
          return;
        }

        switch (msg.type) {
          case "ready":
            pushEvent("info", msg.message || "WebSocket ready");
            break;

          case "tiktok_status":
            pushEvent("info", `TikTok: ${msg.status ?? "unknown"}`);
            if (msg.status === "running" || msg.status === "ready") {
              setWsStatus("connected");
            }
            if (msg.error) pushEvent("error", `TikTok error: ${msg.error}`);
            break;

          case "status": {
            const evt = msg.event as string;
            const eventType = (msg.event_type || "comment") as EventType;

            if (evt === "start") {
              ttsChunksRef.current = []; // fresh buffer for this item
              if (eventType === "gift") {
                pushEvent(
                  "gift",
                  `${msg.username ?? "someone"} sent ${msg.gift ?? "a gift"} ×${msg.count ?? 1}`,
                );
              } else if (eventType === "follow") {
                pushEvent("follow", `${msg.username ?? "someone"} followed`);
              } else if (eventType === "like") {
                pushEvent("like", `${msg.username ?? "someone"} liked`);
              } else {
                pushEvent("comment", msg.comment || "");
              }
            } else if (evt === "play") {
              const isSystem = !!msg.system_sound_url;
              const url = msg.system_sound_url || msg.custom_audio_url;
              if (!url) {
                pushEvent("error", "Sound alert has no audio URL");
              } else {
                const label = isSystem ? "System sound" : "Custom audio";
                pushEvent("sound", `${label} playing`);
                enqueuePlayback(label, () => playUri(url, activePlayerRef));
              }
            } else if (evt === "end") {
              flushTts();
              pushEvent("info", "TTS event ended");
            }
            break;
          }

          case "error":
            ttsChunksRef.current = []; // drop partial audio for failed item
            pushEvent("error", msg.detail || "WebSocket error");
            break;

          default:
            pushEvent("info", `Received: ${msg.type}`);
        }
      };

      ws.onerror = (error) => {
        if (!mountedRef.current) return;
        const detail = (error as any)?.message || "WebSocket connection error";
        pushEvent("error", detail);
        setWsStatus("disconnected");
      };

      ws.onclose = (event) => {
        if (!mountedRef.current) return;
        setWsStatus("disconnected");
        if (event && event.code !== 1000) {
          pushEvent("info", `WebSocket closed (code ${event.code})`);
        } else {
          pushEvent("info", "WebSocket disconnected");
        }
      };
    };

    startAndConnect();

    return () => {
      mountedRef.current = false;
      closeWebSocket();
      stopActivePlayer();
    };
  }, [
    tiktokUsername,
    pushEvent,
    closeWebSocket,
    stopActivePlayer,
    enqueuePlayback,
    flushTts,
  ]);

  // Block the Android hardware back button.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => sub.remove();
  }, []);

  const handleExit = useCallback(async () => {
    if (exitingRef.current) return;
    exitingRef.current = true;

    closeWebSocket();
    stopActivePlayer();

    try {
      const result = await stopLive();
      pushEvent("info", result.message || "Live session stopped");
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      reportError("Failed to stop live session: " + err);
      pushEvent("error", `Failed to stop live session: ${detail}`);
    }

    setWsStatus("disconnected");
    router.replace("/(dashboard)");
  }, [closeWebSocket, stopActivePlayer, pushEvent, router]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [events.length]);

  const statusError = !isLive;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      <View style={StyleSheet.absoluteFillObject}>
        <LinearGradient
          colors={theme.bgGradient}
          style={StyleSheet.absoluteFillObject}
        />
        <LinearGradient
          colors={[theme.topGlow, "transparent"]}
          style={styles.topAmbientGlow}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
        />
        <LinearGradient
          colors={[theme.bottomGlow, "transparent"]}
          style={styles.bottomAmbientGlow}
          start={{ x: 0.5, y: 1 }}
          end={{ x: 0.5, y: 0 }}
        />
      </View>

      <View style={styles.content}>
        <Animated.View
          entering={FadeInDown.duration(500)}
          style={styles.header}
        >
          <Text style={[styles.title, { color: theme.onSurface }]}>
            Live Stream
          </Text>
          <View style={styles.statusRow}>
            <StatusDot active={isLive} color={theme.primary} />
            <Text
              style={[
                styles.statusText,
                { color: statusError ? "#E5484D" : theme.onSurfaceVariant },
              ]}
            >
              {isLive
                ? `Live · @${tiktokUsername}`
                : wsStatus === "connecting"
                  ? "Connecting…"
                  : "Live not started"}
            </Text>
          </View>
        </Animated.View>

        <Animated.View
          entering={FadeInUp.duration(500).delay(120)}
          style={[
            styles.logCard,
            {
              backgroundColor: theme.surfaceVariant,
              boxShadow: isDark
                ? "0px 0px 18px #0000004d"
                : "0px 0px 18px #8681814d",
            },
          ]}
        >
          <View style={styles.logHeader}>
            <Ionicons name="pulse" size={16} color={theme.primary} />
            <Text style={[styles.logTitle, { color: theme.onSurface }]}>
              TTS Events
            </Text>
            <Text style={[styles.logCount, { color: theme.onSurfaceVariant }]}>
              {events.length}
            </Text>
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.logScroll}
            contentContainerStyle={styles.logContent}
            showsVerticalScrollIndicator={false}
          >
            {events.length === 0 ? (
              <Text
                style={[styles.emptyText, { color: theme.onSurfaceVariant }]}
              >
                Waiting for events…
              </Text>
            ) : (
              events.map((e) => (
                <Animated.View
                  key={e.id}
                  entering={FadeInUp.duration(250)}
                  style={styles.logRow}
                >
                  <Text
                    style={[styles.logTime, { color: theme.onSurfaceVariant }]}
                  >
                    {e.time}
                  </Text>
                  <View
                    style={[
                      styles.logBadge,
                      { backgroundColor: badgeColor(e.type, theme) },
                    ]}
                  >
                    <Text style={styles.logBadgeText}>{e.type}</Text>
                  </View>
                  <Text
                    style={[
                      styles.logMessage,
                      {
                        color: e.type === "error" ? "#E5484D" : theme.onSurface,
                      },
                    ]}
                  >
                    {e.message}
                  </Text>
                </Animated.View>
              ))
            )}
          </ScrollView>
        </Animated.View>
      </View>

      <Animated.View
        entering={FadeInUp.duration(500).delay(260)}
        style={styles.footer}
      >
        <Pressable
          onPress={handleExit}
          style={[
            styles.exitButton,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: theme.outline,
            },
          ]}
        >
          <Ionicons name="exit-outline" size={18} color={theme.onSurface} />
          <Text style={[styles.exitText, { color: theme.onSurface }]}>
            Exit Stream
          </Text>
        </Pressable>
      </Animated.View>
    </SafeAreaView>
  );
}

function badgeColor(
  type: EventType,
  theme: ReturnType<typeof useAppTheme>["theme"],
) {
  switch (type) {
    case "comment":
      return theme.primary;
    case "gift":
      return "#D4AF37";
    case "follow":
      return "#4CAF50";
    case "like":
      return "#E5484D";
    case "tts":
      return theme.primaryDim;
    case "sound":
      return "#7E57C2";
    case "error":
      return "#E5484D";
    default:
      return theme.surface;
  }
}

function StatusDot({ active, color }: { active: boolean; color: string }) {
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (active) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(0.3, { duration: 700, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        false,
      );
    } else {
      cancelAnimation(pulse);
      pulse.value = withTiming(1, { duration: 200 });
    }
    return () => cancelAnimation(pulse);
  }, [active]);

  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View
      style={[
        styles.dot,
        { backgroundColor: active ? color : "#E5484D" },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topAmbientGlow: {
    position: "absolute",
    top: -60,
    alignSelf: "center",
    width: width * 1.2,
    height: height * 0.45,
    borderRadius: width,
  },
  bottomAmbientGlow: {
    position: "absolute",
    bottom: -60,
    alignSelf: "center",
    width: width * 1.2,
    height: height * 0.35,
    borderRadius: width,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  header: { marginBottom: 20 },
  title: { fontSize: 22, fontWeight: "700", letterSpacing: -0.3 },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  statusText: { fontSize: 13 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  logCard: { flex: 1, borderRadius: 20, padding: 16, marginBottom: 16 },
  logHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  logTitle: { fontSize: 15, fontWeight: "700", flex: 1 },
  logCount: { fontSize: 12 },
  logScroll: { flex: 1 },
  logContent: { gap: 10, paddingBottom: 8 },
  emptyText: { fontSize: 13, textAlign: "center", marginTop: 40 },
  logRow: { gap: 4 },
  logTime: { fontSize: 11 },
  logBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  logBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
    textTransform: "uppercase",
  },
  logMessage: { fontSize: 13, lineHeight: 18 },
  footer: { alignItems: "center", paddingBottom: 16, paddingTop: 4 },
  exitButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 9999,
    borderWidth: 1,
  },
  exitText: { fontSize: 14, fontWeight: "700" },
});
