import type { Theme } from "@/constants/theme";
import { useAppTheme } from "@/hooks/use-theme-color";
import { useAuthStore } from "@/store/auth.store";
import { reportError, reportInfo } from "@/store/error.store";
import { useUserStore } from "@/store/user.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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

type Step = "idle" | "otp" | "password" | "success";

const DANGER = "#FF5C5C";

export default function ChangePasswordScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  const user = useUserStore((state) => state.user);
  const forgotPassword = useAuthStore((state) => state.forgotPassword);
  const resetPassword = useAuthStore((state) => state.resetPassword);

  const accountEmail = user?.email?.trim() ?? "";

  const [step, setStep] = useState<Step>("idle");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedOtp = useMemo(
    () => otp.replace(/\D/g, "").slice(0, 6),
    [otp],
  );

  const canContinue = normalizedOtp.length === 6 && !isSending;
  const canSubmit =
    newPassword.length >= 8 &&
    newPassword === confirmNewPassword &&
    !isUpdating;

  const resetInputs = () => {
    setOtp("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
  };

  const sendCode = async (isResend = false) => {
    if (isSending) return;
    if (!isResend && step !== "idle") return;

    if (!accountEmail) {
      setError("We couldn't find an email address for this account.");
      return;
    }

    setError(null);
    setIsSending(true);

    try {
      await forgotPassword(accountEmail);
      resetInputs();
      setStep("otp");
      reportInfo(`Verification code sent to ${accountEmail}.`);
    } catch (err) {
      setError("Unable to send the verification code. Please try again.");
      reportError(err, "Unable to send the verification code.");
    } finally {
      setIsSending(false);
    }
  };

  const continueToPassword = () => {
    if (!canContinue) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    setError(null);
    setStep("password");
  };

  const submitPassword = async () => {
    if (isUpdating) return;

    if (newPassword.length < 8) {
      setError("Your new password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError("The two passwords don't match.");
      return;
    }
    if (normalizedOtp.length !== 6) {
      setError("Your verification code has expired. Send a new one.");
      return;
    }

    setError(null);
    setIsUpdating(true);

    try {
      await resetPassword(normalizedOtp, accountEmail, newPassword);
      resetInputs();
      setStep("success");
      reportInfo("Your password has been updated.");
    } catch (err) {
      setError("Unable to update your password. Check the code and try again.");
      reportError(err, "Unable to update your password.");
    } finally {
      setIsUpdating(false);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/settings");
  };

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
          Change password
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
                name="shield-checkmark-outline"
                size={26}
                color={theme.primary}
              />
            </View>
            <Text style={[styles.introTitle, { color: theme.onSurface }]}>
              Keep your account secure
            </Text>
            <Text
              style={[styles.introText, { color: theme.onSurfaceVariant }]}
            >
              We&apos;ll email a 6-digit verification code to{" "}
              <Text style={{ color: theme.onSurface, fontWeight: "600" }}>
                {accountEmail || "your account email"}
              </Text>
              . Enter it below to choose a new password.
            </Text>
          </View>

          {step !== "success" ? (
            <View style={styles.stepRow}>
              <StepPill
                active={step === "otp"}
                done={step === "password"}
                label="Verify email"
                theme={theme}
              />
              <View
                style={[styles.stepLine, { backgroundColor: theme.outline }]}
              />
              <StepPill
                active={step === "password"}
                done={false}
                label="New password"
                theme={theme}
              />
            </View>
          ) : null}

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

          {step === "idle" ? (
            <Pressable
              onPress={() => void sendCode()}
              disabled={isSending || !accountEmail}
              style={({ pressed }) => [
                styles.primaryButton,
                {
                  backgroundColor: theme.primary,
                  opacity:
                    isSending || !accountEmail ? 0.55 : pressed ? 0.85 : 1,
                },
              ]}
            >
              {isSending ? (
                <ActivityIndicator color={theme.buttonText} />
              ) : (
                <Ionicons
                  name="mail-outline"
                  size={19}
                  color={theme.buttonText}
                />
              )}
              <Text
                style={[styles.primaryButtonText, { color: theme.buttonText }]}
              >
                {isSending ? "Sending code…" : "Send verification code"}
              </Text>
            </Pressable>
          ) : null}

          {step === "otp" ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.outline },
              ]}
            >
              <Text style={[styles.cardTitle, { color: theme.onSurface }]}>
                Enter your code
              </Text>
              <Text
                style={[styles.cardText, { color: theme.onSurfaceVariant }]}
              >
                Sent to {accountEmail || "your email"}. The code expires after a
                short time.
              </Text>

              <View
                style={[
                  styles.inputRow,
                  {
                    backgroundColor: theme.surfaceVariant,
                    borderColor: error ? DANGER : theme.outline,
                  },
                ]}
              >
                <Ionicons
                  name="keypad-outline"
                  size={18}
                  color={theme.onSurfaceVariant}
                />
                <TextInput
                  value={otp}
                  onChangeText={(value) => {
                    setOtp(value.replace(/\D/g, "").slice(0, 6));
                    if (error) setError(null);
                  }}
                  placeholder="000000"
                  placeholderTextColor={theme.onSurfaceVariant}
                  keyboardType="number-pad"
                  maxLength={6}
                  textContentType="oneTimeCode"
                  autoComplete="sms-otp"
                  returnKeyType="done"
                  onSubmitEditing={continueToPassword}
                  style={[
                    styles.input,
                    styles.codeInput,
                    { color: theme.onSurface },
                  ]}
                />
              </View>

              <Pressable
                onPress={continueToPassword}
                disabled={!canContinue}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: canContinue ? (pressed ? 0.85 : 1) : 0.5,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.buttonText },
                  ]}
                >
                  Continue
                </Text>
                <Ionicons
                  name="arrow-forward"
                  size={17}
                  color={theme.buttonText}
                />
              </Pressable>

              <Pressable
                onPress={() => void sendCode(true)}
                disabled={isSending}
                style={styles.textButton}
              >
                <Text
                  style={[styles.textButtonText, { color: theme.primary }]}
                >
                  {isSending ? "Sending…" : "Resend code"}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {step === "password" ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.outline },
              ]}
            >
              <Text style={[styles.cardTitle, { color: theme.onSurface }]}>
                Choose a new password
              </Text>
              <Text
                style={[styles.cardText, { color: theme.onSurfaceVariant }]}
              >
                Use at least 8 characters. Avoid reusing a password from another
                service.
              </Text>

              <PasswordField
                value={newPassword}
                onChangeText={(value) => {
                  setNewPassword(value);
                  if (error) setError(null);
                }}
                placeholder="New password"
                visible={showNewPassword}
                onToggle={() => setShowNewPassword((value) => !value)}
                theme={theme}
              />

              <PasswordField
                value={confirmNewPassword}
                onChangeText={(value) => {
                  setConfirmNewPassword(value);
                  if (error) setError(null);
                }}
                placeholder="Confirm new password"
                visible={showConfirmNewPassword}
                onToggle={() =>
                  setShowConfirmNewPassword((value) => !value)
                }
                theme={theme}
                returnKeyType="done"
                onSubmitEditing={() => void submitPassword()}
              />

              <Text
                style={[
                  styles.hint,
                  {
                    color:
                      newPassword && newPassword.length < 8
                        ? DANGER
                        : theme.onSurfaceVariant,
                  },
                ]}
              >
                At least 8 characters
              </Text>

              <Pressable
                onPress={() => void submitPassword()}
                disabled={!canSubmit}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: canSubmit ? (pressed ? 0.85 : 1) : 0.5,
                  },
                ]}
              >
                {isUpdating ? (
                  <ActivityIndicator color={theme.buttonText} />
                ) : (
                  <Ionicons
                    name="checkmark"
                    size={18}
                    color={theme.buttonText}
                  />
                )}
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.buttonText },
                  ]}
                >
                  {isUpdating ? "Updating…" : "Update password"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setStep("otp");
                  setError(null);
                }}
                style={styles.textButton}
              >
                <Text
                  style={[styles.textButtonText, { color: theme.onSurfaceVariant }]}
                >
                  Use a different code
                </Text>
              </Pressable>
            </View>
          ) : null}

          {step === "success" ? (
            <View
              style={[
                styles.successCard,
                { backgroundColor: theme.surface, borderColor: theme.outline },
              ]}
            >
              <View
                style={[
                  styles.successIcon,
                  { backgroundColor: `${theme.primary}18` },
                ]}
              >
                <Ionicons name="checkmark" size={34} color={theme.primary} />
              </View>
              <Text style={[styles.successTitle, { color: theme.onSurface }]}>
                Password updated
              </Text>
              <Text
                style={[styles.successText, { color: theme.onSurfaceVariant }]}
              >
                Your new password is ready to use. You&apos;re still signed in on
                this device.
              </Text>
              <Pressable
                onPress={goBack}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.buttonText },
                  ]}
                >
                  Back to settings
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View
            style={[
              styles.securityNote,
              { backgroundColor: theme.surfaceVariant, borderColor: theme.outline },
            ]}
          >
            <Ionicons
              name="information-circle-outline"
              size={17}
              color={theme.primary}
            />
            <Text
              style={[styles.securityNoteText, { color: theme.onSurfaceVariant }]}
            >
              EchoStream will never ask for your password by email or chat. If
              you didn&apos;t request this change, contact support immediately.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function StepPill({
  active,
  done,
  label,
  theme,
}: {
  active: boolean;
  done: boolean;
  label: string;
  theme: Theme;
}) {
  return (
    <View style={styles.stepPill}>
      <View
        style={[
          styles.stepDot,
          {
            backgroundColor: active || done ? theme.primary : theme.surface,
            borderColor: active || done ? theme.primary : theme.outline,
          },
        ]}
      >
        {done ? (
          <Ionicons name="checkmark" size={10} color={theme.buttonText} />
        ) : (
          <View
            style={[
              styles.stepDotInner,
              {
                backgroundColor: active
                  ? theme.buttonText
                  : theme.onSurfaceVariant,
              },
            ]}
          />
        )}
      </View>
      <Text
        style={[
          styles.stepLabel,
          {
            color: active ? theme.onSurface : theme.onSurfaceVariant,
            fontWeight: active ? "700" : "500",
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

function PasswordField({
  value,
  onChangeText,
  placeholder,
  visible,
  onToggle,
  theme,
  returnKeyType,
  onSubmitEditing,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  visible: boolean;
  onToggle: () => void;
  theme: Theme;
  returnKeyType?: "done" | "next";
  onSubmitEditing?: () => void;
}) {
  return (
    <View
      style={[
        styles.inputRow,
        { backgroundColor: theme.surfaceVariant, borderColor: theme.outline },
      ]}
    >
      <Ionicons
        name="lock-closed-outline"
        size={18}
        color={theme.onSurfaceVariant}
      />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.onSurfaceVariant}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType={returnKeyType ?? "next"}
        onSubmitEditing={onSubmitEditing}
        style={[styles.input, { color: theme.onSurface }]}
      />
      <Pressable onPress={onToggle} hitSlop={8}>
        <Ionicons
          name={visible ? "eye-outline" : "eye-off-outline"}
          size={18}
          color={theme.onSurfaceVariant}
        />
      </Pressable>
    </View>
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
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  stepPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stepDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotInner: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  stepLabel: {
    fontSize: 11,
  },
  stepLine: {
    width: 26,
    height: StyleSheet.hairlineWidth,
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
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  cardText: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
    marginBottom: 14,
  },
  inputRow: {
    minHeight: 52,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    fontSize: 14,
    padding: 0,
  },
  codeInput: {
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: 6,
    textAlign: "center",
  },
  hint: {
    fontSize: 11.5,
    marginBottom: 14,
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
    fontSize: 14,
    fontWeight: "700",
  },
  textButton: {
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  textButtonText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  successCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 22,
    alignItems: "center",
  },
  successIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  successTitle: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  successText: {
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 7,
    marginBottom: 18,
    maxWidth: 300,
  },
  securityNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  securityNoteText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
  },
});
