import { useAppTheme } from "@/hooks/use-theme-color";
import { ApiError, register } from "@/lib/api";
import { useAuthStore } from "@/store/auth.store";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  Platform,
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
  FadeOutUp,
  interpolateColor,
  Layout,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  ZoomIn,
  ZoomOut,
} from "react-native-reanimated";
import AuthShell, { useAuthKeyboardScroll } from "./AuthShell";
import * as AppleAuthentication from "expo-apple-authentication";
import { GoogleSignin } from "@react-native-google-signin/google-signin";

const SPRING = { damping: 16, stiffness: 180, mass: 0.9 };
type AuthTab = "login" | "register";

export default function LoginScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const scrollToInput = useAuthKeyboardScroll();
  const nameRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const login = useAuthStore((state) => state.login);
  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);
  const loginWithApple = useAuthStore((state) => state.loginWithApple);
  const { t } = useTranslation();
  const isLoading = useAuthStore((state) => state.isLoading);
  const [activeTab, setActiveTab] = useState<AuthTab>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  // Persisted by default: unticking is the explicit "sign me out when the app
  // closes" opt-in.
  const [rememberMe, setRememberMe] = useState(true);
  const [switcherWidth, setSwitcherWidth] = useState(0);
  const [isRegistering, setIsRegistering] = useState(false);
  const isLogin = activeTab === "login";
  const isSubmitting = isLoading || isRegistering;

  const isDeletedAccountError = (error: unknown) =>
    error instanceof ApiError &&
    error.status === 403 &&
    /deleted/i.test(error.detail);

  const showRecoveryPrompt = () => {
    const accountEmail = email.trim();
    const mailto = `mailto:support@echostreams.app?subject=${encodeURIComponent(
      "Account recovery request",
    )}&body=${encodeURIComponent(
      `Hi EchoStream team,\n\nI'd like to recover my deleted EchoStream account.\n\nAccount email: ${
        accountEmail || "(add the email you signed up with)"
      }\n\n`,
    )}`;

    Alert.alert(
      "Account deleted",
      "This account has been deleted. To recover it, email support@echostreams.app within 30 days of deletion.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Email support",
          onPress: () => {
            Linking.openURL(mailto).catch(() => {
              Alert.alert(
                "Email unavailable",
                "No email app is configured on this device. You can reach us at support@echostreams.app.",
              );
            });
          },
        },
      ],
    );
  };

  const tabProgress = useSharedValue(0);
  useEffect(() => {
    tabProgress.value = withSpring(isLogin ? 0 : 1, SPRING);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLogin]);
  const indicatorStyle = useAnimatedStyle(() => {
    const w = switcherWidth > 0 ? (switcherWidth - 8) / 2 : 0;
    return { width: w, transform: [{ translateX: tabProgress.value * w }] };
  });
  const loginTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(tabProgress.value, [0, 1], [theme.buttonText, theme.onSurfaceVariant]),
  }));
  const registerTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(tabProgress.value, [0, 1], [theme.onSurfaceVariant, theme.buttonText]),
  }));
  const ctaScale = useSharedValue(1);
  const ctaAnimStyle = useAnimatedStyle(() => ({ transform: [{ scale: ctaScale.value }] }));
  const glowPulse = useSharedValue(0);
  useEffect(() => {
    glowPulse.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.ease) }), -1, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const glowStyle = useAnimatedStyle(() => ({ shadowOpacity: 0.22 + glowPulse.value * 0.28 }));

  async function handleGoogleSignIn() {
    try {
      await GoogleSignin.hasPlayServices();
      const userInfo = await GoogleSignin.signIn();
      const idToken = userInfo.data?.idToken;
      if (!idToken) throw new Error("No idToken returned from Google");
      await loginWithGoogle(idToken);
      router.replace("/(dashboard)");
    } catch (error: any) {
      if (error.code === "SIGN_IN_CANCELLED") return;
      if (isDeletedAccountError(error)) {
        showRecoveryPrompt();
        return;
      }
      reportError(error, "Unable to log in. Please try again.", "google.signIn");
    }
  }

  async function handleAppleSignIn() {
    try {
      const available = await AppleAuthentication.isAvailableAsync();
      if (!available) {
        throw new Error("Sign in with Apple is not available on this device.");
      }

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      if (!credential.identityToken) {
        throw new Error("Apple did not return an identity token.");
      }

      await loginWithApple({
        identity_token: credential.identityToken,
        // Apple only returns the name on the first authorization.
        first_name: credential.fullName?.givenName ?? null,
        last_name: credential.fullName?.familyName ?? null,
        authorization_code: credential.authorizationCode ?? null,
      });
      router.replace("/(dashboard)");
    } catch (error: any) {
      if (error?.code === "ERR_REQUEST_CANCELED") return;
      if (isDeletedAccountError(error)) {
        showRecoveryPrompt();
        return;
      }
      reportError(error, "Unable to sign in with Apple. Please try again.", "apple.signIn");
    }
  }

  const handleLogin = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) return reportError("Please enter your email and password.", undefined, "login");
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) return reportError("Please enter a valid email address.", undefined, "login");
    try {
      await login(normalizedEmail, password, rememberMe);
      router.replace("/(dashboard)");
    } catch (error) {
      if (isDeletedAccountError(error)) {
        showRecoveryPrompt();
        return;
      }
      reportError(error, t("auth.errors.loginFailed"), "login");
    }
  };

  const handleRegister = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) return reportError(t("auth.errors.nameRequired"), undefined, "register");
    if (!normalizedEmail || !password || !confirmPassword) return reportError(t("auth.errors.fieldsRequired"), undefined, "register");
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) return reportError(t("auth.errors.invalidEmail"), undefined, "register");
    if (password.length < 8) return reportError(t("auth.errors.passwordLength"), undefined, "register");
    if (password !== confirmPassword) return reportError(t("auth.errors.passwordMismatch"), undefined, "register");
    try {
      setIsRegistering(true);
      await register(parts[0], parts.slice(1).join(" "), normalizedEmail, password);
      router.push({ pathname: "/verify-otp", params: { email: normalizedEmail, flow: "signup" } });
    } catch (error) {
      reportError(error, t("auth.errors.registerFailed"), "register");
    } finally {
      setIsRegistering(false);
    }
  };

  const handleSubmit = () => {
    if (isSubmitting) return;
    if (isLogin) void handleLogin();
    else void handleRegister();
  };

  return (
    <AuthShell aboveSheet={<Animated.View entering={FadeInDown.duration(600).easing(Easing.out(Easing.cubic))} style={styles.headerSection}>
      <Text style={[styles.headerTitle, { color: theme.onSurface }]}>{t("auth.setupTitle")}</Text>
      <Text style={[styles.headerSubtitle, { color: theme.onSurfaceVariant }]}>{t("auth.setupSubtitle")}</Text>
    </Animated.View>}>
      <Animated.View entering={FadeInDown.duration(500).delay(160)} onLayout={(e) => setSwitcherWidth(e.nativeEvent.layout.width)} style={[styles.tabSwitcher, { backgroundColor: theme.surfaceVariant }]}>
        <Animated.View pointerEvents="none" style={[styles.tabIndicator, { backgroundColor: theme.primary }, indicatorStyle]} />
        <Pressable style={styles.tabButton} onPress={() => setActiveTab("login")}><Animated.Text style={[styles.tabButtonText, loginTextStyle]}>{t("auth.login")}</Animated.Text></Pressable>
        <Pressable style={styles.tabButton} onPress={() => setActiveTab("register")}><Animated.Text style={[styles.tabButtonText, registerTextStyle]}>{t("auth.register")}</Animated.Text></Pressable>
      </Animated.View>

      <Animated.View layout={Layout.springify().damping(18)} style={styles.form}>
        {!isLogin && <Animated.View entering={FadeInDown.duration(400).springify().damping(16)} exiting={FadeOutUp.duration(220)} layout={Layout.springify()} style={[styles.inputRow, { borderColor: theme.outline, backgroundColor: theme.surfaceVariant }]}>
          <Ionicons name="person-outline" size={18} color={theme.onSurfaceVariant} />
          <TextInput placeholder={t("auth.fullName")} ref={nameRef} onFocus={() => scrollToInput(nameRef.current)} placeholderTextColor={theme.onSurfaceVariant} value={name} onChangeText={setName} autoCapitalize="words" style={[styles.input, { color: theme.onSurface }]} />
        </Animated.View>}
        <Animated.View entering={FadeInDown.duration(500).delay(200)} layout={Layout.springify()} style={[styles.inputRow, { borderColor: theme.outline, backgroundColor: theme.surfaceVariant }]}>
          <Ionicons name="mail-outline" size={18} color={theme.onSurfaceVariant} />
          <TextInput placeholder={t("auth.email")} ref={emailRef} onFocus={() => scrollToInput(emailRef.current)} placeholderTextColor={theme.onSurfaceVariant} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} style={[styles.input, { color: theme.onSurface }]} />
        </Animated.View>
        <Animated.View entering={FadeInDown.duration(500).delay(260)} layout={Layout.springify()} style={[styles.inputRow, { borderColor: theme.outline, backgroundColor: theme.surfaceVariant }]}>
          <Ionicons name="lock-closed-outline" size={18} color={theme.onSurfaceVariant} />
          <TextInput placeholder={t("auth.password")} ref={passwordRef} onFocus={() => scrollToInput(passwordRef.current)} placeholderTextColor={theme.onSurfaceVariant} value={password} onChangeText={setPassword} secureTextEntry={!showPassword} style={[styles.input, { color: theme.onSurface }]} />
          <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}><Ionicons name={showPassword ? "eye-outline" : "eye-off-outline"} size={18} color={theme.onSurfaceVariant} /></Pressable>
        </Animated.View>
        {!isLogin && <Animated.View entering={FadeInDown.duration(400).delay(60).springify().damping(16)} exiting={FadeOutUp.duration(220)} layout={Layout.springify()} style={[styles.inputRow, { borderColor: theme.outline, backgroundColor: theme.surfaceVariant }]}>
          <Ionicons name="lock-closed-outline" size={18} color={theme.onSurfaceVariant} />
          <TextInput placeholder={t("auth.confirmPassword")} ref={confirmRef} onFocus={() => scrollToInput(confirmRef.current)} placeholderTextColor={theme.onSurfaceVariant} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={!showConfirmPassword} style={[styles.input, { color: theme.onSurface }]} />
          <Pressable onPress={() => setShowConfirmPassword((v) => !v)} hitSlop={8}><Ionicons name={showConfirmPassword ? "eye-outline" : "eye-off-outline"} size={18} color={theme.onSurfaceVariant} /></Pressable>
        </Animated.View>}
        {isLogin && <Animated.View entering={FadeIn.duration(400).delay(320)} exiting={FadeOutUp.duration(180)} layout={Layout.springify()} style={styles.optionsRow}>
          <Pressable style={styles.rememberMe} onPress={() => setRememberMe((v) => !v)} hitSlop={8}>
            <View style={[styles.checkbox, { borderColor: theme.onSurfaceVariant }, rememberMe && { backgroundColor: theme.primary, borderColor: theme.primary }]}>{rememberMe && <Animated.View entering={ZoomIn.springify().damping(12)} exiting={ZoomOut.duration(120)}><Ionicons name="checkmark" size={12} color={theme.buttonText} /></Animated.View>}</View>
            <Text style={[styles.rememberMeText, { color: theme.onSurfaceVariant }]}>{t("auth.rememberMe")}</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/forgot-password")}><Text style={[styles.forgotPassword, { color: theme.primaryDim }]}>{t("auth.forgotPassword")}</Text></Pressable>
        </Animated.View>}
      </Animated.View>

      <Animated.View layout={Layout.springify().damping(18)} style={styles.bottomSection}>
        <Animated.View entering={FadeInUp.duration(500).delay(340)} style={[styles.buttonWrapper, { shadowColor: theme.primary }, glowStyle]}>
          <Pressable onPress={handleSubmit} disabled={isSubmitting} onPressIn={() => (ctaScale.value = withSpring(0.96, SPRING))} onPressOut={() => (ctaScale.value = withSpring(1, SPRING))}>
            <Animated.View style={[styles.button, { backgroundColor: theme.primary, opacity: isSubmitting ? 0.65 : 1 }, ctaAnimStyle]}>
              <Text style={[styles.buttonText, { color: theme.buttonText }]}>{isSubmitting ? <ActivityIndicator color={theme.onSurface} /> : isLogin ? t("auth.login") : t("auth.createAccount")}</Text>
            </Animated.View>
          </Pressable>
        </Animated.View>
        <Animated.View entering={FadeIn.duration(400).delay(420)} style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: theme.outline }]} />
          <Text style={[styles.dividerText, { color: theme.onSurfaceVariant }]}>{t("auth.orWith", { mode: isLogin ? t("auth.loginLower") : t("auth.signupLower") })}</Text>
          <View style={[styles.dividerLine, { backgroundColor: theme.outline }]} />
        </Animated.View>
        <View style={styles.socialRow}>
          <Animated.View entering={FadeInUp.duration(450).delay(480)} style={{ flex: 1 }}>
            <Pressable onPress={handleGoogleSignIn} disabled={isSubmitting} style={[styles.socialButton, { borderColor: theme.outline, backgroundColor: theme.surfaceVariant }]}>
              <Ionicons name="logo-google" size={18} color="#EA4335" /><Text style={[styles.socialButtonText, { color: theme.onSurface }]}>Google</Text>
            </Pressable>
          </Animated.View>
          {/* Apple sign-in is iOS-only and only becomes active once
              `POST /auth/apple` exists (blocked on the Apple Developer
              Program). Never render it on Android: there is no flow behind
              it, so the button would be a dead end. */}
          {Platform.OS === "ios" && (
            <Animated.View entering={FadeInUp.duration(450).delay(540)} style={{ flex: 1 }}>
              <Pressable
                onPress={handleAppleSignIn}
                disabled={isSubmitting}
                style={[styles.socialButton, { borderColor: theme.outline, backgroundColor: theme.surfaceVariant, opacity: isSubmitting ? 0.6 : 1 }]}
              >
                <Ionicons name="logo-apple" size={20} color={theme.onSurface} /><Text style={[styles.socialButtonText, { color: theme.onSurface }]}>Apple</Text>
              </Pressable>
            </Animated.View>
          )}
        </View>
      </Animated.View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  headerSection: { paddingHorizontal: 24, paddingBottom: 24 },
  headerTitle: { fontSize: 28, fontWeight: "700", letterSpacing: -0.6, marginBottom: 8 },
  headerSubtitle: { fontSize: 14, fontWeight: "400", opacity: 0.9 },
  tabSwitcher: { flexDirection: "row", borderRadius: 9999, padding: 4, marginBottom: 20, overflow: "hidden" },
  tabIndicator: { position: "absolute", top: 4, left: 4, bottom: 4, borderRadius: 9999, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 6, elevation: 3 },
  tabButton: { flex: 1, paddingVertical: 10, borderRadius: 9999, alignItems: "center", zIndex: 1 },
  tabButtonText: { fontSize: 14, fontWeight: "600" },
  form: { gap: 12 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderRadius: 12 },
  input: { flex: 1, fontSize: 14, padding: 0 },
  optionsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  rememberMe: { flexDirection: "row", alignItems: "center", gap: 8 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  rememberMeText: { fontSize: 13 },
  forgotPassword: { fontSize: 13, fontWeight: "600" },
  bottomSection: { width: "100%", alignItems: "center", marginTop: 24 },
  buttonWrapper: { width: "100%", borderRadius: 9999, shadowOffset: { width: 0, height: 10 }, shadowRadius: 20, elevation: 10 },
  button: { paddingVertical: 16, borderRadius: 9999, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 16, fontWeight: "700", letterSpacing: -0.2 },
  dividerRow: { flexDirection: "row", alignItems: "center", width: "100%", marginTop: 20, marginBottom: 16, gap: 10 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, opacity: 0.6 },
  dividerText: { fontSize: 12, fontWeight: "500" },
  socialRow: { flexDirection: "row", width: "100%", gap: 12, marginBottom: 8 },
  socialButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 13, borderRadius: 9999, borderWidth: 1 },
  socialButtonText: { fontSize: 14, fontWeight: "600" },
});
