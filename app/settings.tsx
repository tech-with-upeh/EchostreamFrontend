import { Skeleton } from "@/components/common/Skeleton";
import ReleaseNotesModal from "@/components/common/ReleaseNotesModal";
import ToggleRow from "@/components/common/ToggleRow";
import LegalMarkdown from "@/components/legal/LegalMarkdown";
import SettingsRow from "@/components/settings/Settingsrow";
import {
  currentLanguage,
  setLanguage,
  SUPPORTED_LANGUAGES,
} from "@/lib/i18n";
import UpgradeToProCard from "@/components/Upgradetoprocard";
import { TikTokConfirmContent } from "@/components/dashboard/ttconfirm";
import { useAppTheme } from "@/hooks/use-theme-color";
import {
  ApiError,
  getNotifPrefrence,
  getPrivacyPolicy,
  getTermsOfService,
  putNotifPreference,
} from "@/lib/api";
import { NotificationPreferenceResponse } from "@/lib/schema";
import { registerForPushNotificationsAsync } from "@/lib/usePushNotifications";
import { useTranslation } from "react-i18next";
import { clearVoicePreviewCache } from "@/lib/voice";
import {
  connectTikTokProfile,
  lookupTikTokProfile,
  type TikTokLookupResult,
} from "@/lib/tiktok";

import { useAuthStore } from "@/store/auth.store";
import { useBiometricStore } from "@/store/biometric.store";
import { reportError } from "@/store/error.store";
import { usePreferencesStore } from "@/store/preference.store";
import { useUserStore } from "@/store/user.store";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { Link, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  FadeInDown,
  FadeInUp,
  SlideInDown,
  SlideOutDown,
} from "react-native-reanimated";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

const { width, height } = Dimensions.get("window");
const DESTRUCTIVE = "#FF5C5C";

function formatBillingDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
const MENU_ITEMS: {
  icon: keyof typeof Ionicons.glyphMap;
  /** Stable id: also the ``activeSheet`` value. Not shown to the user. */
  label: string;
  /** Translation key; falls back to the English source when missing. */
  labelKey?: string;
}[] = [
  { icon: "logo-tiktok", label: "Connect TikTok", labelKey: "settings.connectTiktok" },
  { icon: "notifications-outline", label: "Notifications", labelKey: "settings.notifications" },
  { icon: "shield-checkmark-outline", label: "Account & Security", labelKey: "settings.accountSecurity" },
  { icon: "star-outline", label: "Billing & Subscriptions", labelKey: "settings.billing" },
  { icon: "headset-outline", label: "Support", labelKey: "settings.support" },
  { icon: "sparkles-outline", label: "What's New", labelKey: "settings.whatsNew" },
  { icon: "lock-closed-outline", label: "Privacy Policy", labelKey: "settings.privacy" },
  { icon: "document-text-outline", label: "Terms of Service", labelKey: "settings.terms" },
  { icon: "globe-outline", label: "Language" },
];
const LANGUAGE_KEY_NAMES = {
  en: "english",
  fr: "french",
  es: "spanish",
  de: "german",
} as const;
const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";
type SheetType =
  | "Connect TikTok"
  | "Notifications"
  | "Account & Security"
  | "Billing & Subscriptions"
  | "Support"
  | "What's New"
  | "Privacy Policy"
  | "Terms of Service"
  | "Language"
  | null;

/* --------------------------------------------------------------------------
 * Generic serialized save queue.
 *
 * Mirrors the pattern used on MicScreen: every write for a given domain
 * (notifications, account/security, tiktok connect, ...) is funneled through
 * ONE promise chain so a debounced PATCH+GET pair can never race another one
 * for the SAME endpoint and silently clobber a change.
 *
 * Each settings domain gets its OWN useSaveQueue instance -> its own chain,
 * its own pending patch, and its own save function/endpoint. That's the
 * "room for later" bit: Account & Security and Connect TikTok each get their
 * own `useSaveQueue(...)` call (with their own save fn) when we build them,
 * completely independent of the notifications queue below.
 * ------------------------------------------------------------------------ */
function useSaveQueue<T extends object>(
  saveFn: (patch: Partial<T>) => Promise<unknown>,
) {
  const chain = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef<Partial<T>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enqueue = useCallback((task: () => Promise<void>) => {
    chain.current = chain.current.then(task).catch(() => {});
    return chain.current;
  }, []);

  const flush = useCallback(() => {
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length === 0) return Promise.resolve();
    return enqueue(async () => {
      try {
        await saveFn(patch);
      } catch (e) {
        reportError("Failed to save preference: " + e);
      }
    });
  }, [enqueue, saveFn]);

  const queueSave = useCallback(
    (patch: Partial<T>, delay = 300) => {
      pending.current = { ...pending.current, ...patch };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [flush],
  );

  // Flush anything still pending when the owning component unmounts.
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      flush();
    };
  }, [flush]);

  return { queueSave, flush, enqueue };
}

type ActionRowProps = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  onPress: () => void;
  danger?: boolean;
};
function ActionRow({
  icon,
  title,
  description,
  onPress,
  danger = false,
}: ActionRowProps) {
  const { theme } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        { borderBottomColor: theme.outline, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={styles.actionLeft}>
        <View style={[styles.controlIcon, { backgroundColor: theme.surface }]}>
          <Ionicons
            name={icon}
            size={18}
            color={danger ? DESTRUCTIVE : theme.onSurfaceVariant}
          />
        </View>
        <View style={styles.controlText}>
          <Text
            style={[
              styles.controlTitle,
              { color: danger ? DESTRUCTIVE : theme.onSurface },
            ]}
          >
            {title}
          </Text>
          {description ? (
            <Text
              style={[
                styles.controlDescription,
                { color: theme.onSurfaceVariant },
              ]}
            >
              {description}
            </Text>
          ) : null}
        </View>
      </View>
      <Ionicons
        name="chevron-forward"
        size={18}
        color={theme.onSurfaceVariant}
      />
    </Pressable>
  );
}
type SheetOptionProps = {
  /** Ignored when ``leading`` is set. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Custom left-hand element, e.g. a country flag. */
  leading?: React.ReactNode;
  title: string;
  description?: string;
  selected?: boolean;
  onPress: () => void;
};
function SheetOption({
  icon,
  leading,
  title,
  description,
  selected = false,
  onPress,
}: SheetOptionProps) {
  const { theme } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.optionRow,
        {
          backgroundColor: selected ? theme.surface : "transparent",
          borderColor: selected ? theme.primary : theme.outline,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <View
        style={[styles.optionIcon, { backgroundColor: theme.surfaceVariant }]}
      >
        {leading ?? (
          <Ionicons
            name={icon ?? "ellipse-outline"}
            size={20}
            color={selected ? theme.primary : theme.onSurface}
          />
        )}
      </View>
      <View style={styles.optionContent}>
        <Text style={[styles.optionTitle, { color: theme.onSurface }]}>
          {title}
        </Text>
        {description ? (
          <Text
            style={[
              styles.optionDescription,
              { color: theme.onSurfaceVariant },
            ]}
          >
            {description}
          </Text>
        ) : null}
      </View>
      {selected ? (
        <Ionicons name="checkmark-circle" size={21} color={theme.primary} />
      ) : (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={theme.onSurfaceVariant}
        />
      )}
    </Pressable>
  );
}

type BottomSheetProps = {
  visible: boolean;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  onClose: () => void;
  children: React.ReactNode;
  maxHeight?: number;
};
function BottomSheet({
  visible,
  title,
  icon,
  onClose,
  children,
  maxHeight = 0.82,
}: BottomSheetProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 768;
  const tabletWidth = Math.min(width - 48, 720);
  const sheetHeight = Math.min(
    height * maxHeight,
    isTablet ? 720 : height * maxHeight,
  );
  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        // iOS needs this when there's a header/safe-area offset above the sheet
        keyboardVerticalOffset={0}
      >
        <View
          style={[
            styles.modalRoot,
            { paddingBottom: isTablet ? Math.max(insets.bottom, 24) : 0 },
          ]}
        >
          <Pressable style={styles.modalBackdrop} onPress={onClose} />
          <Animated.View
            entering={SlideInDown.duration(300)}
            exiting={SlideOutDown.duration(220)}
            style={[
              styles.bottomSheet,
              isTablet ? styles.bottomSheetTablet : styles.bottomSheetPhone,
              {
                width: isTablet ? tabletWidth : "100%",
                maxHeight: sheetHeight,
                backgroundColor: theme.background,
                borderColor: "transparent",
                boxShadow: "0px 0px 18px #000000ef",
                paddingBottom: isTablet
                  ? Math.max(insets.bottom, 18)
                  : Math.max(insets.bottom, 12),
              },
            ]}
          >
            <View style={styles.dragArea}>
              <View
                style={[
                  styles.dragHandle,
                  { backgroundColor: theme.onSurfaceVariant },
                ]}
              />
            </View>
            <View
              style={[styles.sheetHeader, { borderBottomColor: theme.outline }]}
            >
              <View style={styles.sheetTitleRow}>
                <View style={[styles.sheetTitleIcon, ,]}>
                  <Ionicons name={icon} size={20} color={theme.primary} />
                </View>
                <Text style={[styles.sheetTitle, { color: theme.onSurface }]}>
                  {title}
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                style={({ pressed }) => [
                  styles.closeButton,
                  {
                    opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                <Ionicons name="close" size={20} color={theme.onSurface} />
              </Pressable>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.sheetContent,
                isTablet && styles.sheetContentTablet,
              ]}
            >
              {children}
            </ScrollView>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type LegalSheetProps = {
  visible: boolean;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  onClose: () => void;
  onRetry: () => void;
  loading: boolean;
  error: boolean;
  content: string | null;
  loadingLabel: string;
  errorTitle: string;
};

/**
 * Shared sheet for Apple's 3.1.2 legal links (Privacy Policy, Terms of Service).
 * Both documents come from the API as Markdown and render through LegalMarkdown.
 */
function LegalSheet({
  visible,
  title,
  icon,
  onClose,
  onRetry,
  loading,
  error,
  content,
  loadingLabel,
  errorTitle,
}: LegalSheetProps) {
  const { theme } = useAppTheme();

  return (
    <BottomSheet
      visible={visible}
      title={title}
      icon={icon}
      onClose={onClose}
      maxHeight={0.88}
    >
      {loading ? (
        <View style={styles.termsState}>
          <ActivityIndicator color={theme.primary} />
          <Text
            style={[styles.termsStateText, { color: theme.onSurfaceVariant }]}
          >
            {loadingLabel}
          </Text>
        </View>
      ) : error ? (
        <View style={styles.termsState}>
          <Ionicons name={icon} size={38} color={theme.onSurfaceVariant} />
          <Text style={[styles.termsStateTitle, { color: theme.onSurface }]}>
            {errorTitle}
          </Text>
          <Text
            style={[styles.termsStateText, { color: theme.onSurfaceVariant }]}
          >
            Check your connection and try again.
          </Text>
          <Pressable
            onPress={onRetry}
            style={({ pressed }) => [
              styles.termsRetry,
              { borderColor: theme.primary, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Ionicons name="refresh" size={16} color={theme.primary} />
            <Text style={[styles.termsRetryText, { color: theme.primary }]}>
              Retry
            </Text>
          </Pressable>
        </View>
      ) : content ? (
        <LegalMarkdown markdown={content} />
      ) : (
        <View style={styles.termsState}>
          <ActivityIndicator color={theme.primary} />
        </View>
      )}
    </BottomSheet>
  );
}

export default function SettingsScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [activeSheet, setActiveSheet] = useState<SheetType>(null);
  const [isRegisteringPush, setIsRegisteringPush] = useState(false);
  const [termsContent, setTermsContent] = useState<string | null>(null);
  const [termsLoading, setTermsLoading] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [privacyContent, setPrivacyContent] = useState<string | null>(null);
  const [privacyLoading, setPrivacyLoading] = useState(false);
  const [privacyError, setPrivacyError] = useState(false);
  const [isUpdatingBiometrics, setIsUpdatingBiometrics] = useState(false);

  const { t } = useTranslation();

  const biometricEnabled = useBiometricStore((state) => state.enabled);
  const enableBiometrics = useBiometricStore((state) => state.enable);
  const disableBiometrics = useBiometricStore((state) => state.disable);

  const [isLoggingOut, setisLoggingOut] = useState(false);
  const [tiktokUsername, setTiktokUsername] = useState("");
  const [connectedTikTokUsername, setConnectedTikTokUsername] = useState<
    string | null
  >(null);
  const [isConnectingTikTok, setIsConnectingTikTok] = useState(false);
  const [isSavingTikTok, setIsSavingTikTok] = useState(false);
  // A non-null lookup result means the sheet shows the confirmation card
  // instead of the handle input. Kept as one piece of state on purpose: the
  // confirm step must NOT be a second Modal on top of the sheet's Modal, or
  // iOS silently refuses to present it.
  const [tiktokConnectError, setTiktokConnectError] = useState<string | null>(
    null,
  );
  const [tiktokResult, setTiktokResult] = useState<TikTokLookupResult | null>(
    null,
  );
  const loadTerms = useCallback(async () => {
    if (termsLoading || termsContent) return;

    setTermsLoading(true);
    setTermsError(false);

    try {
      const content = await getTermsOfService();
      setTermsContent(content);
    } catch (err) {
      console.error("Error loading Terms of Service:", err);
      reportError(err, "Unable to load the Terms of Service.");
      setTermsError(true);
    } finally {
      setTermsLoading(false);
    }
  }, [termsContent, termsLoading]);

  const loadPrivacy = useCallback(async () => {
    if (privacyLoading || privacyContent) return;

    setPrivacyLoading(true);
    setPrivacyError(false);

    try {
      const content = await getPrivacyPolicy();
      setPrivacyContent(content);
    } catch (err) {
      console.error("Error loading Privacy Policy:", err);
      reportError(err, "Unable to load the Privacy Policy.");
      setPrivacyError(true);
    } finally {
      setPrivacyLoading(false);
    }
  }, [privacyContent, privacyLoading]);

  const openSheet = (label: SheetType) => {
    setActiveSheet(label);
    if (label === "Terms of Service") void loadTerms();
    if (label === "Privacy Policy") void loadPrivacy();
    if (label === "Connect TikTok") void fetchUser(true).catch(() => {});
  };
  const closeSheet = () => {
    setActiveSheet(null);
    // Reopening Connect TikTok must start at the handle input, never on a
    // stale confirmation card.
    setTiktokResult(null);
    setTiktokConnectError(null);
  };
  const logout = useAuthStore((state) => state.logout);
  const user = useUserStore((state) => state.user);
  const fetchUser = useUserStore((state) => state.fetchUser);
  const fetchTikTokImage = useUserStore((state) => state.fetchTikTokImage);
  const preferences = usePreferencesStore((state) => state.preferences);
  const fetchPreferences = usePreferencesStore(
    (state) => state.fetchPreferences,
  );

  useEffect(() => {
    fetchPreferences().catch(() => {});
  }, [fetchPreferences]);

  useEffect(() => {
    const handle = preferences?.tiktok_username?.trim();
    if (!handle) return;
    setConnectedTikTokUsername(handle);
    setTiktokUsername((current) => current || handle);
  }, [preferences?.tiktok_username]);

  useEffect(() => {
    if (!preferences?.tiktok_username || !user || user.tt_image) return;
    void fetchTikTokImage().catch(() => {});
  }, [preferences?.tiktok_username, user, fetchTikTokImage]);

  const fullName =
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    "Your account";
  const initials =
    [user?.first_name, user?.last_name]
      .filter(Boolean)
      .map((name) => name!.charAt(0).toUpperCase())
      .join("") || "?";
  const currentPlan = user?.plan
    ? `${user.plan.charAt(0).toUpperCase()}${user.plan.slice(1)}`
    : "Free";
  const isPaidUser = user?.plan === "essential" || user?.plan === "pro";
  const accountEmail = user?.email?.trim() ?? "";

  const openSupportMail = useCallback(
    (subject: string, details: string) => {
      const signature = [
        "",
        "—",
        `Device: ${Platform.OS} ${Platform.Version}`,
        `App version: ${APP_VERSION}`,
        accountEmail ? `Account: ${accountEmail}` : null,
      ]
        .filter((line): line is string => line !== null)
        .join("\n");

      const body = `Hi EchoStream team,\n\n${details}\n${signature}`;
      const url = `mailto:support@echostreams.app?subject=${encodeURIComponent(
        subject,
      )}&body=${encodeURIComponent(body)}`;

      Linking.openURL(url).catch(() => {
        Alert.alert(
          "Email unavailable",
          "No email app is configured on this device. You can reach us at support@echostreams.app.",
        );
      });
    },
    [accountEmail],
  );
  const handleBiometricToggle = async (next: boolean) => {
    if (isUpdatingBiometrics) return;

    setIsUpdatingBiometrics(true);
    try {
      if (next) {
        const result = await enableBiometrics();
        if (!result.success) {
          Alert.alert(
            "Biometric Lock",
            result.message ?? "Unable to enable biometric lock.",
          );
        }
      } else {
        await disableBiometrics();
      }
    } finally {
      setIsUpdatingBiometrics(false);
    }
  };

  const cleanTikTokUsername = tiktokUsername.trim().replace(/^@/, "");
  const isTikTokUsernameValid = cleanTikTokUsername.length >= 2;
  const normalizedConnectedTikTok = (connectedTikTokUsername ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  const isSameConnectedTikTok =
    cleanTikTokUsername.length > 0 &&
    cleanTikTokUsername.toLowerCase() === normalizedConnectedTikTok;
  const tiktokLockedUntil =
    !isPaidUser && user?.can_change_tiktok_username === false
      ? user.tiktok_username_change_available_at
      : null;
  const tiktokLocked = Boolean(tiktokLockedUntil) && !isSameConnectedTikTok;

  const handleConnectTikTok = async () => {
    if (!isTikTokUsernameValid || isConnectingTikTok || tiktokLocked) return;

    setIsConnectingTikTok(true);
    setTiktokConnectError(null);

    try {
      const lookup = await lookupTikTokProfile(cleanTikTokUsername);
      // Setting the result swaps the sheet from the input to the confirm card.
      setTiktokResult(lookup);
    } catch (error) {
      reportError(
        error,
        "Couldn't check that TikTok account. Please try again.",
        "tiktok.connect",
      );
      setTiktokResult({
        ok: false,
        message:
          "Something went wrong while checking that account. Please try again.",
      });
    } finally {
      setIsConnectingTikTok(false);
    }
  };
  const handleConfirmTikTok = async () => {
    if (isSavingTikTok) return;
    if (tiktokLocked) {
      setTiktokConnectError(
        tiktokLockedUntil
          ? `Free plans can switch TikTok accounts once every 7 days. You can switch again on ${formatBillingDate(tiktokLockedUntil)}.`
          : "You can't switch TikTok accounts right now.",
      );
      return;
    }

    const handle =
      tiktokResult?.ok ? tiktokResult.profile.username : cleanTikTokUsername;
    if (!handle) {
      setTiktokConnectError(
        "Enter your TikTok username so we can look up the account.",
      );
      return;
    }

    setIsSavingTikTok(true);
    setTiktokConnectError(null);

    try {
      const connection = await connectTikTokProfile(handle);
      await Promise.allSettled([fetchPreferences(true), fetchUser(true)]);

      const currentImage = useUserStore.getState().user?.tt_image;
      if (!currentImage || currentImage === connection.tt_image) {
        useUserStore.getState().applyTikTokImage(connection.profile.avatar_url);
      }

      setConnectedTikTokUsername(connection.tiktok_username);
      setTiktokUsername(connection.tiktok_username);
      // Back to the input view, now showing the connected handle.
      setTiktokResult(null);
      setTiktokConnectError(null);
    } catch (error) {
      const message =
        error instanceof ApiError && error.detail
          ? error.detail
          : "We couldn't connect that account. Please try again.";
      reportError(error, message, "tiktok.connect");
      setTiktokConnectError(message);
    } finally {
      setIsSavingTikTok(false);
    }
  };
  const handleLogout = () =>
    Alert.alert("Log Out", "Are you sure you want to log out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log Out",
        style: "destructive",
        onPress: async () => {
          setisLoggingOut(true);

          try {
            await disableBiometrics();
            await logout();
          } finally {
            setisLoggingOut(false);
            router.replace("/login");
          }
        },
      },
    ]);

  const isTablet = width >= 768;
  const { isDark } = useAppTheme();

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [isFetchingNotifPreferences, setIsFetchingNotifPreferences] =
    useState(true);
  const [isnotifPreferencesError, setNotifPreferencesError] = useState(false);
  const [notifPreferences, setNotifPreferences] =
    useState<NotificationPreferenceResponse | null>(null);

  // Keep the avatar effect as it was — don't mix concerns:
  useEffect(() => {
    setAvatarFailed(false);
    setAvatarLoading(!!user?.tt_image);
  }, [user?.tt_image]);

  // Separate effect for notification preferences, fetched once on mount:
  useEffect(() => {
    let cancelled = false;

    (async () => {
      setIsFetchingNotifPreferences(true);
      setNotifPreferencesError(false);
      try {
        const res = await getNotifPrefrence();
        if (cancelled) return;
        setNotifPreferences(res);
      } catch (err) {
        if (cancelled) return;
        console.error("Error fetching notification preferences:", err);
        reportError(err, "Unable to fetch notification preferences.");
        setNotifPreferencesError(true);
      } finally {
        if (!cancelled) setIsFetchingNotifPreferences(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /* ------------------------- Notifications save queue ------------------------- */
  const notifSaveFn = useCallback(
    (patch: Partial<NotificationPreferenceResponse>) =>
      putNotifPreference(patch),
    [],
  );
  const notifSave = useSaveQueue<NotificationPreferenceResponse>(notifSaveFn);

  const handleToggleNotification = useCallback(
    (key: keyof NotificationPreferenceResponse) => async (value: boolean) => {
      // Security alerts are always-on / not user-toggleable from the UI.
      if (key === "account_security_enabled") return;

      // Optimistic local update.
      setNotifPreferences((prev) =>
        prev
          ? { ...prev, [key]: value }
          : ({ [key]: value } as NotificationPreferenceResponse),
      );

      // Push notifications need device registration before the backend
      // toggle actually means anything.
      if (key === "push_enabled" && value) {
        if (isRegisteringPush) return;
        setIsRegisteringPush(true);
        try {
          await registerForPushNotificationsAsync();
        } catch (error) {
          reportError(error, "Unable to enable push notifications.");
          // revert the optimistic update since registration failed
          setNotifPreferences((prev) =>
            prev ? { ...prev, push_enabled: false } : prev,
          );
          return;
        } finally {
          setIsRegisteringPush(false);
        }
      }

      notifSave.queueSave({
        [key]: value,
      } as Partial<NotificationPreferenceResponse>);
    },
    [isRegisteringPush, notifSave],
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
      edges={["top", "left", "right"]}
    >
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
      <Animated.View entering={FadeInDown.duration(450)} style={styles.header}>
        <Link href="/(dashboard)" asChild>
          <Pressable
            style={({ pressed }) => [
              styles.headerButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <MaterialCommunityIcons
              name="close"
              size={20}
              color={theme.primary}
            />
          </Pressable>
        </Link>
        <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
          Account
        </Text>
        <View style={styles.headerIconSlot}>
          <MaterialCommunityIcons
            name="waveform"
            size={20}
            color={theme.primary}
          />
        </View>
      </Animated.View>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          isTablet && styles.scrollContentTablet,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={FadeInDown.duration(500).delay(80)}>
          <Pressable
            onPress={() => {
              clearVoicePreviewCache();
            }}
            style={({ pressed }) => [
              styles.profileRow,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
              {user?.tt_image && !avatarFailed ? (
                <View style={styles.avatarImageWrap}>
                  <Image
                    source={{ uri: user.tt_image }}
                    style={styles.avatarImage}
                    onLoadEnd={() => setAvatarLoading(false)}
                    onError={() => {
                      setAvatarFailed(true);
                      setAvatarLoading(false);
                    }}
                  />
                  {avatarLoading && (
                    <View style={StyleSheet.absoluteFill}>
                      <Skeleton width={52} height={52} borderRadius={26} />
                    </View>
                  )}
                </View>
              ) : (
                <Text
                  style={[styles.avatarInitials, { color: theme.buttonText }]}
                >
                  {initials}
                </Text>
              )}
            </View>
            <View style={styles.profileText}>
              <Text style={[styles.profileName, { color: theme.onSurface }]}>
                {fullName}
              </Text>
              <Text
                style={[styles.profileEmail, { color: theme.onSurfaceVariant }]}
              >
                {user?.email ?? "Loading account details…"}
              </Text>
            </View>
          </Pressable>
        </Animated.View>

        <Animated.View
          entering={FadeInUp.duration(500).delay(120)}
          style={styles.creditsWrapper}
        >
          <View
            style={[
              styles.creditsCard,
              {
                backgroundColor: theme.surfaceVariant,
                boxShadow: isDark
                  ? "0px 0px 18px #0000004d"
                  : "0px 0px 18px #8681814d",
              },
            ]}
          >
            <View style={styles.creditsHeader}>
              <View>
                <Text
                  style={[
                    styles.creditsLabel,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  CURRENT PLAN
                </Text>
                <Text style={[styles.creditsTitle, { color: theme.onSurface }]}>
                  {currentPlan}
                </Text>
              </View>
              <View
                style={[
                  styles.creditsBadge,
                  { backgroundColor: theme.surface },
                ]}
              >
                <Ionicons name="flash" size={15} color={theme.primary} />
                <Text
                  style={[styles.creditsBadgeText, { color: theme.primary }]}
                >
                  {isPaidUser ? "PAID" : "FREE"}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.creditsDivider,
                { backgroundColor: theme.outline },
              ]}
            />
            <View style={styles.creditsUsageRow}>
              <Text
                style={[
                  styles.creditsUsageLabel,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Plan status
              </Text>
              <Text
                style={[styles.creditsUsageValue, { color: theme.onSurface }]}
              >
                {user?.subscription_status ||
                  (isPaidUser ? "Active" : "Free plan")}
              </Text>
            </View>
            <View style={styles.creditsUsageRow}>
              <Text
                style={[
                  styles.creditsUsageLabel,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Renews
              </Text>
              <Text
                style={[styles.creditsUsageValue, { color: theme.onSurface }]}
              >
                {isPaidUser
                  ? formatBillingDate(user?.subscription_ends_at)
                  : "—"}
              </Text>
            </View>
          </View>
        </Animated.View>
        {!isPaidUser && (
          <Animated.View
            entering={FadeInUp.duration(500).delay(160)}
            style={styles.proWrapper}
          >
            <UpgradeToProCard onPress={() => router.push("/pricing")} />
          </Animated.View>
        )}

        <Animated.View
          entering={FadeInUp.duration(500).delay(240)}
          style={[
            styles.menuCard,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              borderWidth: 1,
              boxShadow: isDark
                ? "0px 0px 18px #0000004d"
                : "0px 0px 18px #8681814d",
            },
            isTablet && styles.menuCardTablet,
          ]}
        >
          {MENU_ITEMS.map((item) => (
            <SettingsRow
              key={item.label}
              icon={item.icon}
              label={item.labelKey ? t(item.labelKey, item.label) : t("settings.language")}
              value={
                item.label === "Language"
                  ? SUPPORTED_LANGUAGES.find(
                      (language) => language.code === currentLanguage(),
                    )?.label
                  : item.label === "What's New"
                    ? APP_VERSION
                    : undefined
              }
              onPress={() => openSheet(item.label as SheetType)}
            />
          ))}
        </Animated.View>
        <Animated.View
          entering={FadeInUp.duration(500).delay(300)}
          style={[styles.logoutWrapper, isTablet && styles.tabletContentWidth]}
        >
          <Pressable
            onPress={handleLogout}
            style={({ pressed }) => [
              styles.logoutButton,
              {
                backgroundColor: theme.surfaceVariant,
                boxShadow: isDark
                  ? "0px 0px 18px #0000004d"
                  : "0px 0px 18px #8681814d",

                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            {isLoggingOut ? (
              <ActivityIndicator
                color={theme.onSurface}
                animating={isLoggingOut}
              />
            ) : (
              <View style={{ display: "flex", flexDirection: "row", gap: "3" }}>
                <Ionicons name="log-out" size={19} color={DESTRUCTIVE} />
                <Text style={[styles.logoutText, { color: DESTRUCTIVE }]}>
                  Log Out
                </Text>
              </View>
            )}
          </Pressable>
        </Animated.View>
        <Animated.Text
          entering={FadeInUp.duration(400).delay(360)}
          style={[styles.version, { color: theme.onSurfaceVariant }]}
        >
          EchoStreams AI · v{APP_VERSION} 
        </Animated.Text>
      </ScrollView>

      <BottomSheet
        visible={activeSheet === "Connect TikTok"}
        title="Connect TikTok"
        icon="logo-tiktok"
        onClose={closeSheet}
      >
        {tiktokResult ? (
          <TikTokConfirmContent
            result={tiktokResult}
            confirming={isSavingTikTok}
            error={tiktokConnectError}
            onConfirm={() => {
              void handleConfirmTikTok();
            }}
            onDismiss={() => {
              setTiktokConnectError(null);
              setTiktokResult(null);
            }}
            onRetry={() => {
              setTiktokConnectError(null);
              void handleConnectTikTok();
            }}
          />
        ) : (
        <View
          style={[
            styles.tiktokConnectCard,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              boxShadow: isDark
                ? "0px 0px 18px #0000004d"
                : "0px 0px 18px #8681814d",
            },
          ]}
        >
          <View
            style={[
              styles.tiktokConnectIcon,
              { backgroundColor: theme.surface },
            ]}
          >
            <Ionicons name="logo-tiktok" size={24} color={theme.onSurface} />
          </View>
          <Text style={[styles.tiktokConnectTitle, { color: theme.onSurface }]}>
            Connect your TikTok
          </Text>
          <Text
            style={[
              styles.tiktokConnectSubtitle,
              { color: theme.onSurfaceVariant },
            ]}
          >
            Enter your TikTok username so EchoStream can listen for live
            comments.
          </Text>
          <View
            style={[
              styles.tiktokInputRow,
              {
                borderColor: theme.outline,
                backgroundColor: theme.surface,
              },
            ]}
          >
            <Text
              style={[styles.tiktokAtSign, { color: theme.onSurfaceVariant }]}
            >
              @
            </Text>
            <TextInput
              value={tiktokUsername}
              onChangeText={setTiktokUsername}
              placeholder="yourusername"
              placeholderTextColor={theme.onSurfaceVariant}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => {
                void handleConnectTikTok();
              }}
              style={[styles.tiktokInput, { color: theme.onSurface }]}
            />
          </View>
          {tiktokLockedUntil ? (
            <View
              style={[
                styles.tiktokCooldownNote,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.outline,
                },
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={16}
                color={theme.onSurfaceVariant}
              />
              <Text
                style={[
                  styles.tiktokCooldownText,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Free plans can switch TikTok accounts once every 7 days. You
                can switch again on {formatBillingDate(tiktokLockedUntil)}.
              </Text>
            </View>
          ) : null}
          {connectedTikTokUsername ? (
            <View
              style={[
                styles.connectedTikTokPill,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.outline,
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={16}
                color={theme.primary}
              />
              <Text
                style={[
                  styles.connectedTikTokText,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Connected to @{connectedTikTokUsername}
              </Text>
            </View>
          ) : null}
          <Pressable
            onPress={handleConnectTikTok}
            disabled={
              !isTikTokUsernameValid || isConnectingTikTok || tiktokLocked
            }
            style={({ pressed }) => [
              styles.tiktokConnectButton,
              {
                backgroundColor: theme.primary,
                opacity:
                  isTikTokUsernameValid &&
                  !isConnectingTikTok &&
                  !tiktokLocked
                    ? pressed
                      ? 0.75
                      : 1
                    : 0.5,
              },
            ]}
          >
            {isConnectingTikTok ? (
              <ActivityIndicator color={theme.buttonText} />
            ) : (
              <>
                <Text
                  style={[
                    styles.tiktokConnectButtonText,
                    { color: theme.buttonText },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Connect Account
                </Text>
                <Ionicons
                  name="arrow-forward"
                  size={16}
                  color={theme.buttonText}
                />
              </>
            )}
          </Pressable>
        </View>
        )}
      </BottomSheet>
      <BottomSheet
        visible={activeSheet === "Notifications"}
        title="Notifications"
        icon="notifications-outline"
        onClose={closeSheet}
      >
        <Text style={[styles.sheetIntro, { color: theme.onSurfaceVariant }]}>
          Control how EchoStream AI keeps you informed.
        </Text>
        <View
          style={[
            styles.controlGroup,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              boxShadow: "0px 0px 8px #00000029",
            },
          ]}
        >
          <ToggleRow
            icon={
              <Ionicons
                name={
                  isnotifPreferencesError
                    ? "alert-circle-outline"
                    : "notifications-outline"
                }
                size={18}
                color={theme.onSurfaceVariant}
              />
            }
            label="Push Notifications"
            subtitle="Receive notifications from EchoStream AI."
            value={notifPreferences?.push_enabled ?? false}
            onValueChange={handleToggleNotification("push_enabled")}
            loadingState={isFetchingNotifPreferences || isRegisteringPush}
          />

          <ToggleRow
            icon={
              <Ionicons
                name={
                  isnotifPreferencesError
                    ? "alert-circle-outline"
                    : "card-outline"
                }
                size={18}
                color={theme.onSurfaceVariant}
              />
            }
            label="Billing Notifications"
            subtitle="Receive notifications About your current plan and billing."
            value={notifPreferences?.subscription_enabled ?? false}
            onValueChange={handleToggleNotification("subscription_enabled")}
            loadingState={isFetchingNotifPreferences}
            disabled={user?.plan === "starter"}
          />

          <ToggleRow
            icon={
              <Ionicons
                name={
                  isnotifPreferencesError
                    ? "alert-circle-outline"
                    : "logo-tiktok"
                }
                size={18}
                color={theme.onSurfaceVariant}
              />
            }
            label="Streaming Reminders"
            subtitle="Receive reminders for your upcoming live streams."
            value={notifPreferences?.streaming_reminders_enabled ?? false}
            onValueChange={handleToggleNotification(
              "streaming_reminders_enabled",
            )}
            loadingState={isFetchingNotifPreferences}
          />
          <ToggleRow
            icon={
              <Ionicons
                name={
                  isnotifPreferencesError
                    ? "alert-circle-outline"
                    : "lock-closed-outline"
                }
                size={18}
                color={theme.onSurfaceVariant}
              />
            }
            label="Security Alerts"
            subtitle="Receive notifications about your account security (Always on)."
            value={notifPreferences?.account_security_enabled ?? true}
            onValueChange={handleToggleNotification("account_security_enabled")}
            loadingState={isFetchingNotifPreferences}
            disabled
          />
        </View>
      </BottomSheet>
      <BottomSheet
        visible={activeSheet === "Account & Security"}
        title="Account & Security"
        icon="shield-checkmark-outline"
        onClose={closeSheet}
      >
        <Text style={[styles.sheetIntro, { color: theme.onSurfaceVariant }]}>
          Manage your password, authentication methods, and account security.
        </Text>
        <View
          style={[
            styles.controlGroup,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              boxShadow: isDark
                ? "0px 0px 18px #0000004d"
                : "0px 0px 18px #8681814d",
            },
          ]}
        >
          <ActionRow
            icon="lock-closed-outline"
            title="Change Password"
            description="Update your password with a verification code."
            onPress={() => {
              closeSheet();
              router.push("/change-password");
            }}
          />
          <ToggleRow
            icon={
              <Ionicons
                name="finger-print-outline"
                size={18}
                color={theme.onSurfaceVariant}
              />
            }
            label="Biometric Lock"
            subtitle="Require Face ID or a fingerprint to open the app."
            value={biometricEnabled}
            onValueChange={handleBiometricToggle}
            loadingState={isUpdatingBiometrics}
            disabled={isUpdatingBiometrics}
          />
        </View>
        <View
          style={[
            styles.securityBadge,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              boxShadow: isDark
                ? "0px 0px 18px #0000004d"
                : "0px 0px 18px #8681814d",
            },
          ]}
        >
          <Ionicons name="shield-checkmark" size={24} color={theme.primary} />
          <View style={styles.securityBadgeText}>
            <Text
              style={[styles.securityBadgeTitle, { color: theme.onSurface }]}
            >
              Your account is protected
            </Text>
            <Text
              style={[
                styles.securityBadgeDescription,
                { color: theme.onSurfaceVariant },
              ]}
            >
              Keep your authentication details private and never share your
              password.
            </Text>
          </View>
        </View>
        <Text style={[styles.dangerZoneLabel, { color: DESTRUCTIVE }]}>
          Danger zone
        </Text>
        <View
          style={[
            styles.controlGroup,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              boxShadow: isDark
                ? "0px 0px 18px #0000004d"
                : "0px 0px 18px #8681814d",
            },
          ]}
        >
          <ActionRow
            icon="trash-outline"
            title="Delete Account"
            description="Permanently delete your account and data."
            danger
            onPress={() => {
              closeSheet();
              router.push("/delete-account");
            }}
          />
        </View>
      </BottomSheet>
      <BottomSheet
        visible={activeSheet === "Billing & Subscriptions"}
        title="Billing & Subscriptions"
        icon="star-outline"
        onClose={closeSheet}
      >
        <Text style={[styles.sheetIntro, { color: theme.onSurfaceVariant }]}>
          Manage your EchoStream AI plan and subscription.
        </Text>
        <Animated.View
          entering={FadeInUp.duration(500).delay(120)}
          style={styles.creditsWrapper}
        >
          <View
            style={[
              styles.creditsCard,
              {
                backgroundColor: theme.surfaceVariant,
                boxShadow: isDark
                  ? "0px 0px 18px #0000004d"
                  : "0px 0px 18px #8681814d",
              },
            ]}
          >
            <View style={styles.creditsHeader}>
              <View>
                <Text
                  style={[
                    styles.creditsLabel,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  CURRENT PLAN
                </Text>
                <Text style={[styles.creditsTitle, { color: theme.onSurface }]}>
                  {currentPlan}
                </Text>
              </View>
              <View
                style={[
                  styles.creditsBadge,
                  { backgroundColor: theme.surface },
                ]}
              >
                <Ionicons name="flash" size={15} color={theme.primary} />
                <Text
                  style={[styles.creditsBadgeText, { color: theme.primary }]}
                >
                  {isPaidUser ? "PAID" : "FREE"}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.creditsDivider,
                { backgroundColor: theme.outline },
              ]}
            />
            <View style={styles.creditsUsageRow}>
              <Text
                style={[
                  styles.creditsUsageLabel,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Plan status
              </Text>
              <Text
                style={[styles.creditsUsageValue, { color: theme.onSurface }]}
              >
                {user?.subscription_status ||
                  (isPaidUser ? "Active" : "Free plan")}
              </Text>
            </View>
            <View style={styles.creditsUsageRow}>
              <Text
                style={[
                  styles.creditsUsageLabel,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Renews
              </Text>
              <Text
                style={[styles.creditsUsageValue, { color: theme.onSurface }]}
              >
                {isPaidUser
                  ? formatBillingDate(user?.subscription_ends_at)
                  : "—"}
              </Text>
            </View>
          </View>
        </Animated.View>
        <Pressable
          onPress={() => {
            closeSheet();
            router.push("/pricing");
          }}
          style={({ pressed }) => [
            styles.primaryAction,
            { backgroundColor: theme.primary, opacity: pressed ? 0.75 : 1 },
          ]}
        >
          <Ionicons name="rocket-outline" size={20} color={theme.buttonText} />
          <Text style={[styles.primaryActionText, { color: theme.buttonText }]}>
            {isPaidUser ? "Change Your Plan" : "Upgrade Your Plan"}
          </Text>
        </Pressable>
        <ActionRow
          icon="receipt-outline"
          title="Billing History"
          description="View previous payments and invoices."
          onPress={() => {
            closeSheet();
            router.push("/billing-history");
          }}
        />
        <ActionRow
          icon="card-outline"
          title="Payment Method"
          description="See how your subscription is billed."
          onPress={() => {
            closeSheet();
            router.push("/payment-method");
          }}
        />
      </BottomSheet>
      <BottomSheet
        visible={activeSheet === "Support"}
        title="Support"
        icon="headset-outline"
        onClose={closeSheet}
      >
        <Text style={[styles.sheetIntro, { color: theme.onSurfaceVariant }]}>
          Need help? Find answers or get in touch with the EchoStream AI team.
        </Text>
        <View
          style={[
            styles.controlGroup,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              boxShadow: isDark
                ? "0px 0px 18px #0000004d"
                : "0px 0px 18px #8681814d",
            },
          ]}
        >
          <ActionRow
            icon="help-circle-outline"
            title="Help Center"
            description="Browse frequently asked questions and guides."
            onPress={() => {
              closeSheet();
              router.push("/help");
            }}
          />
          <ActionRow
            icon="chatbubbles-outline"
            title="Talk to our team"
            description="Chat with EchoStream support."
            onPress={() => {
              closeSheet();
              router.push("/support");
            }}
          />
          <ActionRow
            icon="bug-outline"
            title="Report a Problem"
            description="Tell us about a bug or technical issue."
            onPress={() => {
              closeSheet();
              router.push({
                pathname: "/report-problem",
                params: { from: "settings" },
              });
            }}
          />
          <ActionRow
            icon="bulb-outline"
            title="Send Feedback"
            description="Share an idea or suggestion."
            onPress={() => {
              closeSheet();
              openSupportMail(
                "EchoStream feedback",
                "I'd like to share some feedback.\n\nMy feedback:\n\n",
              );
            }}
          />
        </View>
        <Pressable
          onPress={() => {
            closeSheet();
            openSupportMail(
              "EchoStream support request",
              "I need help with the following:\n\n",
            );
          }}
          style={({ pressed }) => [
            styles.supportFooter,
            {
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              boxShadow: "0px 0px 10px #00000041",
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Ionicons name="mail-outline" size={18} color={theme.primary} />
          <Text
            style={[
              styles.supportFooterText,
              { color: theme.onSurfaceVariant },
            ]}
          >
            support@echostreams.app
          </Text>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={theme.onSurfaceVariant}
          />
        </Pressable>
        <Pressable
          onPress={() => {
            Linking.openURL("tel:+2348131144141").catch(() => {
              Alert.alert(
                "Calling unavailable",
                "You can reach us on +234 813 114 4141.",
              );
            });
          }}
          style={({ pressed }) => [
            styles.supportFooter,
            {
              marginTop: 8,
              backgroundColor: theme.surfaceVariant,
              borderColor: "transparent",
              boxShadow: "0px 0px 10px #00000041",
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Ionicons name="call-outline" size={18} color={theme.primary} />
          <Text
            style={[
              styles.supportFooterText,
              { color: theme.onSurfaceVariant },
            ]}
          >
            +234 813 114 4141
          </Text>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={theme.onSurfaceVariant}
          />
        </Pressable>
      </BottomSheet>
      <LegalSheet
        visible={activeSheet === "Privacy Policy"}
        title={t("settings.privacy")}
        icon="lock-closed-outline"
        onClose={closeSheet}
        onRetry={() => void loadPrivacy()}
        loading={privacyLoading}
        error={privacyError}
        content={privacyContent}
        loadingLabel="Loading Privacy Policy…"
        errorTitle="Couldn't load the Privacy Policy"
      />
      <LegalSheet
        visible={activeSheet === "Terms of Service"}
        title={t("settings.terms")}
        icon="document-text-outline"
        onClose={closeSheet}
        onRetry={() => void loadTerms()}
        loading={termsLoading}
        error={termsError}
        content={termsContent}
        loadingLabel="Loading Terms of Service…"
        errorTitle="Couldn't load the Terms of Service"
      />
      <BottomSheet
        visible={activeSheet === "Language"}
        title={t("settings.language")}
        icon="globe-outline"
        onClose={closeSheet}
      >
        <Text style={[styles.sheetIntro, { color: theme.onSurfaceVariant }]}>
          {t("settings.languageBody")}
        </Text>
        {SUPPORTED_LANGUAGES.map((language) => (
          <SheetOption
            key={language.code}
            leading={
              <Text style={styles.optionFlag}>{language.flag}</Text>
            }
            title={t(`settings.${LANGUAGE_KEY_NAMES[language.code]}`)}
            description={language.label}
            selected={currentLanguage() === language.code}
            onPress={() => {
              void setLanguage(language.code);
              closeSheet();
            }}
          />
        ))}
      </BottomSheet>
      <ReleaseNotesModal
        visible={activeSheet === "What's New"}
        onClose={closeSheet}
      />
    </SafeAreaView>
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 10,
    width: "100%",
  },
  headerButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  headerIconSlot: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 140 },
  scrollContentTablet: { alignSelf: "center", width: "100%", maxWidth: 760 },
  tabletContentWidth: { width: "100%" },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 20,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImageWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
  },
  avatarImage: { width: 52, height: 52, borderRadius: 26 },
  avatarInitials: { fontSize: 17, fontWeight: "800" },
  profileText: { flex: 1 },
  profileName: { fontSize: 16, fontWeight: "700", marginBottom: 2 },
  profileEmail: { fontSize: 12.5 },
  creditsWrapper: { marginBottom: 20 },
  creditsCard: { borderRadius: 18, padding: 18 },
  creditsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  creditsLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 5,
  },
  creditsTitle: { fontSize: 18, fontWeight: "800" },
  creditsBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  creditsBadgeText: { fontSize: 10, fontWeight: "800" },
  creditsDivider: { height: StyleSheet.hairlineWidth, marginVertical: 16 },
  creditsUsageRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  creditsUsageLabel: { fontSize: 12 },
  creditsUsageValue: { fontSize: 12, fontWeight: "700" },
  creditsProgressTrack: { height: 6, borderRadius: 10, overflow: "hidden" },
  creditsProgressFill: { height: "100%", borderRadius: 10 },
  proWrapper: { marginBottom: 24 },
  menuCard: {
    borderRadius: 18,
    paddingHorizontal: 16,
    marginBottom: 20,
    overflow: "hidden",
  },
  menuCardTablet: { width: "100%" },
  logoutWrapper: { marginBottom: 16 },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
  },
  logoutText: { fontSize: 15, fontWeight: "700" },
  version: { fontSize: 12, textAlign: "center" },
  modalRoot: { flex: 1, justifyContent: "flex-end", alignItems: "center" },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  bottomSheet: { borderWidth: 1, overflow: "hidden" },
  bottomSheetPhone: {
    width: "100%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  bottomSheetTablet: {
    width: "100%",
    maxWidth: 720,
    borderRadius: 28,
    marginHorizontal: 24,
    marginBottom: 24,
  },
  dragArea: {
    width: "100%",
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 8,
  },
  dragHandle: { width: 42, height: 4, borderRadius: 10, opacity: 0.45 },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  sheetTitleIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetTitle: { fontSize: 18, fontWeight: "700" },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetContent: { padding: 20, paddingBottom: 10 },
  sheetContentTablet: {
    paddingHorizontal: 28,
    paddingTop: 22,
    paddingBottom: 20,
  },
  sheetIntro: { fontSize: 13.5, lineHeight: 20, marginBottom: 18 },
  optionRow: {
    minHeight: 68,
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 10,
    gap: 12,
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  optionFlag: { fontSize: 22, lineHeight: 26 },
  optionContent: { flex: 1 },
  optionTitle: { fontSize: 14.5, fontWeight: "700", marginBottom: 3 },
  optionDescription: { fontSize: 12, lineHeight: 17 },
  controlGroup: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    overflow: "hidden",
    marginBottom: 18,
  },
  settingControl: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  settingControlLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingRight: 12,
  },
  controlIcon: {
    width: 28,
    height: 28,
    borderRadius: 11,
    alignItems: "center",
    paddingRight: 8,
    justifyContent: "center",
  },
  controlText: { flex: 1 },
  controlTitle: { fontSize: 14, fontWeight: "700", marginBottom: 3 },
  controlDescription: { fontSize: 11.5, lineHeight: 16 },
  actionRow: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 11,
  },
  actionLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingRight: 10,
  },
  switchTrack: {
    width: 42,
    height: 24,
    borderRadius: 14,
    justifyContent: "center",
  },
  switchThumb: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  primaryAction: {
    minHeight: 52,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 18,
  },
  primaryActionText: { fontSize: 14.5, fontWeight: "800" },
  tiktokConnectCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    marginBottom: 12,
  },
  tiktokConnectIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  tiktokConnectTitle: { fontSize: 17, fontWeight: "700", marginBottom: 6 },
  tiktokConnectSubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: "center",
    paddingHorizontal: 6,
    marginBottom: 18,
  },
  tiktokInputRow: {
    width: "100%",
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  tiktokAtSign: { fontSize: 14, fontWeight: "700" },
  tiktokInput: { flex: 1, fontSize: 14, padding: 0 },
  tiktokCooldownNote: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  tiktokCooldownText: { flex: 1, fontSize: 11.5, lineHeight: 17 },
  connectedTikTokPill: {
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  connectedTikTokText: { fontSize: 12, fontWeight: "600" },
  tiktokConnectButton: {
    width: "100%",
    minHeight: 52,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  tiktokConnectButtonText: {
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  securityBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    borderRadius: 16,
    borderWidth: 1,
  },
  securityBadgeText: { flex: 1 },
  securityBadgeTitle: { fontSize: 13.5, fontWeight: "700", marginBottom: 3 },
  securityBadgeDescription: { fontSize: 11.5, lineHeight: 17 },
  dangerZoneLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    marginTop: 18,
    marginBottom: 8,
    marginLeft: 4,
  },
  planCard: { borderRadius: 18, borderWidth: 1, padding: 18, marginBottom: 18 },
  planHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  planLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 5,
  },
  planName: { fontSize: 24, fontWeight: "800" },
  planBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  planBadgeText: { fontSize: 10, fontWeight: "800" },
  usageDivider: { height: StyleSheet.hairlineWidth, marginVertical: 16 },
  usageRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  usageLabel: { fontSize: 12 },
  usageValue: { fontSize: 12, fontWeight: "700" },
  progressTrack: { height: 6, borderRadius: 10, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 10 },
  supportFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 2,
  },
  supportFooterText: { flex: 1, fontSize: 12.5, fontWeight: "600" },
  termsState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    gap: 10,
  },
  termsStateTitle: {
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  termsStateText: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: "center",
    maxWidth: 280,
  },
  termsRetry: {
    marginTop: 6,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  termsRetryText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
});
