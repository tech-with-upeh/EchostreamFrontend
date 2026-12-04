import * as Sentry from "@sentry/react-native";

/**
 * Sentry DSNs are public (they ship inside the app), so this default is safe to
 * keep in source. Override with EXPO_PUBLIC_SENTRY_DSN to point at another
 * project.
 */
const DEFAULT_DSN =
  "https://3d64e8ca1d77e4dd65c76f9f049122f4@o4512507084931072.ingest.us.sentry.io/4512507097120768";

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() || DEFAULT_DSN;

export const navigationIntegration = Sentry.reactNavigationIntegration({
  routeChangeTimeoutMs: 1000,
});

let initialized = false;

/** Query strings can carry access tokens (e.g. the live WebSocket URL). */
function scrubUrl(url?: string) {
  if (!url) return url;
  return url.replace(
    /([?&](?:token|access_token|refresh_token|code)=)[^&]+/gi,
    "$1[redacted]",
  );
}

function scrubEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  if (event.request) {
    event.request.url = scrubUrl(event.request.url);

    const headers = event.request.headers;
    if (headers) {
      for (const key of Object.keys(headers)) {
        if (["authorization", "cookie", "x-api-key"].includes(key.toLowerCase())) {
          delete headers[key];
        }
      }
    }
  }

  if (event.user) {
    delete event.user.email;
    delete event.user.username;
    delete event.user.ip_address;
  }

  return event;
}

function scrubBreadcrumb(breadcrumb: Sentry.Breadcrumb) {
  if (breadcrumb.data && typeof breadcrumb.data.url === "string") {
    breadcrumb.data.url = scrubUrl(breadcrumb.data.url);
  }

  const text = `${breadcrumb.message ?? ""} ${JSON.stringify(
    breadcrumb.data ?? {},
  )}`;
  if (/bearer\s+[a-z0-9._-]+|password|refresh_token/i.test(text)) {
    return null;
  }

  return breadcrumb;
}

export function initSentry() {
  if (initialized || !DSN) return;
  initialized = true;

  Sentry.init({
    dsn: DSN,
    environment: __DEV__ ? "development" : "production",
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    enableAutoSessionTracking: true,
    maxBreadcrumbs: 50,
    integrations: [navigationIntegration],
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    ignoreErrors: [
      "Network request failed",
      "Unable to reach EchoStream. Check your internet connection.",
    ],
  });
}

export function identifySentryUser(user: { id: number; plan?: string } | null) {
  if (!user) {
    Sentry.setUser(null);
    return;
  }

  Sentry.setUser({ id: String(user.id) });
  Sentry.setTag("plan", user.plan ?? "unknown");
}

export function clearSentryUser() {
  Sentry.setUser(null);
}

export function captureSentryError(error: unknown, context?: string) {
  Sentry.withScope((scope) => {
    if (context) scope.setTag("context", context);
    Sentry.captureException(error);
  });
}

export function addSentryBreadcrumb(
  message: string,
  level: "error" | "warning" | "info",
  context?: string,
) {
  Sentry.addBreadcrumb({
    category: "app",
    level,
    message,
    data: context ? { context } : undefined,
  });
}
