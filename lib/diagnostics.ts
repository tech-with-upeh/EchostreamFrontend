import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";

import { useErrorStore } from "@/store/error.store";
import { useUserStore } from "@/store/user.store";

export type DiagnosticsPayload = {
  app_version: string;
  build: string | null;
  platform: string;
  device: string;
  os: string;
  locale: string;
  environment: "development" | "production";
  route: string | null;
  plan: string | null;
  user_id: number | null;
  errors: {
    message: string;
    severity: string;
    context?: string;
    at: string;
  }[];
};

function appBuild() {
  const config = Constants.expoConfig;
  if (!config) return null;
  if (Platform.OS === "ios") return config.ios?.buildNumber ?? null;
  if (Platform.OS === "android") {
    const versionCode = config.android?.versionCode;
    return versionCode ? String(versionCode) : null;
  }
  return null;
}

function resolvedLocale() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return "unknown";
  }
}

/** Strip email addresses and cap the length of user-visible error text. */
function scrub(value: string) {
  return value
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .slice(0, 300);
}

/**
 * Everything sent with a problem report. Deliberately excludes tokens, email,
 * passwords, audio URLs and any other credential or personal content.
 */
export function collectDiagnostics(route?: string): DiagnosticsPayload {
  const user = useUserStore.getState().user;
  const recentErrors = useErrorStore.getState().history.slice(-5);

  return {
    app_version: Constants.expoConfig?.version ?? "unknown",
    build: appBuild(),
    platform: `${Platform.OS} ${Platform.Version}`,
    device:
      Device.modelName ??
      Device.deviceName ??
      (Device.isDevice ? "physical device" : "simulator"),
    os: [Device.osName ?? Platform.OS, Device.osVersion]
      .filter(Boolean)
      .join(" "),
    locale: resolvedLocale(),
    environment: __DEV__ ? "development" : "production",
    route: route ?? null,
    plan: user?.plan ?? null,
    user_id: user?.id ?? null,
    errors: recentErrors.map((error) => ({
      message: scrub(error.message),
      severity: error.severity,
      context: error.context,
      at: new Date(error.createdAt).toISOString(),
    })),
  };
}

/** Human-readable form used by the email fallback. */
export function formatDiagnostics(payload: DiagnosticsPayload) {
  return JSON.stringify(payload, null, 2);
}
