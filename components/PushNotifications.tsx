import { usePushRegistration } from "@/lib/usePushNotifications";
import { useAuthStore } from "@/store/auth.store";
import * as Notifications from "expo-notifications";
import { useRootNavigationState, useRouter } from "expo-router";
import { useEffect, useRef } from "react";

type NotificationData = {
  screen?: string;
  reference?: string | null;
};

/** Screens the app knows how to open from a push. */
const NOTIFICATION_ROUTES: Record<string, string> = {
  "payment-history": "/billing-history",
  subscription: "/notifications",
};

/**
 * Resolve a destination for a push, or `null` when the payload carries no
 * screen we recognise.
 *
 * Returning `null` instead of defaulting to `/notifications` is what stops an
 * empty payload from opening a screen the user never asked for.
 */
function routeFor(data: NotificationData | undefined): string | null {
  if (!data?.screen) return null;
  return NOTIFICATION_ROUTES[data.screen] ?? null;
}

/**
 * Android re-delivers the last notification intent when the activity is
 * recreated, so `getLastNotificationResponseAsync()` can return an old (often
 * empty) response on a perfectly normal cold start.
 *
 * Read it once here — before React mounts — and clear it immediately so it can
 * never replay on the next launch. Whether to act on it is decided by the
 * component below, once auth and the navigator are ready.
 */
let launchResponse: Notifications.NotificationResponse | null = null;
const launchResponseReady = (async () => {
  try {
    launchResponse = await Notifications.getLastNotificationResponseAsync();
  } catch {
    launchResponse = null;
  } finally {
    try {
      await Notifications.clearLastNotificationResponseAsync();
    } catch {
      // Best effort: the payload guard in `openResponse` still applies.
    }
  }
})();

function openResponse(
  response: Notifications.NotificationResponse | null,
  push: (href: string) => void,
) {
  if (!response) return;

  const data = response.notification.request.content.data as
    | NotificationData
    | undefined;
  const target = routeFor(data);

  if (!target) {
    return;
  }

  push(target);
}

/**
 * Registers the device for push on sign-in and routes taps to the right
 * screen. Renders nothing.
 */
export default function PushNotifications() {
  const isInitialized = useAuthStore((state) => state.isInitialized);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const router = useRouter();
  const navigationState = useRootNavigationState();
  const { error } = usePushRegistration(isAuthenticated);
  const launchHandled = useRef(false);

  useEffect(() => {
    if (!error) return;
    // Permission denied is expected and recoverable from Settings; don't raise
    // a user-facing error banner on every launch.
    if (__DEV__) console.warn("[push] registration skipped:", error);
  }, [error]);

  const navigationReady = Boolean(navigationState?.key);

  // Cold start: a tap may have launched the app before any listener existed.
  // Wait until auth is restored *and* the root navigator is mounted, then open
  // the target once. No fixed delay — the navigator state is the signal.
  useEffect(() => {
    if (launchHandled.current) return;
    if (!isInitialized || !isAuthenticated || !navigationReady) return;

    let active = true;
    launchResponseReady.then(() => {
      if (!active || launchHandled.current) return;
      launchHandled.current = true;
      openResponse(launchResponse, (href) => router.push(href as never));
    });

    return () => {
      active = false;
    };
  }, [isInitialized, isAuthenticated, navigationReady, router]);

  // Warm taps: the app is already running, only the response listener fires.
  useEffect(() => {
    if (!isAuthenticated) return;

    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) =>
        openResponse(response, (href) => router.push(href as never)),
    );

    return () => subscription.remove();
  }, [isAuthenticated, router]);

  return null;
}
