import BottomSheet from "@/components/common/bottomSheet";
import { useAppTheme } from "@/hooks/use-theme-color";
import {
  ApiError,
  deleteAccount,
  requestAccountDeletionCode,
} from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import { reportError, reportInfo } from "@/store/error.store";
import { useUserStore } from "@/store/user.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { SafeAreaView } from "react-native-safe-area-context";

const DESTRUCTIVE = "#FF5C5C";
const WARNING = "#F5A524";
const CONFIRM_WORD = "DELETE";
const SUPPORT_EMAIL = "support@echostreams.app";
const APPLE_SUBSCRIPTIONS_URL = "https://apps.apple.com/account/subscriptions";
const PLAY_SUBSCRIPTIONS_URL =
  "https://play.google.com/store/account/subscriptions";

type Step = "form" | "verify" | "success";

const REASONS: { value: string; label: string }[] = [
  { value: "too_expensive", label: "Too expensive" },
  { value: "privacy_concern", label: "Privacy concerns" },
  { value: "no_longer_use", label: "No longer use EchoStream" },
  { value: "switching_apps", label: "Switching to another app" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const DELETED_ITEMS = [
  "Profile, email and connected TikTok account",
  "All active sessions and devices",
  "Voice clones and custom sounds",
  "Gift alerts, alerts and preferences",
  "Notification devices",
];

const KEPT_ITEMS = [
  "Payment history and receipts (legal requirement)",
  "Subscription records (audit trail)",
];

function formatDeadline(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function goToLogin(router: ReturnType<typeof useRouter>) {
  router.replace("/(auth)/login");
}

export default function DeleteAccountScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  const user = useUserStore((state) => state.user);
  const clearSession = useAuthStore((state) => state.clearSession);

  const [step, setStep] = useState<Step>("form");
  const [reason, setReason] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [code, setCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [reasonSheetOpen, setReasonSheetOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryDeadline, setRecoveryDeadline] = useState<string | null>(null);

  const submittingRef = useRef(false);

  const isPaid = Boolean(user?.plan && user.plan !== "starter");
  const deadlineLabel = useMemo(
    () => formatDeadline(recoveryDeadline),
    [recoveryDeadline],
  );
  const selectedReason =
    REASONS.find((item) => item.value === reason)?.label ?? null;
  const canContinue = confirmText.trim().toUpperCase() === CONFIRM_WORD;
  const normalizedCode = code.replace(/\D/g, "").slice(0, 6);

  useEffect(() => {
    if (step !== "verify" || resendIn <= 0) return;
    const timer = setInterval(() => {
      setResendIn((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, resendIn]);

  const goBack = () => {
    if (step === "verify") {
      setStep("form");
      setError(null);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/settings");
  };

  const sendCode = async (isResend = false) => {
    if (isSending) return;

    setError(null);
    setIsSending(true);

    try {
      const result = await requestAccountDeletionCode();
      setCodeSentTo(result.masked_email);
      setCode("");
      setStep("verify");
      setResendIn(60);
      if (isResend) reportInfo("A new confirmation code is on its way.");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : "Unable to send the confirmation code. Please try again.",
      );
      reportError(err, "Unable to send the confirmation code.");
    } finally {
      setIsSending(false);
    }
  };

  const submitDeletion = async () => {
    if (submittingRef.current) return;

    submittingRef.current = true;
    setError(null);
    setIsDeleting(true);

    try {
      const result = await deleteAccount({
        code: normalizedCode,
        reason: reason ?? undefined,
        feedback: feedback.trim() || undefined,
      });

      setRecoveryDeadline(result.details?.recovery_deadline ?? null);
      setStep("success");
      clearSession();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403 || err.status === 410)
      ) {
        clearSession();
        goToLogin(router);
        return;
      }

      setError(
        err instanceof ApiError
          ? err.detail
          : "Unable to delete your account. Please try again.",
      );
      reportError(err, "Unable to delete your account.");
    } finally {
      submittingRef.current = false;
      setIsDeleting(false);
    }
  };

  const confirmDeletion = () => {
    if (normalizedCode.length !== 6) {
      setError("Enter the 6-digit code from your email.");
      return;
    }

    Alert.alert(
      "Delete your account?",
      "You will be signed out immediately. Payment records are kept for legal and accounting purposes.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: () => void submitDeletion(),
        },
      ],
    );
  };

  const openManageSubscription = () => {
    const url = Platform.OS === "ios" ? APPLE_SUBSCRIPTIONS_URL : PLAY_SUBSCRIPTIONS_URL;
    Linking.openURL(url).catch(() => {
      Alert.alert(
        "Unable to open the store",
        `Manage your subscription from your device's account settings.`,
      );
    });
  };

  if (step === "success") {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
      >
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

        <View style={styles.successWrap}>
          <View
            style={[styles.successIcon, { backgroundColor: `${theme.primary}18` }]}
          >
            <Ionicons
              name="checkmark-circle"
              size={40}
              color={theme.primary}
            />
          </View>
          <Text style={[styles.successTitle, { color: theme.onSurface }]}>
            Account scheduled for deletion
          </Text>
          <Text style={[styles.successText, { color: theme.onSurfaceVariant }]}>
            You have been signed out. A confirmation email is on its way.
            {deadlineLabel
              ? ` You can contact support to recover your account until ${deadlineLabel}.`
              : " You can contact support within 30 days to recover your account."}
          </Text>

          <Pressable
            onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
            style={({ pressed }) => [
              styles.supportLink,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Ionicons
              name="mail-outline"
              size={16}
              color={theme.onSurfaceVariant}
            />
            <Text
              style={[styles.supportLinkText, { color: theme.onSurfaceVariant }]}
            >
              {SUPPORT_EMAIL}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => goToLogin(router)}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.primary,
                opacity: pressed ? 0.85 : 1,
                marginTop: 26,
                alignSelf: "stretch",
              },
            ]}
          >
            <Text style={[styles.primaryButtonText, { color: theme.buttonText }]}>
              Back to sign in
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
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
        <Pressable onPress={goBack} style={styles.backButton} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={theme.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
          Delete account
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {step === "form" ? (
            <>
              <View
                style={[
                  styles.introCard,
                  { backgroundColor: theme.surface, borderColor: theme.outline },
                ]}
              >
                <View
                  style={[
                    styles.introIcon,
                    { backgroundColor: `${DESTRUCTIVE}14` },
                  ]}
                >
                  <Ionicons
                    name="warning-outline"
                    size={28}
                    color={DESTRUCTIVE}
                  />
                </View>
                <Text style={[styles.introTitle, { color: theme.onSurface }]}>
                  This can&apos;t be undone
                </Text>
                <Text style={[styles.introText, { color: theme.onSurfaceVariant }]}>
                  Deleting your account removes your profile, TikTok
                  connection, voice clones, custom sounds and preferences.
                  After 30 days it becomes permanent.
                </Text>
              </View>

              {isPaid ? (
                <View
                  style={[
                    styles.warningCard,
                    { borderColor: `${WARNING}45`, backgroundColor: `${WARNING}12` },
                  ]}
                >
                  <Ionicons
                    name="alert-circle-outline"
                    size={19}
                    color={WARNING}
                  />
                  <View style={styles.warningBody}>
                    <Text style={[styles.warningText, { color: theme.onSurface }]}>
                      Deleting your account does not cancel your subscription.
                    </Text>
                    <Pressable onPress={openManageSubscription} hitSlop={6}>
                      <Text style={[styles.warningLink, { color: theme.primary }]}>
                        Manage subscription
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}

              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: theme.surface, borderColor: theme.outline },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.onSurface }]}>
                  What gets deleted
                </Text>
                {DELETED_ITEMS.map((item) => (
                  <View key={item} style={styles.listRow}>
                    <Ionicons
                      name="close-circle-outline"
                      size={17}
                      color={DESTRUCTIVE}
                    />
                    <Text
                      style={[styles.listText, { color: theme.onSurfaceVariant }]}
                    >
                      {item}
                    </Text>
                  </View>
                ))}
              </View>

              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: theme.surface, borderColor: theme.outline },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.onSurface }]}>
                  What we keep
                </Text>
                {KEPT_ITEMS.map((item) => (
                  <View key={item} style={styles.listRow}>
                    <Ionicons
                      name="information-circle-outline"
                      size={17}
                      color={theme.onSurfaceVariant}
                    />
                    <Text
                      style={[styles.listText, { color: theme.onSurfaceVariant }]}
                    >
                      {item}
                    </Text>
                  </View>
                ))}
              </View>

              <Pressable
                onPress={() => setReasonSheetOpen(true)}
                style={({ pressed }) => [
                  styles.reasonRow,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.outline,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <View style={styles.reasonLeft}>
                  <Ionicons
                    name="chatbubble-ellipses-outline"
                    size={18}
                    color={theme.onSurfaceVariant}
                  />
                  <Text style={[styles.reasonLabel, { color: theme.onSurface }]}>
                    Reason for leaving
                  </Text>
                </View>
                <View style={styles.reasonRight}>
                  <Text
                    style={[
                      styles.reasonValue,
                      { color: theme.onSurfaceVariant },
                    ]}
                    numberOfLines={1}
                  >
                    {selectedReason ?? "Optional"}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={17}
                    color={theme.onSurfaceVariant}
                  />
                </View>
              </Pressable>

              <View
                style={[
                  styles.feedbackWrap,
                  {
                    backgroundColor: theme.surfaceVariant,
                    borderColor: theme.outline,
                  },
                ]}
              >
                <TextInput
                  value={feedback}
                  onChangeText={(value) => setFeedback(value.slice(0, 500))}
                  placeholder="Anything we could have done better? (optional)"
                  placeholderTextColor={theme.onSurfaceVariant}
                  multiline
                  textAlignVertical="top"
                  style={[styles.feedbackInput, { color: theme.onSurface }]}
                />
                <Text
                  style={[styles.charCount, { color: theme.onSurfaceVariant }]}
                >
                  {feedback.length}/500
                </Text>
              </View>

              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: theme.surface, borderColor: theme.outline },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.onSurface }]}>
                  Confirm deletion
                </Text>
                <Text
                  style={[styles.confirmHint, { color: theme.onSurfaceVariant }]}
                >
                  Type{" "}
                  <Text style={{ color: theme.onSurface, fontWeight: "700" }}>
                    {CONFIRM_WORD}
                  </Text>{" "}
                  to continue. We&apos;ll email a 6-digit code to verify it&apos;s
                  you.
                </Text>
                <TextInput
                  value={confirmText}
                  onChangeText={setConfirmText}
                  placeholder={CONFIRM_WORD}
                  placeholderTextColor={theme.onSurfaceVariant}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  style={[
                    styles.confirmInput,
                    {
                      backgroundColor: theme.surfaceVariant,
                      borderColor: canContinue ? DESTRUCTIVE : theme.outline,
                      color: theme.onSurface,
                    },
                  ]}
                />
              </View>

              {error ? (
                <View
                  style={[
                    styles.errorBanner,
                    { backgroundColor: "#EF444412", borderColor: "#EF444430" },
                  ]}
                >
                  <Ionicons
                    name="alert-circle-outline"
                    size={17}
                    color="#EF4444"
                  />
                  <Text style={[styles.errorText, { color: theme.onSurface }]}>
                    {error}
                  </Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => void sendCode()}
                disabled={!canContinue || isSending}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: DESTRUCTIVE,
                    opacity: !canContinue || isSending ? 0.5 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                {isSending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.primaryButtonText}>Continue</Text>
                    <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
                  </>
                )}
              </Pressable>

              <Pressable
                onPress={() => (router.canGoBack() ? router.back() : router.replace("/settings"))}
                style={styles.textButton}
              >
                <Text
                  style={[styles.textButtonText, { color: theme.onSurfaceVariant }]}
                >
                  Keep my account
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <View
                style={[
                  styles.introCard,
                  { backgroundColor: theme.surface, borderColor: theme.outline },
                ]}
              >
                <View
                  style={[
                    styles.introIcon,
                    { backgroundColor: `${theme.primary}14` },
                  ]}
                >
                  <Ionicons
                    name="mail-unread-outline"
                    size={28}
                    color={theme.primary}
                  />
                </View>
                <Text style={[styles.introTitle, { color: theme.onSurface }]}>
                  Check your email
                </Text>
                <Text style={[styles.introText, { color: theme.onSurfaceVariant }]}>
                  Enter the 6-digit code we sent to{" "}
                  <Text style={{ color: theme.onSurface, fontWeight: "600" }}>
                    {codeSentTo ?? "your email"}
                  </Text>
                  . It expires in 15 minutes.
                </Text>
              </View>

              <TextInput
                value={normalizedCode}
                onChangeText={(value) => setCode(value.replace(/\D/g, ""))}
                placeholder="000000"
                placeholderTextColor={theme.onSurfaceVariant}
                keyboardType="number-pad"
                maxLength={6}
                autoFocus
                style={[
                  styles.codeInput,
                  {
                    backgroundColor: theme.surfaceVariant,
                    borderColor: theme.outline,
                    color: theme.onSurface,
                  },
                ]}
              />

              {error ? (
                <View
                  style={[
                    styles.errorBanner,
                    { backgroundColor: "#EF444412", borderColor: "#EF444430" },
                  ]}
                >
                  <Ionicons
                    name="alert-circle-outline"
                    size={17}
                    color="#EF4444"
                  />
                  <Text style={[styles.errorText, { color: theme.onSurface }]}>
                    {error}
                  </Text>
                </View>
              ) : null}

              <Pressable
                onPress={confirmDeletion}
                disabled={normalizedCode.length !== 6 || isDeleting}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: DESTRUCTIVE,
                    opacity:
                      normalizedCode.length !== 6 || isDeleting
                        ? 0.5
                        : pressed
                          ? 0.85
                          : 1,
                  },
                ]}
              >
                {isDeleting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="trash-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.primaryButtonText}>
                      Delete my account
                    </Text>
                  </>
                )}
              </Pressable>

              <View style={styles.resendRow}>
                <Text
                  style={[styles.resendText, { color: theme.onSurfaceVariant }]}
                >
                  Didn&apos;t get the code?
                </Text>
                <Pressable
                  onPress={() => void sendCode(true)}
                  disabled={resendIn > 0 || isSending}
                  hitSlop={6}
                >
                  <Text
                    style={[
                      styles.resendButtonText,
                      {
                        color:
                          resendIn > 0
                            ? theme.onSurfaceVariant
                            : theme.primary,
                      },
                    ]}
                  >
                    {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => {
                  setStep("form");
                  setError(null);
                }}
                style={styles.textButton}
              >
                <Text
                  style={[styles.textButtonText, { color: theme.onSurfaceVariant }]}
                >
                  Back
                </Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <BottomSheet
        visible={reasonSheetOpen}
        title="Reason for leaving"
        icon="chatbubble-ellipses-outline"
        onClose={() => setReasonSheetOpen(false)}
      >
        <Text style={[styles.sheetIntro, { color: theme.onSurfaceVariant }]}>
          This is optional and helps us improve EchoStream.
        </Text>
        <View style={styles.sheetOptions}>
          {REASONS.map((item) => {
            const selected = reason === item.value;
            return (
              <Pressable
                key={item.value}
                onPress={() => {
                  setReason(item.value);
                  setReasonSheetOpen(false);
                }}
                style={({ pressed }) => [
                  styles.sheetOption,
                  {
                    backgroundColor: selected ? theme.surface : "transparent",
                    borderColor: selected ? theme.primary : theme.outline,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.radio,
                    {
                      borderColor: selected ? theme.primary : theme.outline,
                    },
                  ]}
                >
                  {selected ? (
                    <View
                      style={[
                        styles.radioDot,
                        { backgroundColor: theme.primary },
                      ]}
                    />
                  ) : null}
                </View>
                <Text style={[styles.sheetOptionText, { color: theme.onSurface }]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  topGlow: {
    position: "absolute",
    top: -80,
    alignSelf: "center",
    width: "130%",
    height: 380,
    borderRadius: 400,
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
  headerSpacer: { width: 42 },
  content: {
    padding: 18,
    paddingBottom: 44,
    gap: 14,
  },
  introCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    alignItems: "center",
  },
  introIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  introTitle: {
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  introText: {
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 7,
    maxWidth: 330,
  },
  warningCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
  },
  warningBody: { flex: 1, gap: 5 },
  warningText: { fontSize: 12, lineHeight: 17, fontWeight: "600" },
  warningLink: { fontSize: 12, fontWeight: "700" },
  sectionCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { fontSize: 14.5, fontWeight: "700", marginBottom: 2 },
  listRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },
  listText: { flex: 1, fontSize: 12, lineHeight: 17 },
  reasonRow: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  reasonLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    flexShrink: 1,
  },
  reasonLabel: { fontSize: 13.5, fontWeight: "600" },
  reasonRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
  },
  reasonValue: { fontSize: 12, maxWidth: 150 },
  feedbackWrap: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    minHeight: 104,
  },
  feedbackInput: {
    flex: 1,
    minHeight: 64,
    fontSize: 13,
    lineHeight: 19,
    padding: 0,
  },
  charCount: {
    alignSelf: "flex-end",
    fontSize: 10.5,
    marginTop: 6,
  },
  confirmHint: { fontSize: 12, lineHeight: 18 },
  confirmInput: {
    minHeight: 50,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 3,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  primaryButton: {
    minHeight: 52,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  textButton: {
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  textButtonText: { fontSize: 12.5, fontWeight: "600" },
  codeInput: {
    minHeight: 60,
    borderRadius: 14,
    borderWidth: 1,
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: 10,
    textAlign: "center",
  },
  resendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 2,
  },
  resendText: { fontSize: 12 },
  resendButtonText: { fontSize: 12, fontWeight: "700" },
  sheetIntro: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  sheetOptions: { gap: 10 },
  sheetOption: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  sheetOptionText: { fontSize: 13.5, fontWeight: "600" },
  successWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  successIcon: {
    width: 78,
    height: 78,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  successTitle: {
    fontSize: 19,
    fontWeight: "700",
    textAlign: "center",
  },
  successText: {
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 8,
    maxWidth: 320,
  },
  supportLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 14,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  supportLinkText: { fontSize: 12, fontWeight: "600" },
});
