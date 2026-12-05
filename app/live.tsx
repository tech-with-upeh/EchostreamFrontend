import { useAppTheme } from "@/hooks/use-theme-color";
import type { LiveFeedEvent, LiveFeedKind } from "@/lib/schema";
import { useLiveSessionStore } from "@/store/livesession.store";
import { Ionicons } from "@expo/vector-icons";
import { useKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeInUp } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

const COMMENT_GREEN = "#22C55E";
const GIFT_RED = "#EF4444";
const LIKE_BLUE = "#3B82F6";
const FOLLOW_CYAN = "#06B6D4";
const JOIN_AMBER = "#F59E0B";
const ERROR_RED = "#EF4444";

const KIND_META: Record<
  LiveFeedKind,
  { label: string; color: string; textColor: string }
> = {
  comment: { label: "Comment", color: COMMENT_GREEN, textColor: "#0F172A" },
  gift: { label: "Gift", color: GIFT_RED, textColor: "#FFFFFF" },
  like: { label: "Like", color: LIKE_BLUE, textColor: "#FFFFFF" },
  follow: { label: "Follow", color: FOLLOW_CYAN, textColor: "#0F172A" },
  join: { label: "Join", color: JOIN_AMBER, textColor: "#0F172A" },
  test: { label: "Test", color: "#A855F7", textColor: "#FFFFFF" },
};

/** After this long in `connecting`, suggest ending and restarting. */
const SLOW_CONNECT_MS = 60_000;

function statusCopy(
  phase: ReturnType<typeof useLiveSessionStore.getState>["phase"],
  username: string | null,
  slowConnect = false,
) {
  switch (phase) {
    case "starting":
      return "Starting session…";
    case "waiting":
      return username
        ? `Waiting for @${username} to go live…`
        : "Waiting for your TikTok live…";
    case "connecting":
      if (slowConnect) {
        return username
          ? `Still connecting to @${username}…`
          : "Still connecting…";
      }
      return username ? `Connecting to @${username}…` : "Connecting…";
    case "live":
      return username ? `Live · @${username}` : "Live";
    case "stopping":
      return "Ending session…";
    case "error":
      return "Session error";
    default:
      return "Session stopped";
  }
}

function statusColor(
  phase: ReturnType<typeof useLiveSessionStore.getState>["phase"],
) {
  switch (phase) {
    case "live":
      return COMMENT_GREEN;
    case "starting":
    case "waiting":
    case "connecting":
      return "#F59E0B";
    case "error":
      return ERROR_RED;
    default:
      return "#9CA3AF";
  }
}

function eventText(event: LiveFeedEvent) {
  const user = event.username ? `@${event.username}` : "Someone";

  switch (event.kind) {
    case "comment":
      return event.text ? `${user}: ${event.text}` : `${user} commented`;
    case "gift":
      return `${user} sent ${event.gift ?? "a gift"}${
        event.count > 1 ? ` ×${event.count}` : ""
      }`;
    case "like":
      return `${user} sent ${event.count > 1 ? `${event.count} ` : ""}likes`;
    case "follow":
      return `${user} followed`;
    case "join":
      return `${user} joined`;
    default:
      return event.text || "Test event";
  }
}

export default function LiveSessionScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  // Screen lock suspends background audio just like backgrounding does. Keep
  // the display awake while the session screen is open.
  useKeepAwake();
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [slowConnect, setSlowConnect] = useState(false);

  const phase = useLiveSessionStore((state) => state.phase);
  const error = useLiveSessionStore((state) => state.error);
  const username = useLiveSessionStore((state) => state.username);
  const events = useLiveSessionStore((state) => state.events);
  const ensureSession = useLiveSessionStore((state) => state.ensureSession);
  const stopSession = useLiveSessionStore((state) => state.stopSession);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    // Deep links and JS reloads land here without a session; reconnect or
    // start one so the page is always usable.
    void ensureSession().catch(() => {});
  }, [ensureSession]);

  useEffect(() => {
    if (phase !== "connecting") {
      setSlowConnect(false);
      return;
    }

    const timer = setTimeout(() => setSlowConnect(true), SLOW_CONNECT_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (!events.length) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [events.length]);

  const handleCancelEnd = () => setConfirmEndOpen(false);

  const handleEndSession = () => {
    setConfirmEndOpen(false);
    // stopSession closes the socket synchronously, so leaving right away is
    // safe even if the stop request is still in flight.
    void stopSession();
    router.back();
  };

  const renderEvent = (event: LiveFeedEvent) => {
    const meta = KIND_META[event.kind];

    return (
      <View key={event.key} style={styles.eventRow}>
        <View style={[styles.eventTypeBadge, { backgroundColor: meta.color }]}>
          <Text style={[styles.eventTypeText, { color: meta.textColor }]}>
            {meta.label}
          </Text>
        </View>
        <Text
          style={[styles.eventText, { color: theme.onSurface }]}
          numberOfLines={3}
        >
          {eventText(event)}
        </Text>
        {event.phase === "start" || event.phase === "play" ? (
          <View style={[styles.eventDot, { backgroundColor: meta.color }]} />
        ) : null}
      </View>
    );
  };

  const isBusy = phase === "starting" || phase === "connecting";
  const isWaiting = phase === "waiting";

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <Pressable
        style={styles.endCloseButton}
        onPress={() => setConfirmEndOpen(true)}
        hitSlop={12}
        accessibilityLabel="Close session"
      >
        <Ionicons name="close" size={20} color={theme.onSurfaceVariant} />
      </Pressable>

      <View
        style={[
          styles.scroll,
          { paddingTop: 20, paddingBottom: 24, marginHorizontal: 20 },
        ]}
      >
        <Animated.View
          entering={FadeInUp.duration(500)}
          style={[styles.card, { backgroundColor: theme.surface }]}
        >
          <View
            style={[
              styles.statusRow,
              { borderBottomColor: theme.outline },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: statusColor(phase) },
              ]}
            />
            <Text style={[styles.statusText, { color: theme.onSurface }]}>
              {statusCopy(phase, username, slowConnect)}
            </Text>
            <Text
              style={[
                styles.eventCount,
                { color: theme.onSurfaceVariant },
              ]}
            >
              {events.length}
            </Text>
          </View>

          {error ? (
            <View
              style={[
                styles.errorBanner,
                { borderColor: ERROR_RED, backgroundColor: `${ERROR_RED}18` },
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={16}
                color={ERROR_RED}
              />
              <Text style={[styles.errorText, { color: ERROR_RED }]}>
                {error}
              </Text>
            </View>
          ) : null}

          <ScrollView
            ref={scrollRef}
            style={styles.eventsScroll}
            contentContainerStyle={styles.eventsScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {events.length ? (
              events.map(renderEvent)
            ) : (
              <View style={styles.emptyState}>
                {isBusy ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.primary}
                  />
                ) : (
                  <Ionicons
                    name={
                      phase === "live"
                        ? "chatbubbles-outline"
                        : isWaiting
                          ? "logo-tiktok"
                          : "radio-outline"
                    }
                    size={28}
                    color={theme.onSurfaceVariant}
                  />
                )}
                <Text
                  style={[
                    styles.emptyTitle,
                    { color: theme.onSurface },
                  ]}
                >
                  {phase === "live"
                    ? "Waiting for comments…"
                    : isWaiting
                      ? "Waiting for your TikTok live"
                      : isBusy
                        ? "Connecting to your live…"
                        : phase === "error"
                          ? "The session could not start"
                          : "No live session running"}
                </Text>
                <Text
                  style={[
                    styles.emptySubtitle,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  {phase === "live"
                    ? "New comments, gifts, likes, and follows will appear here and play through your speakers."
                    : isWaiting
                      ? "Open TikTok and start your live. EchoStream will connect automatically."
                      : isBusy
                        ? "This can take a few seconds while TikTok connects."
                        : "Go back to the dashboard and tap Start to begin listening."}
                </Text>
                {phase === "connecting" && slowConnect ? (
                  <View style={styles.slowConnectRow}>
                    <Ionicons
                      name="time-outline"
                      size={15}
                      color="#F59E0B"
                    />
                    <Text
                      style={[styles.slowConnectHint, { color: "#F59E0B" }]}
                    >
                      Taking longer than usual. End the session and tap Start
                      again.
                    </Text>
                  </View>
                ) : null}
                {isWaiting ? (
                  <Pressable
                    onPress={() => {
                      void Linking.openURL("https://www.tiktok.com/").catch(
                        () => {},
                      );
                    }}
                    style={[
                      styles.openTikTok,
                      { backgroundColor: theme.surfaceVariant },
                    ]}
                  >
                    <Ionicons
                      name="logo-tiktok"
                      size={16}
                      color={theme.onSurface}
                    />
                    <Text
                      style={[
                        styles.openTikTokText,
                        { color: theme.onSurface },
                      ]}
                    >
                      Open TikTok
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </ScrollView>
        </Animated.View>
      </View>

      <Pressable
        style={[styles.endButton, { backgroundColor: theme.primary }]}
        onPress={() => setConfirmEndOpen(true)}
        accessibilityLabel="End session"
      >
        <Ionicons name="power" size={18} color={theme.buttonText} />
        <Text style={[styles.endButtonText, { color: theme.buttonText }]}>
          End Session
        </Text>
      </Pressable>

      <Modal
        visible={confirmEndOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={handleCancelEnd}
      >
        <View style={styles.dialogRoot}>
          <Pressable style={styles.dialogBackdrop} onPress={handleCancelEnd} />
          <View
            style={[
              styles.dialogCard,
              {
                backgroundColor: theme.surface,
                boxShadow: "0px 0px 18px #0000004d",
              },
            ]}
          >
            <Text style={[styles.dialogTitle, { color: theme.onSurface }]}>
              End Session
            </Text>
            <Text
              style={[styles.dialogMessage, { color: theme.onSurfaceVariant }]}
            >
              Are you sure you want to end session?
            </Text>
            <Pressable style={styles.dialogCancel} onPress={handleCancelEnd}>
              <Text
                style={[
                  styles.dialogCancelText,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Cancel
              </Text>
            </Pressable>
            <Pressable
              style={styles.dialogEndButton}
              onPress={handleEndSession}
            >
              <Ionicons name="power" size={16} color="#FFFFFF" />
              <Text style={styles.dialogEndButtonText}>End Session</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 32 },
  scroll: { flex: 1 },
  card: {
    width: "100%",
    height: 620,
    borderRadius: 28,
    borderWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 18,
    alignItems: "stretch",
    boxShadow: "0px 0px 18px #0000004d",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingBottom: 14,
    marginBottom: 4,
    borderBottomWidth: 1,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { flex: 1, fontSize: 13, fontWeight: "700" },
  eventCount: { fontSize: 12, fontWeight: "600" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
  },
  errorText: { flex: 1, fontSize: 11.5, lineHeight: 16, fontWeight: "600" },
  endCloseButton: {
    position: "absolute",
    top: 28,
    left: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  eventsScroll: { flex: 1 },
  eventsScrollContent: { paddingTop: 14, paddingBottom: 10, flexGrow: 1 },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: "700", textAlign: "center" },
  emptySubtitle: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  slowConnectRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "center",
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 8,
  },
  slowConnectHint: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  openTikTok: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginTop: 8,
  },
  openTikTokText: { fontSize: 13, fontWeight: "700" },
  eventRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  eventTypeBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  eventTypeText: { fontSize: 11, fontWeight: "800" },
  eventText: { flex: 1, fontSize: 13, fontWeight: "600" },
  eventDot: { width: 6, height: 6, borderRadius: 3 },
  endButton: {
    minHeight: 52,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 16,
    marginHorizontal: 20,
  },
  endButtonText: { fontSize: 14, fontWeight: "700" },
  dialogRoot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  dialogBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  dialogCard: {
    width: "100%",
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 18,
    alignItems: "center",
    boxShadow: "0px 0px 18px #0000004d",
  },
  dialogTitle: { fontSize: 18, fontWeight: "800", marginBottom: 8 },
  dialogMessage: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginBottom: 18,
  },
  dialogCancel: {
    width: "100%",
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  dialogCancelText: { fontSize: 13.5, fontWeight: "600" },
  dialogEndButton: {
    width: "100%",
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: "#EF4444",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dialogEndButtonText: { fontSize: 14, fontWeight: "700", color: "#FFFFFF" },
});
