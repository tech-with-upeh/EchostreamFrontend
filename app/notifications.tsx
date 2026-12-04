import { useAppTheme } from "@/hooks/use-theme-color";
import {
  ApiError,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/api";
import type { AppNotification } from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

function timeAgo(value: string) {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function iconFor(type: string): keyof typeof Ionicons.glyphMap {
  if (type === "payment_succeeded") return "checkmark-circle-outline";
  if (type === "payment_failed") return "alert-circle-outline";
  if (type === "payment_refunded") return "return-down-back-outline";
  if (type === "subscription_expired") return "time-outline";
  if (type.startsWith("subscription_")) return "close-circle-outline";
  return "notifications-outline";
}

function targetFor(notification: AppNotification): string | null {
  if (notification.type === "payment_failed") return "/payment-method";
  if (
    notification.type === "subscription_expired" ||
    notification.type === "subscription_canceled_now"
  ) {
    return "/pricing";
  }
  if (notification.type.startsWith("subscription_")) return "/payment-method";
  if (notification.type.startsWith("payment_")) return "/billing-history";
  return null;
}

export default function NotificationsScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const data = await getNotifications(1, 40);
      setItems(data.items);
      setUnread(data.unread);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : "Unable to load notifications.";
      setError(message);
      reportError(err, "Could not load notifications", "notifications");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Reload whenever the screen gains focus, so a notification created while
  // the app was in another screen shows up without a manual refresh.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const openNotification = useCallback(
    async (notification: AppNotification) => {
      if (!notification.read_at) {
        setItems((current) =>
          current.map((item) =>
            item.id === notification.id
              ? { ...item, read_at: new Date().toISOString() }
              : item,
          ),
        );
        setUnread((count) => Math.max(0, count - 1));
        markNotificationRead(notification.id).catch(() => undefined);
      }
      const target = targetFor(notification);
      if (target) router.push(target as never);
    },
    [router],
  );

  const markAll = useCallback(async () => {
    const now = new Date().toISOString();
    setItems((current) =>
      current.map((item) => (item.read_at ? item : { ...item, read_at: now })),
    );
    setUnread(0);
    try {
      await markAllNotificationsRead();
    } catch (err) {
      reportError(err, "Could not mark notifications read", "notifications");
      void load();
    }
  }, [load]);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        <LinearGradient
          colors={theme.bgGradient}
          style={StyleSheet.absoluteFillObject}
        />
        <LinearGradient
          colors={[theme.topGlow, "transparent"]}
          style={styles.topGlow}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
        />
      </View>

      <View style={[styles.header, { borderBottomColor: theme.outline }]}>
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/")
          }
          style={styles.backButton}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={22} color={theme.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
          Notifications
        </Text>
        <Pressable
          onPress={() => void markAll()}
          disabled={unread === 0}
          hitSlop={8}
          style={styles.markAll}
        >
          <Text
            style={[
              styles.markAllText,
              { color: unread === 0 ? theme.onSurfaceVariant : theme.primary },
            ]}
          >
            Mark all
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void load(true)}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
        renderItem={({ item }) => {
          const unreadItem = !item.read_at;
          return (
            <Pressable
              onPress={() => void openNotification(item)}
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: theme.surface,
                  opacity: pressed ? 0.9 : 1,
                },
              ]}
            >
              <View style={styles.iconWrap}>
                <Ionicons
                  name={iconFor(item.type)}
                  size={17}
                  color={theme.primary}
                />
              </View>
              <View style={styles.cardBody}>
                <Text
                  style={[styles.cardTitle, { color: theme.onSurface }]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text
                  style={[styles.cardText, { color: theme.onSurfaceVariant }]}
                  numberOfLines={2}
                >
                  {item.body}
                </Text>
                <Text style={[styles.cardTime, { color: theme.onSurfaceVariant }]}>
                  {timeAgo(item.created_at)}
                </Text>
              </View>
              {unreadItem && (
                <View
                  style={[
                    styles.unreadDot,
                    { backgroundColor: theme.primary },
                  ]}
                />
              )}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text
                style={[styles.centerTitle, { color: theme.onSurfaceVariant }]}
              >
                Loading notifications…
              </Text>
            </View>
          ) : error ? (
            <View style={styles.centerState}>
              <Ionicons
                name="alert-circle-outline"
                size={40}
                color={theme.onSurfaceVariant}
              />
              <Text style={[styles.centerTitle, { color: theme.onSurface }]}>
                Couldn&apos;t load notifications
              </Text>
              <Text
                style={[styles.centerText, { color: theme.onSurfaceVariant }]}
              >
                {error}
              </Text>
              <Pressable
                onPress={() => void load()}
                style={({ pressed }) => [
                  styles.stateButton,
                  { borderColor: theme.primary, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Ionicons name="refresh" size={16} color={theme.primary} />
                <Text style={[styles.stateButtonText, { color: theme.primary }]}>
                  Retry
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.centerState}>
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: `${theme.primary}14` },
                ]}
              >
                <Ionicons
                  name="notifications-off-outline"
                  size={32}
                  color={theme.primary}
                />
              </View>
              <Text style={[styles.centerTitle, { color: theme.onSurface }]}>
                You&apos;re all caught up
              </Text>
              <Text
                style={[styles.centerText, { color: theme.onSurfaceVariant }]}
              >
                Payment receipts, renewals and account updates will appear here.
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topGlow: {
    position: "absolute",
    top: -80,
    alignSelf: "center",
    width: "130%",
    height: 380,
  },
  header: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  markAll: { width: 62, alignItems: "flex-end" },
  markAllText: { fontSize: 13, fontWeight: "600" },
  listContent: { padding: 18, paddingBottom: 40, flexGrow: 1 },
  card: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 0,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 5,
  },
  iconWrap: {
    width: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  cardBody: { flex: 1 },
  cardTitle: { fontSize: 13, fontWeight: "700" },
  unreadDot: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  cardText: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  cardTime: { fontSize: 10, marginTop: 4, opacity: 0.8 },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 10,
    paddingVertical: 60,
  },
  centerTitle: { fontSize: 16, fontWeight: "700", marginTop: 6 },
  centerText: { fontSize: 13, lineHeight: 20, textAlign: "center" },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  stateButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 8,
  },
  stateButtonText: { fontSize: 13, fontWeight: "700" },
});
