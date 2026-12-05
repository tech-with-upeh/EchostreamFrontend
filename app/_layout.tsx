// app/_layout.tsx
import ErrorOverlay from "@/components/common/ErrorOverlay";
import ReleaseNotesGate from "@/components/common/ReleaseNotesGate";
import PushNotifications from "@/components/PushNotifications";
import NetworkBanner from "@/components/common/NetworkBanner";
import BiometricGate from "@/components/security/BiometricGate";
import { restoreLanguage } from "@/lib/i18n";
import { initSentry, navigationIntegration } from "@/lib/sentry";
import { useAuthStore } from "@/store/auth.store";
import { reportError } from "@/store/error.store";
import { useUserStore } from "@/store/user.store";
import { Geist_500Medium } from "@expo-google-fonts/geist";
import { Inter_400Regular, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import * as Sentry from "@sentry/react-native";
import { useFonts } from "expo-font";
import {
  Stack,
  useNavigationContainerRef,
  useRouter,
  useSegments,
  type ErrorBoundaryProps,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

SplashScreen.preventAutoHideAsync().catch(() => {});
initSentry();

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    // reportError() both prints the full error/stack to the console and pushes
    // a concise banner into the store.
    reportError(error, "Something went wrong.", "route-boundary");
  }, [error]);

  return (
    <View style={styles.fallback}>
      <ErrorOverlay />
      <Text style={styles.fallbackTitle}>Something went wrong</Text>
      <Text style={styles.fallbackMessage}>{error.message}</Text>
      <Pressable onPress={() => void retry()} style={styles.retryButton}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#101114",
  },
  fallbackTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 8,
  },
  fallbackMessage: {
    color: "#B9BEC8",
    fontSize: 14,
    textAlign: "center",
    marginBottom: 20,
  },
  retryButton: {
    backgroundColor: "#7C5CFC",
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  retryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});

function AuthRedirect() {
  const router = useRouter();
  const segments = useSegments();
  const isInitialized = useAuthStore((state) => state.isInitialized);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useUserStore((state) => state.user);
  const fetchUser = useUserStore((state) => state.fetchUser);
  const clearUser = useUserStore((state) => state.clearUser);

  useEffect(() => {
    if (!isInitialized) return;

    if (isAuthenticated) {
      void fetchUser().catch(() => {});
    } else {
      clearUser();
    }
  }, [isInitialized, isAuthenticated, fetchUser, clearUser]);

  useEffect(() => {
    if (!isInitialized) return;

    const firstSegment: string | undefined = segments[0];
    const inAuth = firstSegment === "(auth)";
    const inDashboard = firstSegment === "(dashboard)";
    const inOnboarding = firstSegment === "onboarding";

    const isRoot = !firstSegment || firstSegment === "index";

    if (!isAuthenticated) {
      if (inDashboard || inOnboarding || isRoot) router.replace("/splash");
      return;
    }

    // Wait for the profile before deciding: an authenticated user with no
    // loaded profile must not be bounced into the wizard by mistake.
    if (!user) return;

    if (!user.onboarded_at) {
      if (!user.onboarding_skipped_at) {
        // Never started. Only the app shell forces the wizard: pricing and
        // checkout are part of the sign-up conversation, and hijacking them
        // means a new user never gets to pick a plan.
        if (inDashboard || inAuth || isRoot) router.replace("/onboarding");
        return;
      }

      // Skipped. Nothing forces the wizard, but `/onboarding` must stay
      // reachable — the dashboard card and the plans screen reopen it.
      if (inAuth || isRoot) router.replace("/(dashboard)");
      return;
    }

    // Finished: the wizard and the auth screens have no reason to stay open.
    if (inOnboarding || inAuth || isRoot) router.replace("/(dashboard)");
  }, [isInitialized, isAuthenticated, user, segments, router]);

  return null;
}

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Geist_500Medium,
  });
  const initializeAuth = useAuthStore((state) => state.initialize);
  const isInitialized = useAuthStore((state) => state.isInitialized);
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    navigationIntegration.registerNavigationContainer(navigationRef);
  }, [navigationRef]);

  useEffect(() => {
    try {
      // configure() is synchronous but stores a native promise internally.
      // Its rejection surfaces when signIn()/signInSilently() awaits it, which
      // LoginScreen already catches and reports.
      GoogleSignin.configure({
        webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
        offlineAccess: false,
      });
    } catch (error) {
      reportError(
        error,
        "Google sign-in is not configured.",
        "google.configure",
      );
    }
  }, []);

  useEffect(() => {
    // Language first: the splash and the auth screen are already mounted, and
    // a late change would flash English before the user's choice applied.
    void restoreLanguage().finally(() => {
      void initializeAuth();
    });
  }, [initializeAuth]);

  useEffect(() => {
    if ((fontsLoaded || fontError) && isInitialized)
      SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError, isInitialized]);

  if (!fontsLoaded && !fontError) return null;
  if (!isInitialized) return null;

  return (
    <BiometricGate>
      <AuthRedirect />
      <PushNotifications />
      <ReleaseNotesGate />
      <NetworkBanner />
      <Stack>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="splash" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(dashboard)" options={{ headerShown: false }} />
        <Stack.Screen name="pricing" options={{ headerShown: false }} />
        <Stack.Screen name="preferences" options={{ headerShown: false }} />
        <Stack.Screen name="voices" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="billing-history" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="payment-method" options={{ headerShown: false }} />
        <Stack.Screen name="change-password" options={{ headerShown: false }} />
        <Stack.Screen name="delete-account" options={{ headerShown: false }} />
        <Stack.Screen name="report-problem" options={{ headerShown: false }} />
        <Stack.Screen name="voice-select" options={{ headerShown: false }} />
        <Stack.Screen name="sound-alert" options={{ headerShown: false }} />
        <Stack.Screen name="voice-samples" options={{ headerShown: false }} />
        <Stack.Screen name="help" options={{ headerShown: false }} />
        <Stack.Screen name="faq" options={{ headerShown: false }} />
        <Stack.Screen name="categories" options={{ headerShown: false }} />
        <Stack.Screen name="category-articles" options={{ headerShown: false }} />
        <Stack.Screen name="article" options={{ headerShown: false }} />
        <Stack.Screen name="livechat" options={{ headerShown: false }} />
        <Stack.Screen name="checkout" options={{ headerShown: false }} />
        <Stack.Screen
          name="checkout-success"
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen name="live" options={{ headerShown: false }} />
        <Stack.Screen name="support" options={{ headerShown: false }} />
      </Stack>
      <ErrorOverlay />
    </BiometricGate>
  );
}

export default Sentry.wrap(RootLayout);
