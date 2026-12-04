import GamerTTSMascot from "@/components/common/Mascot";
import { useAppTheme } from "@/hooks/use-theme-color";
import {
  ApiError,
  closeHelpConversation,
  createHelpConversation,
  getHelpConversation,
  sendHelpMessage,
} from "@/lib/api";
import type {
  HelpConversation,
  HelpMessage,
  HelpSource,
} from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { useUserStore } from "@/store/user.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeInDown, FadeInUp, Layout } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

const { width, height } = Dimensions.get("window");

const SUPPORT_EMAIL = "support@echostreams.app";

type UiMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: string;
  pending?: boolean;
  sources?: HelpSource[];
};

function toUiMessage(message: HelpMessage): UiMessage {
  return {
    id: String(message.id),
    role: message.role,
    content: message.content,
    createdAt: message.created_at,
  };
}

function formatMessageTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function minuteKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
}

export default function HelpChatScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const { chatId } = useLocalSearchParams<{ chatId?: string }>();

  const user = useUserStore((state) => state.user);

  const [conversationId, setConversationId] = useState<string | null>(
    chatId ?? null,
  );
  const [conversation, setConversation] = useState<HelpConversation | null>(
    null,
  );
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(chatId));
  const [isSending, setIsSending] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failedText, setFailedText] = useState<string | null>(null);
  const [needsHumanSupport, setNeedsHumanSupport] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const avatarUri = user?.tt_image;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/support");
  };

  useEffect(() => {
    if (!chatId) {
      setConversationId(null);
      setConversation(null);
      setMessages([]);
      setNeedsHumanSupport(false);
      setError(null);
      setFailedText(null);
      setIsLoading(false);
      return;
    }

    let active = true;

    setIsLoading(true);
    setError(null);
    setMessages([]);
    setConversation(null);
    setNeedsHumanSupport(false);

    getHelpConversation(chatId)
      .then((detail) => {
        if (!active) return;
        setConversation(detail);
        setConversationId(detail.id);
        setMessages(detail.messages.map(toUiMessage));

        const lastAssistant = [...detail.messages]
          .reverse()
          .find((message) => message.role === "assistant");
        setNeedsHumanSupport(
          lastAssistant?.provider === "echostream-help" ||
            lastAssistant?.provider === "echostream-help-fallback",
        );
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load this conversation.",
        );
        reportError(err, "Unable to load the support conversation.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [chatId]);

  const send = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || isSending) return;
    if (conversation?.status === "closed") return;

    setInput("");
    setError(null);
    setFailedText(null);
    setIsSending(true);

    const tempId = `local-${Date.now()}`;
    const optimistic: UiMessage = {
      id: tempId,
      role: "user",
      content: text,
      createdAt: new Date().toISOString(),
      pending: true,
    };

    setMessages((current) => [...current, optimistic]);

    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });

    try {
      let id = conversationId;

      if (!id) {
        const created = await createHelpConversation(text.slice(0, 80));
        id = created.id;
        setConversationId(created.id);
        setConversation(created);
      }

      const response = await sendHelpMessage(id, text);

      setMessages((current) => {
        const withoutTemp = current.filter(
          (message) => message.id !== tempId,
        );
        return [
          ...withoutTemp,
          toUiMessage(response.user_message),
          {
            ...toUiMessage(response.assistant_message),
            sources: response.sources,
          },
        ];
      });

      setNeedsHumanSupport(response.needs_human_support);

      setConversation((current) =>
        current
          ? {
              ...current,
              title: current.title ?? text.slice(0, 80),
              last_message_at: response.assistant_message.created_at,
              updated_at: response.assistant_message.created_at,
            }
          : current,
      );
    } catch (err) {
      setMessages((current) =>
        current.filter((message) => message.id !== tempId),
      );
      setFailedText(text);
      setError(
        err instanceof ApiError ? err.detail : "Message could not be sent.",
      );
      reportError(err, "Unable to send your support message.");
    } finally {
      setIsSending(false);
    }
  };

  const retrySend = () => {
    if (!failedText || isSending) return;
    const text = failedText;
    setFailedText(null);
    setError(null);
    void send(text);
  };

  const confirmClose = () => {
    if (!conversationId) return;

    Alert.alert(
      "Close conversation",
      "You can start a new conversation whenever you need us.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Close",
          style: "destructive",
          onPress: async () => {
            try {
              const updated = await closeHelpConversation(conversationId);
              setConversation(updated);
            } catch (err) {
              setError(
                err instanceof ApiError
                  ? err.detail
                  : "Unable to close this conversation.",
              );
              reportError(err, "Unable to close the support conversation.");
            }
          },
        },
      ],
    );
  };

  const messageGroups = useMemo(
    () =>
      messages.map((message, index) => {
        const previous = messages[index - 1];
        const next = messages[index + 1];

        const sameAsPrevious =
          previous?.role === message.role &&
          minuteKey(previous.createdAt) === minuteKey(message.createdAt);
        const sameAsNext =
          next?.role === message.role &&
          minuteKey(next.createdAt) === minuteKey(message.createdAt);

        return {
          message,
          isFirst: !sameAsPrevious,
          isLast: !sameAsNext,
        };
      }),
    [messages],
  );

  const isClosed = conversation?.status === "closed";
  const canCompose =
    !isLoading && !(Boolean(chatId) && !conversation && !error) && !isClosed;
  const showEmptyState =
    !isLoading && messages.length === 0 && !(Boolean(chatId) && error);
  const conversationUnavailable = Boolean(chatId) && !isLoading && !conversation;

  const headerTitle = conversation?.title || "Support";
  const headerSubtitle = isClosed
    ? "Closed"
    : conversation
      ? "Active"
      : chatId
        ? "Loading…"
        : "New conversation";

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* Background */}
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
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

      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        {/* Header */}
        <Animated.View
          entering={FadeInDown.duration(400)}
          style={[styles.header, { borderBottomColor: theme.outline }]}
        >
          <Pressable
            onPress={goBack}
            hitSlop={10}
            style={({ pressed }) => [
              styles.backButton,
              { opacity: pressed ? 0.55 : 1 },
            ]}
          >
            <Ionicons name="chevron-back" size={21} color={theme.onSurface} />
          </Pressable>

          <View style={styles.headerText}>
            <Text
              numberOfLines={1}
              style={[styles.headerTitle, { color: theme.onSurface }]}
            >
              {headerTitle}
            </Text>
            <View style={styles.headerStatusRow}>
              <View
                style={[
                  styles.headerStatusDot,
                  {
                    backgroundColor: isClosed
                      ? "#8B8B96"
                      : conversation
                        ? "#22C55E"
                        : theme.primary,
                  },
                ]}
              />
              <Text
                style={[
                  styles.headerSubtitle,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                {headerSubtitle}
              </Text>
            </View>
          </View>

          {conversation && !isClosed ? (
            <Pressable
              onPress={confirmClose}
              hitSlop={10}
              accessibilityLabel="Close conversation"
              style={({ pressed }) => [
                styles.headerAction,
                { opacity: pressed ? 0.55 : 1 },
              ]}
            >
              <Ionicons
                name="checkmark-done-outline"
                size={20}
                color={theme.onSurfaceVariant}
              />
            </Pressable>
          ) : (
            <View style={styles.headerActionSpacer} />
          )}
        </Animated.View>

        {/* Conversation */}
        <ScrollView
          ref={scrollRef}
          style={styles.messagesScroll}
          contentContainerStyle={styles.messagesContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => {
            requestAnimationFrame(() => {
              scrollRef.current?.scrollToEnd({ animated: false });
            });
          }}
        >
          {isLoading ? (
            <View style={styles.loadingState}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text
                style={[styles.loadingText, { color: theme.onSurfaceVariant }]}
              >
                Loading conversation…
              </Text>
            </View>
          ) : null}

          {conversationUnavailable ? (
            <View style={styles.unavailableState}>
              <View
                style={[
                  styles.unavailableIcon,
                  { backgroundColor: "#EF444418" },
                ]}
              >
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={30}
                  color="#EF4444"
                />
              </View>
              <Text
                style={[styles.unavailableTitle, { color: theme.onSurface }]}
              >
                Conversation unavailable
              </Text>
              <Text
                style={[
                  styles.unavailableText,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                {error ?? "This conversation could not be loaded."}
              </Text>
              <Pressable
                onPress={() => router.replace("/livechat")}
                style={({ pressed }) => [
                  styles.unavailableButton,
                  { borderColor: theme.primary, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Ionicons name="add" size={17} color={theme.primary} />
                <Text
                  style={[
                    styles.unavailableButtonText,
                    { color: theme.primary },
                  ]}
                >
                  Start a new conversation
                </Text>
              </Pressable>
            </View>
          ) : null}

          {showEmptyState ? (
            <View style={styles.emptyState}>
              <GamerTTSMascot width={88} height={88} />
              <Text style={[styles.emptyTitle, { color: theme.onSurface }]}>
                Talk to our team
              </Text>
              <Text
                style={[styles.emptyText, { color: theme.onSurfaceVariant }]}
              >
                Ask about billing, voices, live streaming, or anything else.
                Our assistant replies instantly and escalates when it can&apos;t
                help.
              </Text>
            </View>
          ) : null}

          {messageGroups.map(({ message, isFirst, isLast }, index) => {
            const isUser = message.role === "user";

            if (message.role === "system") {
              return (
                <Text
                  key={message.id}
                  style={[
                    styles.systemMessage,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  {message.content}
                </Text>
              );
            }

            return (
              <Animated.View
                key={message.id}
                entering={FadeInUp.duration(350).delay(
                  Math.min(index * 25, 200),
                )}
                layout={Layout.springify()}
                style={[
                  styles.messageRow,
                  isUser ? styles.userMessageRow : styles.supportMessageRow,
                  { marginTop: isFirst ? 14 : 3 },
                ]}
              >
                {!isUser && isFirst ? (
                  <GamerTTSMascot height={34} width={34} />
                ) : !isUser ? (
                  <View style={styles.avatarSpacer} />
                ) : null}

                <View
                  style={[
                    styles.messageColumn,
                    isUser && styles.userMessageColumn,
                  ]}
                >
                  <View
                    style={[
                      styles.messageBubble,
                      isUser ? styles.userBubble : styles.supportBubble,
                      {
                        backgroundColor: isUser
                          ? theme.primary
                          : theme.surfaceVariant,
                        opacity: message.pending ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.messageText,
                        {
                          color: isUser
                            ? theme.buttonText
                            : theme.onSurface,
                        },
                      ]}
                    >
                      {message.content}
                    </Text>
                  </View>

                  {message.sources && message.sources.length > 0 ? (
                    <View style={styles.sources}>
                      <Text
                        style={[
                          styles.sourcesLabel,
                          { color: theme.onSurfaceVariant },
                        ]}
                      >
                        Related articles
                      </Text>
                      {message.sources.slice(0, 3).map((source) => (
                        <Pressable
                          key={source.slug}
                          onPress={() =>
                            router.push(
                              `/article?slug=${encodeURIComponent(source.slug)}`,
                            )
                          }
                          style={({ pressed }) => [
                            styles.sourceChip,
                            {
                              borderColor: theme.outline,
                              backgroundColor: theme.surface,
                              opacity: pressed ? 0.7 : 1,
                            },
                          ]}
                        >
                          <Ionicons
                            name="document-text-outline"
                            size={12}
                            color={theme.primary}
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.sourceText,
                              { color: theme.onSurfaceVariant },
                            ]}
                          >
                            {source.title}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}

                  {isLast ? (
                    <Text
                      style={[
                        styles.timestamp,
                        isUser ? styles.userTimestamp : styles.supportTimestamp,
                        { color: theme.onSurfaceVariant },
                      ]}
                    >
                      {message.pending
                        ? "Sending…"
                        : formatMessageTime(message.createdAt)}
                    </Text>
                  ) : null}
                </View>

                {isUser && isFirst ? (
                  <View
                    style={[
                      styles.userAvatar,
                      { backgroundColor: theme.surfaceVariant },
                    ]}
                  >
                    {avatarUri ? (
                      <Image
                        source={{ uri: avatarUri }}
                        style={styles.userAvatarImage}
                      />
                    ) : (
                      <Ionicons
                        name="person"
                        size={18}
                        color={theme.onSurfaceVariant}
                      />
                    )}
                  </View>
                ) : isUser ? (
                  <View style={styles.avatarSpacer} />
                ) : null}
              </Animated.View>
            );
          })}

          {isSending ? (
            <Animated.View
              entering={FadeInUp.duration(300)}
              style={[styles.messageRow, styles.supportMessageRow]}
            >
              <GamerTTSMascot height={34} width={34} />
              <View
                style={[
                  styles.typingBubble,
                  { backgroundColor: theme.surfaceVariant },
                ]}
              >
                <ActivityIndicator size="small" color={theme.primary} />
                <Text
                  style={[
                    styles.typingText,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  EchoStream is typing…
                </Text>
              </View>
            </Animated.View>
          ) : null}

          {needsHumanSupport && !isSending ? (
            <Animated.View
              entering={FadeInDown.duration(300)}
              style={[
                styles.humanSupportBanner,
                {
                  backgroundColor: `${theme.primary}12`,
                  borderColor: `${theme.primary}40`,
                },
              ]}
            >
              <Ionicons
                name="headset-outline"
                size={19}
                color={theme.primary}
              />
              <View style={styles.humanSupportContent}>
                <Text
                  style={[
                    styles.humanSupportTitle,
                    { color: theme.onSurface },
                  ]}
                >
                  Want a human?
                </Text>
                <Text
                  style={[
                    styles.humanSupportText,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  I couldn&apos;t fully answer that one. Email our team and
                  we&apos;ll take it from here.
                </Text>
                <Pressable
                  onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
                  style={({ pressed }) => [
                    styles.humanSupportLink,
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.humanSupportLinkText,
                      { color: theme.primary },
                    ]}
                  >
                    {SUPPORT_EMAIL}
                  </Text>
                  <Ionicons
                    name="open-outline"
                    size={13}
                    color={theme.primary}
                  />
                </Pressable>
              </View>
            </Animated.View>
          ) : null}

          {error && !conversationUnavailable ? (
            <Animated.View
              entering={FadeInDown.duration(300)}
              style={[
                styles.errorContainer,
                { backgroundColor: "#EF444412", borderColor: "#EF444430" },
              ]}
            >
              <View
                style={[styles.errorIcon, { backgroundColor: "#EF444420" }]}
              >
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color="#EF4444"
                />
              </View>
              <View style={styles.errorContent}>
                <Text
                  style={[styles.errorTitle, { color: theme.onSurface }]}
                >
                  Message not sent
                </Text>
                <Text
                  style={[styles.errorText, { color: theme.onSurfaceVariant }]}
                >
                  {error}
                </Text>
              </View>
              {failedText ? (
                <Pressable onPress={retrySend} hitSlop={8}>
                  <Text style={[styles.retryText, { color: theme.primary }]}>
                    Retry
                  </Text>
                </Pressable>
              ) : (
                <Pressable onPress={() => setError(null)} hitSlop={8}>
                  <Ionicons
                    name="close"
                    size={18}
                    color={theme.onSurfaceVariant}
                  />
                </Pressable>
              )}
            </Animated.View>
          ) : null}

          <View style={styles.bottomSpace} />
        </ScrollView>

        {/* Composer / closed state */}
        {isClosed ? (
          <View
            style={[styles.closedBanner, { borderTopColor: theme.outline }]}
          >
            <Text
              style={[styles.closedText, { color: theme.onSurfaceVariant }]}
            >
              This conversation is closed.
            </Text>
            <Pressable
              onPress={() => router.replace("/livechat")}
              style={({ pressed }) => [
                styles.closedButton,
                { borderColor: theme.primary, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Ionicons name="add" size={16} color={theme.primary} />
              <Text
                style={[styles.closedButtonText, { color: theme.primary }]}
              >
                New conversation
              </Text>
            </Pressable>
          </View>
        ) : conversationUnavailable ? null : (
          <View style={styles.composerArea}>
            <View
              style={[styles.composer, { backgroundColor: theme.surfaceVariant }]}
            >
              <TextInput
                value={input}
                onChangeText={(value) => {
                  setInput(value);
                  if (error && !failedText) setError(null);
                }}
                placeholder="Type your message..."
                placeholderTextColor={theme.onSurfaceVariant}
                multiline
                maxLength={4000}
                editable={canCompose && !isSending}
                style={[styles.input, { color: theme.onSurface }]}
                textAlignVertical="center"
                returnKeyType="send"
                blurOnSubmit={false}
                onSubmitEditing={() => void send()}
              />

              <Pressable
                onPress={() => void send()}
                disabled={!canCompose || isSending || !input.trim()}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.sendButton,
                  {
                    backgroundColor:
                      canCompose && input.trim() && !isSending
                        ? theme.primary
                        : `${theme.primary}35`,
                    transform: [
                      {
                        scale:
                          pressed && canCompose && input.trim() ? 0.9 : 1,
                      },
                    ],
                  },
                ]}
              >
                {isSending ? (
                  <ActivityIndicator size="small" color={theme.buttonText} />
                ) : (
                  <Ionicons
                    name="send"
                    size={17}
                    color={
                      canCompose && input.trim()
                        ? theme.buttonText
                        : theme.onSurfaceVariant
                    }
                  />
                )}
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboardContainer: {
    flex: 1,
  },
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
  header: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: {
    flex: 1,
    marginHorizontal: 4,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  headerStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 2,
  },
  headerStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: "500",
  },
  headerAction: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  headerActionSpacer: {
    width: 42,
  },
  messagesScroll: {
    flex: 1,
  },
  messagesContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 20,
  },
  loadingState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    gap: 10,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: "500",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 54,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    marginTop: 14,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
    maxWidth: 320,
  },
  unavailableState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 48,
  },
  unavailableIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  unavailableTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  unavailableText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 7,
    maxWidth: 320,
  },
  unavailableButton: {
    marginTop: 18,
    minHeight: 42,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  unavailableButtonText: {
    fontSize: 13,
    fontWeight: "700",
  },
  messageRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
  },
  userMessageRow: {
    justifyContent: "flex-end",
  },
  supportMessageRow: {
    justifyContent: "flex-start",
  },
  messageColumn: {
    maxWidth: "78%",
  },
  userMessageColumn: {
    alignItems: "flex-end",
  },
  messageBubble: {
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 20,
    minHeight: 42,
  },
  userBubble: {
    borderBottomRightRadius: 6,
  },
  supportBubble: {
    borderBottomLeftRadius: 6,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "400",
  },
  systemMessage: {
    fontSize: 11,
    textAlign: "center",
    marginVertical: 10,
    opacity: 0.8,
  },
  timestamp: {
    fontSize: 10,
    lineHeight: 14,
    marginTop: 5,
  },
  userTimestamp: {
    textAlign: "right",
    marginRight: 3,
  },
  supportTimestamp: {
    marginLeft: 3,
  },
  userAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  userAvatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarSpacer: {
    width: 42,
  },
  sources: {
    marginTop: 8,
    gap: 6,
    alignItems: "flex-start",
  },
  sourcesLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginLeft: 3,
  },
  sourceChip: {
    maxWidth: "100%",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  sourceText: {
    fontSize: 11.5,
    fontWeight: "600",
    flexShrink: 1,
  },
  typingBubble: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 20,
    borderBottomLeftRadius: 6,
    marginLeft: 0,
  },
  typingText: {
    fontSize: 12.5,
    fontWeight: "500",
  },
  humanSupportBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 18,
    marginHorizontal: 2,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
  },
  humanSupportContent: {
    flex: 1,
  },
  humanSupportTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  humanSupportText: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 2,
  },
  humanSupportLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 7,
  },
  humanSupportLinkText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  errorContainer: {
    marginTop: 18,
    marginHorizontal: 2,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  errorIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  errorContent: {
    flex: 1,
    marginRight: 8,
  },
  errorTitle: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 2,
  },
  errorText: {
    fontSize: 11,
    lineHeight: 16,
  },
  retryText: {
    fontSize: 12,
    fontWeight: "700",
  },
  bottomSpace: {
    height: 10,
  },
  composerArea: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: Platform.OS === "ios" ? 8 : 10,
  },
  composer: {
    minHeight: 54,
    maxHeight: 130,
    borderRadius: 28,
    paddingLeft: 17,
    paddingRight: 7,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "flex-end",
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    maxHeight: 112,
    paddingTop: 8,
    paddingBottom: 8,
    paddingRight: 8,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 0,
  },
  closedBanner: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 14 : 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    gap: 8,
  },
  closedText: {
    fontSize: 12,
    fontWeight: "500",
  },
  closedButton: {
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  closedButtonText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
});
