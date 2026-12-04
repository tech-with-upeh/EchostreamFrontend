import GamerTTSMascot from "@/components/common/Mascot";
import { useAppTheme } from "@/hooks/use-theme-color";
import { useAuthStore } from "@/store/auth.store";
import { useBiometricStore } from "@/store/biometric.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  AppState,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function BiometricGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { theme, isDark } = useAppTheme();
  const logout = useAuthStore((state) => state.logout);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isInitialized = useAuthStore((state) => state.isInitialized);

  const enabled = useBiometricStore((state) => state.enabled);
  const isLocked = useBiometricStore((state) => state.isLocked);
  const isReady = useBiometricStore((state) => state.isReady);
  const isAuthenticating = useBiometricStore(
    (state) => state.isAuthenticating,
  );
  const error = useBiometricStore((state) => state.error);
  const load = useBiometricStore((state) => state.load);
  const lock = useBiometricStore((state) => state.lock);
  const unlock = useBiometricStore((state) => state.unlock);
  const disable = useBiometricStore((state) => state.disable);
  const clearError = useBiometricStore((state) => state.clearError);

  const promptedRef = useRef(false);

  useEffect(() => {
    if (!isReady) void load();
  }, [isReady, load]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") lock();
    });
    return () => subscription.remove();
  }, [lock]);

  // Don't keep a biometric lock around after the session has ended.
  useEffect(() => {
    if (isInitialized && !isAuthenticated && enabled) {
      void disable();
    }
  }, [isInitialized, isAuthenticated, enabled, disable]);

  useEffect(() => {
    if (!enabled || !isLocked) {
      promptedRef.current = false;
      return;
    }
    if (!isReady || promptedRef.current) return;

    promptedRef.current = true;
    const timer = setTimeout(() => {
      void unlock();
    }, 400);

    return () => clearTimeout(timer);
  }, [enabled, isLocked, isReady, unlock]);

  const handleSignOut = async () => {
    await disable();
    await logout();
  };

  if (!isReady) {
    return <View style={[styles.boot, { backgroundColor: theme.background }]} />;
  }

  const unlockLabel =
    Platform.OS === "ios" ? "Unlock with Face ID" : "Unlock with fingerprint";

  return (
    <>
      {children}

      <Modal
        visible={enabled && isLocked}
        animationType="fade"
        transparent={false}
        statusBarTranslucent
        onRequestClose={() => void unlock()}
      >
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
            <LinearGradient
              colors={[theme.bottomGlow, "transparent"]}
              style={styles.bottomGlow}
              start={{ x: 0.5, y: 1 }}
              end={{ x: 0.5, y: 0 }}
            />
          </View>

          <View style={styles.content}>
            <View
              style={[
                styles.mascotRing,
                
              ]}
            >
              <GamerTTSMascot width={92} height={92} />
            </View>

            <Text style={[styles.title, { color: theme.onSurface }]}>
              EchoStream is locked
            </Text>
            <Text
              style={[styles.subtitle, { color: theme.onSurfaceVariant }]}
            >
              Verify it&apos;s you to continue where you left off.
            </Text>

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
              accessibilityRole="button"
              onPress={() => {
                clearError();
                void unlock();
              }}
              disabled={isAuthenticating}
              style={({ pressed }) => [
                styles.unlockButton,
                {
                  backgroundColor: theme.primary,
                  opacity: isAuthenticating ? 0.7 : pressed ? 0.85 : 1,
                },
              ]}
            >
              {isAuthenticating ? (
                <ActivityIndicator color={theme.buttonText} />
              ) : (
                <Ionicons
                  name={
                    Platform.OS === "ios"
                      ? "scan-outline"
                      : "finger-print-outline"
                  }
                  size={20}
                  color={theme.buttonText}
                />
              )}
              <Text
                style={[styles.unlockText, { color: theme.buttonText }]}
              >
                {isAuthenticating ? "Authenticating…" : unlockLabel}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                clearError();
                void unlock();
              }}
              disabled={isAuthenticating}
              hitSlop={8}
              style={styles.retryLink}
            >
              <Text
                style={[styles.retryText, { color: theme.onSurfaceVariant }]}
              >
                Try again
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleSignOut()}
              hitSlop={8}
              style={styles.signOutLink}
            >
              <Text style={[styles.signOutText, { color: theme.onSurfaceVariant }]}>
                Sign out instead
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  topGlow: {
    position: "absolute",
    top: -80,
    alignSelf: "center",
    width: "130%",
    height: 400,
    borderRadius: 400,
  },
  bottomGlow: {
    position: "absolute",
    bottom: -100,
    alignSelf: "center",
    width: "130%",
    height: 360,
    borderRadius: 400,
  },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingBottom: 40,
  },
  mascotRing: {
    width: 124,
    height: 124,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 22,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.5,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
    maxWidth: 300,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    maxWidth: 340,
  },
  errorText: {
    flexShrink: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  unlockButton: {
    marginTop: 26,
    minHeight: 54,
    minWidth: 250,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    paddingHorizontal: 24,
  },
  unlockText: {
    fontSize: 15,
    fontWeight: "700",
  },
  retryLink: {
    marginTop: 14,
    padding: 6,
  },
  retryText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  signOutLink: {
    position: "absolute",
    bottom: 18,
    padding: 8,
  },
  signOutText: {
    fontSize: 12,
    fontWeight: "600",
    textDecorationLine: "underline",
    opacity: 0.8,
  },
});
