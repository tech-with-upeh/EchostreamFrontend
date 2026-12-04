import { getAccessToken, registerPushDevice } from "@/lib/api";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function pushError(message: string): Error {
  return new Error(message);
}

/* Wait longer after each failed registration; the app may be offline for a while. */
const RETRY_DELAYS_MS = [10_000, 30_000, 60_000, 120_000, 300_000];

/**
 * Request permission, obtain the Expo push token and register it with the
 * backend. Safe to call repeatedly: registration is an upsert by token.
 */
export async function registerForPushNotificationsAsync(): Promise<string> {
  if (Platform.OS === "web") return "";

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#FF231F7C",
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== "granted") {
    const denied = pushError("Notification permission was not granted.");
    denied.name = "PushPermissionError";
    throw denied;
  }

  const projectId =
    Constants?.expoConfig?.extra?.eas?.projectId ??
    Constants?.easConfig?.projectId;
  if (!projectId) {
    throw pushError("EAS project ID is not configured.");
  }

  const pushTokenString = (
    await Notifications.getExpoPushTokenAsync({ projectId })
  ).data;

  await registerPushDevice(
    pushTokenString,
    Platform.OS as "ios" | "android",
    Constants?.expoConfig?.version ?? null,
  );

  return pushTokenString;
}

/*
 * Registration is a device-wide, idempotent upsert — but `getExpoPushTokenAsync`
 * re-emits the native token event, so the listener below calls back into us
 * while the first registration is still in flight. Without this guard one
 * launch fires ~15 identical POSTs. Single-flight plus a short floor keeps it
 * at one.
 */
let registrationInFlight: Promise<string> | null = null;
let lastRegistered: { token: string; at: number } | null = null;
const REGISTER_DEDUPE_MS = 60_000;
let lastDeviceToken: string | null = null;

export function registerDevicePushToken(force = false): Promise<string> {
  if (registrationInFlight) return registrationInFlight;

  if (
    !force &&
    lastRegistered &&
    Date.now() - lastRegistered.at < REGISTER_DEDUPE_MS
  ) {
    return Promise.resolve(lastRegistered.token);
  }

  registrationInFlight = registerForPushNotificationsAsync()
    .then((token) => {
      lastRegistered = { token, at: Date.now() };
      return token;
    })
    .finally(() => {
      registrationInFlight = null;
    });

  return registrationInFlight;
}

/**
 * Registers this device once per signed-in session and again if the native
 * token rolls over. Notification *display* is handled by
 * ``components/PushNotifications.tsx`` so taps can navigate.
 *
 * Sign-in can happen while the network is still coming up (cold start on a
 * flaky connection) or while the backend is restarting, so a failed attempt is
 * retried with backoff and again whenever the app returns to the foreground.
 */
export function usePushRegistration(isLoggedIn: boolean) {
  const [expoPushToken, setExpoPushToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const registeredFor = useRef(false);

  useEffect(() => {
    if (!isLoggedIn) {
      registeredFor.current = false;
      setExpoPushToken("");
      return;
    }
    if (!getAccessToken()) return;

    let cancelled = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const clearRetry = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const register = async () => {
      clearRetry();
      if (cancelled || registeredFor.current) return;

      try {
        const token = await registerDevicePushToken();
        if (cancelled) return;
        registeredFor.current = true;
        attempt = 0;
        setExpoPushToken(token);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));

        // Permission is denied, not unreachable: timers would only burn
        // battery. A foreground return still retries, which picks the case up
        // after the user enables notifications in Settings.
        if (err instanceof Error && err.name === "PushPermissionError") return;

        const delay =
          RETRY_DELAYS_MS[attempt] ??
          RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
        attempt += 1;
        retryTimer = setTimeout(() => void register(), delay);
      }
    };

    void register();

    // FCM/APNs can rotate the underlying token; re-register when it does. The
    // listener also fires from our own token fetch, so compare first.
    const tokenListener = Notifications.addPushTokenListener((deviceToken) => {
      const next =
        typeof deviceToken === "string" ? deviceToken : JSON.stringify(deviceToken);
      if (next === lastDeviceToken) return;
      lastDeviceToken = next;
      void register();
    });

    // The most common failure is "launched offline". Coming back to the
    // foreground is exactly when the connection is likely to be back.
    const appStateListener = AppState.addEventListener("change", (state) => {
      if (state !== "active" || registeredFor.current) return;
      attempt = 0;
      void register();
    });

    return () => {
      cancelled = true;
      clearRetry();
      tokenListener.remove();
      appStateListener.remove();
    };
  }, [isLoggedIn]);

  return { expoPushToken, error, isRegistered: registeredFor.current };
}
