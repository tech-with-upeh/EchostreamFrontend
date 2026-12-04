import AuthShell, { useAuthKeyboardScroll } from "@/components/AuthShell";
import { useAppTheme } from "@/hooks/use-theme-color";
import { resendVerification, verifyEmailCode } from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";

const SPRING = { damping: 16, stiffness: 180, mass: 0.9 };
const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

export default function VerifyOtpScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const { email, flow } = useLocalSearchParams<{
    email?: string;
    flow?: "signup" | "reset";
  }>();

  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const inputRefs = useRef<(TextInput | null)[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const setSession = useAuthStore((state) => state.setSession);

  const code = digits.join("");
  const isComplete = code.length === OTP_LENGTH;

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  const handleChange = (value: string, index: number) => {
    const clean = value.replace(/[^0-9]/g, "");

    // Multi-character input (paste, or fast typing that lands >1 char at once):
    // spread the digits across boxes starting at the current index.
    if (clean.length > 1) {
      const next = [...digits];
      let lastFilledIndex = index;
      for (let i = 0; i < clean.length && index + i < OTP_LENGTH; i++) {
        next[index + i] = clean[i];
        lastFilledIndex = index + i;
      }
      setDigits(next);

      const nextEmptyIndex = lastFilledIndex + 1;
      if (nextEmptyIndex < OTP_LENGTH) {
        inputRefs.current[nextEmptyIndex]?.focus();
      } else {
        inputRefs.current[lastFilledIndex]?.blur();
      }
      return;
    }

    // Single character — original behavior.
    const next = [...digits];
    next[index] = clean.slice(-1);
    setDigits(next);
    if (clean && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (key: string, index: number) => {
    if (key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleResend = async () => {
    if (secondsLeft > 0 || resending) return;
    if (!email) {
      return reportError("Please enter a valid email address.");
    }
    setResending(true);
    try {
      const req = await resendVerification(email);
      if (req.status !== "success") {
        return reportError("Please enter a valid email address.");
      }
      // Only start the countdown once the code actually went out; a failed
      // request must leave the link tappable so it can be retried.
      setSecondsLeft(RESEND_SECONDS);
    } catch (error) {
      reportError(error);
    } finally {
      setResending(false);
    }
  };

  // --- CTA press + glow pulse ---
  const ctaScale = useSharedValue(1);
  const ctaAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ctaScale.value }],
  }));

  const glowPulse = useSharedValue(0);
  useEffect(() => {
    glowPulse.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const glowStyle = useAnimatedStyle(() => ({
    shadowOpacity: 0.22 + glowPulse.value * 0.28,
  }));

  const handleVerify = async () => {
    if (!isComplete || isLoading) return;
    if (!/^\S+@\S+\.\S+$/.test(email || ""))
      return reportError("Please enter a valid email address.");
    if (flow === "reset") {
      router.push({ pathname: "/reset-password", params: { email, code } });
    } else {
      try {
        setIsLoading(true);
        const tokens = await verifyEmailCode(email || "", code);
        if (!tokens.access_token || !tokens.refresh_token)
          throw new Error("The server returned an invalid login response.");
        // setSession, not the raw setAuthTokens helper: that one only writes
        // the tokens, leaving isAuthenticated false — so the next guarded route
        // (pricing → onboarding) bounces straight back to the splash screen.
        await setSession(tokens);
        router.replace("/pricing");
      } catch (error) {
        reportError(error, "Unable to verify your email. Please try again.");
      } finally {
        setIsLoading(false);
      }
    }
  };

  return (
    <AuthShell showBack onBack={() => router.back()}>
      <View style={styles.centered}>
        <Animated.View
          entering={ZoomIn.duration(500).delay(100).springify().damping(14)}
          style={[styles.iconCircle, { backgroundColor: theme.surfaceVariant }]}
        >
          <View style={[styles.iconBadge, { backgroundColor: theme.primary }]}>
            <Ionicons name="checkmark" size={16} color={theme.buttonText} />
          </View>
          <Ionicons
            name="key-outline"
            size={30}
            color={theme.onSurfaceVariant}
          />
        </Animated.View>

        <Animated.Text
          entering={FadeInDown.duration(500).delay(180)}
          style={[styles.title, { color: theme.onSurface }]}
        >
          Verify your account
        </Animated.Text>
        <Animated.Text
          entering={FadeInDown.duration(500).delay(230)}
          style={[styles.subtitle, { color: theme.onSurfaceVariant }]}
        >
          Enter the {OTP_LENGTH}-digit code we sent to{"\n"}
          <Text style={{ color: theme.onSurface, fontWeight: "600" }}>
            {email ?? "your email"}
          </Text>
        </Animated.Text>

        <Animated.View
          entering={FadeInUp.duration(500).delay(300)}
          style={styles.otpRow}
        >
          {digits.map((digit, index) => (
            <OtpBox
              key={index}
              value={digit}
              focused={focusedIndex === index}
              onFocus={() => setFocusedIndex(index)}
              onChangeText={(v) => handleChange(v, index)}
              onKeyPressBackspace={() => handleKeyPress("Backspace", index)}
              inputRef={(r) => (inputRefs.current[index] = r)}
              autoFocus={index === 0}
              theme={theme}
            />
          ))}
        </Animated.View>

        <Animated.View
          entering={FadeInUp.duration(500).delay(360)}
          style={[
            styles.buttonWrapper,
            { shadowColor: theme.primary },
            glowStyle,
          ]}
        >
          <Pressable
            onPress={handleVerify}
            disabled={isLoading}
            onPressIn={() => (ctaScale.value = withSpring(0.96, SPRING))}
            onPressOut={() => (ctaScale.value = withSpring(1, SPRING))}
          >
            <Animated.View
              style={[
                styles.button,
                {
                  backgroundColor: theme.primary,
                  opacity: isComplete ? 1 : 0.5,
                },
                ctaAnimStyle,
              ]}
            >
              {isLoading ? (
                <ActivityIndicator color={theme.onSurface} />
              ) : (
                <Text style={[styles.buttonText, { color: theme.buttonText }]}>
                  Verify
                </Text>
              )}
            </Animated.View>
          </Pressable>
        </Animated.View>

        <Animated.View
          entering={FadeIn.duration(400).delay(420)}
          style={styles.resendRow}
        >
          {secondsLeft > 0 ? (
            <Text
              style={[styles.resendText, { color: theme.onSurfaceVariant }]}
            >
              Resend code in{" "}
              <Text style={{ color: theme.onSurface }}>
                0:{String(secondsLeft).padStart(2, "0")}
              </Text>
            </Text>
          ) : (
            <Pressable onPress={handleResend} disabled={resending}>
              <Text
                style={[
                  styles.resendText,
                  { color: theme.primaryDim, fontWeight: "700" },
                ]}
              >
                {resending ? "Sending…" : "Resend Code"}
              </Text>
            </Pressable>
          )}
        </Animated.View>
      </View>
    </AuthShell>
  );
}

interface OtpBoxProps {
  value: string;
  focused: boolean;
  onFocus: () => void;
  onChangeText: (v: string) => void;
  onKeyPressBackspace: () => void;
  inputRef: (r: TextInput | null) => void;
  autoFocus?: boolean;
  theme: ReturnType<typeof useAppTheme>["theme"];
}

function OtpBox({
  value,
  focused,
  onFocus,
  onChangeText,
  onKeyPressBackspace,
  inputRef,
  autoFocus,
  theme,
}: OtpBoxProps) {
  const scrollToInput = useAuthKeyboardScroll();
  const localRef = useRef<TextInput | null>(null);
  const scale = useSharedValue(1);
  const boxStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  useEffect(() => {
    scale.value = withSpring(focused ? 1.06 : 1, SPRING);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);

  return (
    <Animated.View
      style={[
        styles.otpBox,
        {
          borderColor: focused ? theme.primary : theme.outline,
          backgroundColor: theme.surfaceVariant,
        },
        boxStyle,
      ]}
    >
      <TextInput
        ref={(node) => {
          localRef.current = node;
          inputRef(node);
        }}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => {
          onFocus();
          scrollToInput(localRef.current);
        }}
        onKeyPress={({ nativeEvent }) =>
          nativeEvent.key === "Backspace" && onKeyPressBackspace()
        }
        keyboardType="number-pad"
        maxLength={1}
        autoFocus={autoFocus}
        style={[styles.otpInput, { color: theme.onSurface }]}
        selectionColor={theme.primary}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    paddingTop: 12,
    paddingBottom: 8,
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  iconBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 28,
    paddingHorizontal: 12,
  },
  otpRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 28,
  },
  otpBox: {
    width: 52,
    height: 58,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  otpInput: {
    width: "100%",
    height: "100%",
    textAlign: "center",
    fontSize: 22,
    fontWeight: "700",
  },
  buttonWrapper: {
    width: "100%",
    borderRadius: 9999,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
    elevation: 10,
    marginBottom: 16,
  },
  button: {
    paddingVertical: 16,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  resendRow: {
    marginBottom: 8,
  },
  resendText: {
    fontSize: 13,
  },
});
