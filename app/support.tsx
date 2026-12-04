import GamerTTSMascot from "@/components/common/Mascot";
import { useAppTheme } from "@/hooks/use-theme-color";
import { ApiError, getHelpConversations } from "@/lib/api";
import type { HelpConversation } from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

const { width, height } = Dimensions.get("window");

function getStatusConfig(status: HelpConversation["status"]) {
  if (status === "active") {
    return { label: "Active", color: "#22C55E" };
  }
  return { label: "Closed", color: "#8B8B96" };
}

function formatChatDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  }
  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function SupportChatsScreen() {
  const router = useRouter();
  const { theme, isDark } = useAppTheme();

  const [chats, setChats] = useState<HelpConversation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasLoaded = useRef(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" | "silent" = "initial") => {
      if (mode === "initial") setIsLoading(true);
      if (mode === "refresh") setIsRefreshing(true);

      try {
        const data = await getHelpConversations();
        setChats(data);
        setError(null);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load your conversations.",
        );
        reportError(err, "Unable to load support conversations.");
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      void load(hasLoaded.current ? "silent" : "initial");
      hasLoaded.current = true;
    }, [load]),
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/settings");
  };

  const openNewChat = () => {
    router.push("/livechat");
  };

  const openChat = (chat: HelpConversation) => {
    router.push({
      pathname: "/livechat",
      params: { chatId: chat.id },
    });
  };

  const hasChats = chats.length > 0;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
      edges={["top", "bottom"]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* Ambient background */}
      <LinearGradient
        pointerEvents="none"
        colors={[`${theme.primary}10`, "transparent", "transparent"]}
        style={styles.topAmbientGlow}
      />
      <LinearGradient
        pointerEvents="none"
        colors={["transparent", `${theme.primary}08`]}
        style={styles.bottomAmbientGlow}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void load("refresh")}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        {/* Back button */}
        <Animated.View entering={FadeInUp.duration(450)}>
          <View style={styles.backButtonContainer}>
            <Pressable
              onPress={goBack}
              hitSlop={10}
              style={({ pressed }) => [
                styles.backButton,
                { opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Ionicons name="chevron-back" size={21} color={theme.onSurface} />
            </Pressable>
          </View>
        </Animated.View>

        {/* Header */}
        <Animated.View entering={FadeInDown.duration(500).delay(100)}>
          <View style={styles.heroHeader}>
            <View style={styles.heroText}>
              <Text style={[styles.heroTitle, { color: theme.onSurface }]}>
                Hi there,
              </Text>
              <Text
                style={[styles.heroSubtitle, { color: theme.onSurfaceVariant }]}
              >
                How can we help?
              </Text>
            </View>

            <View style={styles.mascotContainer}>
              <GamerTTSMascot width={78} height={78} />
            </View>
          </View>
        </Animated.View>

        {/* New message CTA */}
        <Animated.View entering={FadeInUp.duration(500).delay(180)}>
          <Pressable
            onPress={openNewChat}
            style={({ pressed }) => [
              styles.newMessageButton,
              {
                backgroundColor: theme.primary,
                shadowColor: theme.primary,
                transform: [{ scale: pressed ? 0.985 : 1 }],
              },
            ]}
          >
            <View style={styles.newMessageIcon}>
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={21}
                color={theme.surface}
              />
            </View>

            <View style={styles.newMessageContent}>
              <Text
                style={[styles.newMessageTitle, { color: theme.buttonText }]}
              >
                Send a new message
              </Text>
              <Text
                style={[
                  styles.newMessageSubtitle,
                  { color: `${theme.buttonText}B8` },
                ]}
              >
                Start a conversation with support
              </Text>
            </View>

            <Ionicons
              name="arrow-forward"
              size={21}
              color={theme.buttonText}
            />
          </Pressable>
        </Animated.View>

        {/* Error */}
        {error ? (
          <Animated.View entering={FadeInDown.duration(300)}>
            <View
              style={[
                styles.errorBanner,
                { backgroundColor: "#EF444412", borderColor: "#EF444430" },
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={19}
                color="#EF4444"
              />
              <Text style={[styles.errorText, { color: theme.onSurface }]}>
                {error}
              </Text>
              <Pressable onPress={() => void load("initial")} hitSlop={8}>
                <Text style={[styles.errorAction, { color: theme.primary }]}>
                  Retry
                </Text>
              </Pressable>
            </View>
          </Animated.View>
        ) : null}

        {/* Chats */}
        <Animated.View entering={FadeInUp.duration(500).delay(260)}>
          <View style={styles.chatsSection}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: theme.onSurface }]}>
                Chats
              </Text>
              {hasChats ? (
                <Text
                  style={[
                    styles.chatCount,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  {chats.length}
                </Text>
              ) : null}
            </View>

            {isLoading ? (
              <View
                style={[
                  styles.loadingState,
                  { backgroundColor: theme.surfaceVariant },
                ]}
              >
                <ActivityIndicator color={theme.primary} />
                <Text
                  style={[
                    styles.loadingText,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  Loading conversations…
                </Text>
              </View>
            ) : hasChats ? (
              <View style={styles.chatList}>
                {chats.map((chat, index) => {
                  const status = getStatusConfig(chat.status);
                  const date = formatChatDate(
                    chat.last_message_at ?? chat.updated_at ?? chat.created_at,
                  );

                  return (
                    <Animated.View
                      key={chat.id}
                      entering={FadeInUp.duration(400).delay(
                        320 + index * 70,
                      )}
                    >
                      <Pressable
                        onPress={() => openChat(chat)}
                        style={({ pressed }) => [
                          styles.chatCard,
                          {
                            backgroundColor: theme.surfaceVariant,
                            borderColor: `${theme.onSurface}08`,
                            opacity: pressed ? 0.75 : 1,
                          },
                        ]}
                      >
                        <View style={styles.chatCardContent}>
                          <View style={styles.chatTopRow}>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.chatTitle,
                                { color: theme.onSurface },
                              ]}
                            >
                              {chat.title || "New conversation"}
                            </Text>

                            <View
                              style={[
                                styles.statusPill,
                                { backgroundColor: `${status.color}14` },
                              ]}
                            >
                              <View
                                style={[
                                  styles.statusDot,
                                  { backgroundColor: status.color },
                                ]}
                              />
                              <Text
                                style={[
                                  styles.statusText,
                                  { color: status.color },
                                ]}
                              >
                                {status.label}
                              </Text>
                            </View>
                          </View>

                          <Text
                            style={[
                              styles.chatDate,
                              { color: theme.onSurfaceVariant },
                            ]}
                          >
                            {date}
                          </Text>
                        </View>

                        <View style={styles.chatChevron}>
                          <Ionicons
                            name="chevron-forward"
                            size={19}
                            color={theme.onSurfaceVariant}
                          />
                        </View>
                      </Pressable>
                    </Animated.View>
                  );
                })}
              </View>
            ) : (
              <Animated.View entering={FadeInUp.duration(500).delay(320)}>
                <View
                  style={[
                    styles.emptyState,
                    {
                      backgroundColor: theme.surfaceVariant,
                      borderColor: `${theme.onSurface}08`,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.emptyIconContainer,
                      { backgroundColor: `${theme.primary}12` },
                    ]}
                  >
                    <Ionicons
                      name="chatbubbles-outline"
                      size={31}
                      color={theme.primary}
                    />
                  </View>

                  <Text
                    style={[styles.emptyTitle, { color: theme.onSurface }]}
                  >
                    No conversations yet
                  </Text>

                  <Text
                    style={[
                      styles.emptyDescription,
                      { color: theme.onSurfaceVariant },
                    ]}
                  >
                    When you contact EchoStream support, your conversations will
                    appear here.
                  </Text>

                  <Pressable
                    onPress={openNewChat}
                    style={({ pressed }) => [
                      styles.emptyAction,
                      {
                        borderColor: theme.primary,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="add" size={18} color={theme.primary} />
                    <Text
                      style={[
                        styles.emptyActionText,
                        { color: theme.primary },
                      ]}
                    >
                      Start a conversation
                    </Text>
                  </Pressable>
                </View>
              </Animated.View>
            )}
          </View>
        </Animated.View>

        <View style={styles.bottomSpace} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topAmbientGlow: {
    position: "absolute",
    top: -70,
    alignSelf: "center",
    width: width * 1.2,
    height: height * 0.42,
    borderRadius: width,
  },
  bottomAmbientGlow: {
    position: "absolute",
    bottom: -80,
    alignSelf: "center",
    width: width * 1.2,
    height: height * 0.35,
    borderRadius: width,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 40,
  },
  backButtonContainer: {
    marginBottom: 26,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  heroHeader: {
    minHeight: 94,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  heroText: {
    flex: 1,
    paddingRight: 12,
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.7,
    lineHeight: 34,
  },
  heroSubtitle: {
    fontSize: 22,
    fontWeight: "600",
    letterSpacing: -0.4,
    marginTop: 2,
  },
  mascotContainer: {
    width: 84,
    height: 84,
    alignItems: "center",
    justifyContent: "center",
  },
  newMessageButton: {
    minHeight: 76,
    borderRadius: 22,
    paddingHorizontal: 15,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 5,
  },
  newMessageIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  newMessageContent: {
    flex: 1,
  },
  newMessageTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  newMessageSubtitle: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 3,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 16,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  errorAction: {
    fontSize: 12,
    fontWeight: "700",
  },
  chatsSection: {
    marginTop: 32,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 13,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  chatCount: {
    fontSize: 12,
    fontWeight: "700",
    marginLeft: 8,
    opacity: 0.75,
  },
  loadingState: {
    minHeight: 150,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: "500",
  },
  chatList: {
    gap: 10,
  },
  chatCard: {
    minHeight: 82,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
  },
  chatCardContent: {
    flex: 1,
    minWidth: 0,
  },
  chatTopRow: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
    marginBottom: 8,
  },
  chatTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    marginRight: 10,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  statusText: {
    fontSize: 10,
    fontWeight: "700",
  },
  chatDate: {
    fontSize: 12,
    fontWeight: "500",
  },
  chatChevron: {
    width: 28,
    alignItems: "flex-end",
    justifyContent: "center",
    marginLeft: 8,
  },
  emptyState: {
    borderRadius: 24,
    borderWidth: 1,
    minHeight: 270,
    paddingHorizontal: 24,
    paddingVertical: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyIconContainer: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  emptyDescription: {
    maxWidth: 300,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "500",
    textAlign: "center",
    marginTop: 8,
  },
  emptyAction: {
    marginTop: 20,
    minHeight: 42,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyActionText: {
    fontSize: 13,
    fontWeight: "700",
    marginLeft: 6,
  },
  bottomSpace: {
    height: 30,
  },
});
