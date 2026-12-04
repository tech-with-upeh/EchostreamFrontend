import {
  addSentryBreadcrumb,
  captureSentryError,
} from "@/lib/sentry";
import { getNetworkStatus } from "@/lib/network";
import { create } from "zustand";

export type ErrorSeverity = "error" | "warning" | "info";

export interface AppError {
  id: string;
  message: string;
  severity: ErrorSeverity;
  createdAt: number;
  /** Full technical detail (stack, HTTP status, response body). Shown in dev. */
  detail?: string;
  /** Where the failure happened, e.g. "login" or "google.configure". */
  context?: string;
}

export interface ReportOptions {
  detail?: string;
  context?: string;
}

interface ErrorState {
  errors: AppError[];
  /** Recent failures kept for "Report a problem" diagnostics. */
  history: AppError[];
  report: (
    message: string,
    severity?: ErrorSeverity,
    options?: ReportOptions,
  ) => void;
  dismiss: (id: string) => void;
  /** Drop the diagnostic history, e.g. when the signed-in account changes. */
  clearHistory: () => void;
}

let counter = 0;
let lastMessage = "";
let lastReportedAt = 0;

// Capture the original console methods before anything can patch them, so the
// error pipeline can always log without recursing into the store.
const originalLog = console.log.bind(console);
const originalWarn = console.warn.bind(console);
const originalError = console.error.bind(console);

/** Convert values thrown by APIs, promises, and console calls into safe UI copy. */
export function getErrorMessage(
  value: unknown,
  fallback = "Something went wrong. Please try again.",
) {
  if (value instanceof Error && value.message) return value.message;
  if (typeof value === "string" && value.trim()) return value;

  if (value && typeof value === "object" && "message" in value) {
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }

  return fallback;
}

function safeJson(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

/**
 * Build the full, developer-facing description of a failure: stack trace plus
 * any HTTP metadata attached by ApiError. This is what gets printed to the
 * console and shown when a banner is expanded in development.
 */
export function formatErrorDetail(value: unknown): string {
  if (value instanceof Error) {
    const extra = value as Error & {
      status?: unknown;
      code?: unknown;
      detail?: unknown;
      body?: unknown;
    };

    const meta: string[] = [];
    if (extra.status !== undefined) meta.push(`status: ${String(extra.status)}`);
    if (extra.code !== undefined) meta.push(`code: ${String(extra.code)}`);
    if (extra.detail !== undefined && extra.detail !== value.message) {
      meta.push(
        `detail: ${typeof extra.detail === "string" ? extra.detail : safeJson(extra.detail)}`,
      );
    }
    if (extra.body !== undefined) meta.push(`body: ${safeJson(extra.body)}`);

    const stack = value.stack ?? `${value.name}: ${value.message}`;
    return meta.length ? `${stack}\n${meta.join("\n")}` : stack;
  }

  if (typeof value === "string") return value;
  if (value && typeof value === "object") return safeJson(value);
  return String(value);
}

/**
 * Print a failure to the console in full. Runs on every report, even when the
 * UI dedupes identical banners, so the Metro log always has the raw error.
 */
export function logError(value: unknown, context?: string) {
  const label = context ? `[EchoStream:${context}]` : "[EchoStream]";
  try {
    if (value instanceof Error) {
      originalError(label, value);
    } else {
      originalError(label, getErrorMessage(value, String(value ?? "")));
    }
  } catch {
    originalError(label, String(value));
  }
}

export const useErrorStore = create<ErrorState>((set) => ({
  errors: [],
  history: [],

  report: (message, severity = "error", options) => {
    const now = Date.now();
    // A store action and its caller can legitimately report the same failure.
    // Keep that from producing a stack of identical banners.
    if (message === lastMessage && now - lastReportedAt < 1_000) {
      return;
    }
    lastMessage = message;
    lastReportedAt = now;

    addSentryBreadcrumb(message, severity, options?.context);

    const id = `${Date.now()}-${counter++}`;
    const entry: AppError = {
      id,
      message,
      severity,
      createdAt: now,
      detail: options?.detail,
      context: options?.context,
    };
    set((state) => ({
      errors: [...state.errors, entry],
      history: [...state.history, entry].slice(-20),
    }));

    // Keep error banners on screen in development so the full detail can be
    // read/expanded. Production auto-dismisses them as before.
    if (__DEV__ && severity === "error") return;

    setTimeout(
      () => {
        set((state) => ({
          errors: state.errors.filter((e) => e.id !== id),
        }));
      },
      severity === "error" ? 4500 : 3000,
    );
  },

  dismiss: (id) =>
    set((state) => ({ errors: state.errors.filter((e) => e.id !== id) })),

  clearHistory: () => set({ history: [] }),
}));

// Convenience helpers for caught values as well as deliberate messages.
export const reportError = (
  error: unknown,
  fallback?: string,
  context?: string,
) => {
  logError(error, context);

  // Expected client failures (validation, expired sessions) and connectivity
  // blips are breadcrumbs, not Sentry issues.
  const status = (error as { status?: unknown } | null)?.status;
  const expected =
    typeof status === "number" && status >= 400 && status < 500;
  if (!expected && status !== 0) captureSentryError(error, context);

  // While the connection is down the banner already says so; a stack of
  // identical "Unable to reach EchoStream" toasts adds noise, not information.
  const message = getErrorMessage(error, fallback);
  const offlineBannerCoversIt =
    getNetworkStatus() === "offline" &&
    (status === 0 || /unable to reach|offline|network request failed/i.test(message));
  if (offlineBannerCoversIt) return;

  useErrorStore.getState().report(message, "error", {
    detail: formatErrorDetail(error),
    context,
  });
};

export const reportWarning = (
  warning: unknown,
  fallback?: string,
  context?: string,
) => {
  originalWarn(context ? `[EchoStream:${context}]` : "[EchoStream]", warning);
  useErrorStore.getState().report(getErrorMessage(warning, fallback), "warning", {
    detail: formatErrorDetail(warning),
    context,
  });
};

export const reportInfo = (
  info: unknown,
  fallback?: string,
  context?: string,
) => {
  originalLog(context ? `[EchoStream:${context}]` : "[EchoStream]", info);
  useErrorStore.getState().report(getErrorMessage(info, fallback), "info", {
    detail: formatErrorDetail(info),
    context,
  });
};
