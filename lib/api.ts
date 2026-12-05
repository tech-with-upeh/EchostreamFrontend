import {
  AuthResponse,
  CloneResponse,
  EventAlertConfig,
  GiftsPreference,
  GiftsResponse,
  HelpArticleResponse,
  HelpArticleSummary,
  HelpCategory,
  HelpChatResponse,
  HelpConversation,
  HelpConversationDetail,
  HelpSearchResponse,
  LiveStatus,
  NotificationList,
  NotificationPreferenceResponse,
  PaymentHistoryResponse,
  PaymentReceiptResponse,
  Preferences,
  RegisterDeviceResponse,
  SubscriptionManagement,
  SystemSound,
  SystemSoundsResponse,
  TikTokConnectResponse,
  TikTokLookupResponse,
  TTSRequest,
  UserClonedResponse,
  UserProfile,
  UserSoundResponse,
  UserSoundUploadResponse,
  VoicesResponse,
} from "@/lib/schema";
import {
  isOfflineConfirmed,
  markRequestFailed,
  markRequestSucceeded,
} from "@/lib/network";
import { reportWarning } from "@/store/error.store";
import * as SecureStore from "expo-secure-store";

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL?.replace(/\/$/, "");
const ACCESS_TOKEN_KEY = "echostream.access_token";
const REFRESH_TOKEN_KEY = "echostream.refresh_token";

if (!BACKEND_URL)
  reportWarning(
    "EXPO_PUBLIC_BACKEND_URL is not configured. Add it to your .env file.",
  );

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type?: string;
};
export type RegisterResponse = Record<string, unknown>;

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshPromise: Promise<TokenResponse> | null = null;

/**
 * Registered by the auth store. Fired when the server rejects the refresh
 * token: the session is dead and the UI state has to be torn down with it.
 * A callback instead of importing the store here, which would be a require
 * cycle (`store/auth.store` imports this module).
 */
let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(handler: (() => void) | null) {
  sessionExpiredHandler = handler;
}

/**
 * Whether this session may be written to SecureStore.
 *
 * "Remember me" off means the tokens live in memory only: the session survives
 * navigation and token refreshes, but not an app restart. This is a module flag
 * rather than a per-call argument on purpose — the silent refresh path
 * (`refreshSession` → `persistAuthTokens`) would otherwise promote a
 * memory-only session to a persistent one on the first token rotation.
 */
let sessionPersistent = true;

async function clearStoredTokens() {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}

/** Update the in-memory session only, e.g. when tokens came from SecureStore. */
function setMemoryTokens(tokens: TokenResponse) {
  accessToken = tokens.access_token;
  refreshToken = tokens.refresh_token;
}

function clearMemoryTokens() {
  accessToken = null;
  refreshToken = null;
}

/**
 * Module-private on purpose: establishing a session must go through
 * `useAuthStore.setSession` so `isAuthenticated` and the tokens can never
 * disagree (that mismatch bounced freshly-verified users to the splash).
 *
 * Returns once the write has settled. Callers that end a session must not
 * face "logged in, but the tokens never reached disk" if the app is killed
 * right after login; a storage failure still leaves a usable in-memory
 * session for this launch, so it is reported rather than thrown.
 */
async function setAuthTokens(tokens: TokenResponse) {
  setMemoryTokens(tokens);
  if (!sessionPersistent) return;

  try {
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.access_token),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refresh_token),
    ]);
  } catch (error) {
    reportWarning(
      error,
      "Could not save your session. You may need to sign in again after closing the app.",
    );
  }
}

export async function persistAuthTokens(
  tokens: TokenResponse,
  options: { persist?: boolean } = {},
) {
  const { persist } = options;
  if (persist !== undefined && persist !== sessionPersistent) {
    sessionPersistent = persist;
    // Opting out must also drop whatever an earlier persistent login left on
    // disk, or the next launch would restore that stale session.
    if (!persist) await clearStoredTokens();
  }
  await setAuthTokens(tokens);
}

export async function restoreAuthSession(): Promise<boolean> {
  const [storedAccess, storedRefresh] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  ]).catch(() => [null, null] as const);

  if (!storedRefresh) {
    clearMemoryTokens();
    return false;
  }

  if (storedAccess) {
    setMemoryTokens({
      access_token: storedAccess,
      refresh_token: storedRefresh,
    });

    try {
      // rawRequest, not request: request() would consume the refresh token on
      // a 401, and this function would then try the same (already rotated)
      // token again. Restore owns exactly one refresh attempt.
      await rawRequest("/users/me", {}, storedAccess);
      return true;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) {
        // Offline or server error. Keep the stored tokens so the next launch
        // can retry — only a rejected session should sign the user out — but
        // do not leave them in memory while reporting unauthenticated:
        // getAccessToken() must never disagree with isAuthenticated.
        clearMemoryTokens();
        return false;
      }
    }
  }

  try {
    // Share the in-flight refresh with `request()` so token rotation is not
    // performed twice concurrently (the second rotation would be rejected).
    if (!refreshPromise) {
      refreshPromise = refreshSession(storedRefresh).finally(() => {
        refreshPromise = null;
      });
    }

    const tokens = await refreshPromise;
    await persistAuthTokens(tokens);
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await clearPersistedAuthTokens();
    } else {
      // Offline or server failure: keep the tokens on disk for the next
      // launch, but do not leave them in memory while reporting
      // unauthenticated.
      clearMemoryTokens();
    }
    return false;
  }
}

export function getAccessToken() {
  return accessToken;
}
export function getRefreshToken() {
  return refreshToken;
}

export async function clearPersistedAuthTokens() {
  clearMemoryTokens();
  sessionPersistent = true;
  await clearStoredTokens();
}

export function clearAuthTokens() {
  void clearPersistedAuthTokens();
}

export class ApiError extends Error {
  status: number;
  /** Server-provided error message (or a client-side fallback). */
  detail: string;
  /** Raw parsed response body, when the server returned one. */
  body?: unknown;

  constructor(
    message: string,
    status: number,
    options: { detail?: string; body?: unknown } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = options.detail ?? message;
    this.body = options.body;
  }
}

function extractErrorMessage(body: unknown): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail?: unknown }).detail;
    if (typeof detail === "string" && detail) return detail;
    if (Array.isArray(detail)) {
      const first = detail[0];
      if (first && typeof first === "object" && "msg" in first) {
        const message = (first as { msg?: unknown }).msg;
        if (typeof message === "string" && message) return message;
      }
    }
    if (detail && typeof detail === "object" && "message" in detail) {
      const message = (detail as { message?: unknown }).message;
      if (typeof message === "string" && message) return message;
    }
  }
  if (typeof body === "string" && body) return body;
  return "Something went wrong. Please try again.";
}

/** Default budget for ordinary reads and writes. */
const DEFAULT_TIMEOUT_MS = 20_000;
/** Audio downloads (TTS) — generation plus transfer. */
const AUDIO_TIMEOUT_MS = 120_000;
/** Slow endpoints: gift catalog, voice lists, TikTok lookups, uploads. */
const LONG_TIMEOUT_MS = 5 * 60_000;
/** Abort a download that stops producing bytes for this long. */
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;

export type RequestOptions = RequestInit & {
  /** Total budget for connect + headers + body. Defaults to 20s. */
  timeoutMs?: number;
  /** Abort when the body produces no bytes for this long. Defaults to 30s. */
  idleTimeoutMs?: number;
};

function timeoutError(): ApiError {
  return new ApiError(
    "The request timed out. Check your connection and try again.",
    0,
  );
}

async function rawRequest<T>(
  path: string,
  options: RequestOptions = {},
  token?: string | null,
  responseType: "json" | "arrayBuffer" = "json",
): Promise<T> {
  if (!BACKEND_URL) {
    throw new ApiError("Backend URL is not configured.", 0);
  }

  // Fail fast instead of holding the screen for 20 s when we already know the
  // network is gone. The banner explains why; the probe keeps checking.
  if (isOfflineConfirmed()) {
    throw new ApiError(
      "You're offline. Check your connection and try again.",
      0,
    );
  }

  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
    ...init
  } = options;

  const isFormData =
    typeof FormData !== "undefined" && init.body instanceof FormData;

  const controller = new AbortController();
  let timedOut = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const armIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, idleTimeoutMs);
  };

  // Honour a caller-supplied signal (e.g. a screen unmounting).
  const callerSignal = init.signal ?? undefined;
  const forwardAbort = () => controller.abort();
  callerSignal?.addEventListener?.("abort", forwardAbort);

  try {
    const response = await fetch(`${BACKEND_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept:
          responseType === "arrayBuffer" ? "audio/mpeg" : "application/json",
        // Don't set Content-Type for multipart bodies — fetch computes
        // the correct multipart boundary itself. Setting it manually
        // (even to "multipart/form-data") strips the boundary and the
        // server can't parse the parts.
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    });

    // Reaching the server at all means the connection works, even on a 4xx.
    markRequestSucceeded();

    if (!response.ok) {
      const contentType = response.headers.get("content-type") ?? "";

      const body = contentType.includes("application/json")
        ? await response.json().catch(() => null)
        : await response.text().catch(() => "");

      const detail = extractErrorMessage(body);

      throw new ApiError(detail, response.status, { detail, body });
    }

    if (responseType === "arrayBuffer") {
      // React Native's fetch usually has no streaming body, so the idle check
      // only applies where it exists; the total timeout always applies.
      if (response.body && typeof response.body.getReader === "function") {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        armIdleTimer();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            total += value.byteLength;
            armIdleTimer();
          }
        }
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return merged.buffer as T;
      }
      return (await response.arrayBuffer()) as T;
    }

    const contentType = response.headers.get("content-type") ?? "";

    const body = contentType.includes("application/json")
      ? await response.json().catch(() => null)
      : await response.text().catch(() => "");

    return body as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (timedOut) throw timeoutError();

    // A timeout is a slow server and an abort is the caller walking away;
    // neither says anything about connectivity.
    if ((error as { name?: string })?.name !== "AbortError") {
      markRequestFailed();
    }
    throw new ApiError(
      "Unable to reach EchoStream. Check your internet connection.",
      0,
    );
  } finally {
    clearTimeout(timer);
    if (idleTimer) clearTimeout(idleTimer);
    callerSignal?.removeEventListener?.("abort", forwardAbort);
  }
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
  responseType: "json" | "arrayBuffer" = "json",
): Promise<T> {
  try {
    return await rawRequest<T>(path, options, accessToken, responseType);
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.status !== 401 ||
      !refreshToken ||
      path === "/refresh" ||
      path === "/login"
    ) {
      throw error;
    }

    if (!refreshPromise) {
      refreshPromise = refreshSession(refreshToken).finally(() => {
        refreshPromise = null;
      });
    }

    try {
      const tokens = await refreshPromise;

      await persistAuthTokens(tokens);

      return await rawRequest<T>(path, options, accessToken, responseType);
    } catch (refreshError) {
      // A network failure must not destroy the session; only a refresh token
      // the server actually rejected does.
      if (refreshError instanceof ApiError && refreshError.status === 401) {
        await clearPersistedAuthTokens();
        // Drop the in-memory session too, or the app keeps rendering as
        // signed in with no token left to authenticate anything.
        sessionExpiredHandler?.();
      }
      throw refreshError;
    }
  }
}

export function login(email: string, password: string) {
  return request<TokenResponse>("/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export type AppleAuthPayload = {
  identity_token: string;
  first_name?: string | null;
  last_name?: string | null;
  /** Fresh (5-min) code; only used server-side to enable token revocation. */
  authorization_code?: string | null;
};

export function loginWithApple(payload: AppleAuthPayload) {
  return rawRequest<TokenResponse>("/auth/apple", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function loginWithGoogle(idToken: string) {
  return rawRequest<TokenResponse>("/auth/google", {
    method: "POST",
    body: JSON.stringify({ id_token: idToken }),
  });
}

export function register(
  first_name: string,
  last_name: string,
  email: string,
  password: string,
) {
  return request<RegisterResponse>("/register", {
    method: "POST",
    body: JSON.stringify({ first_name, last_name, email, password }),
  });
}

export function verifyEmailCode(email: string, code: string) {
  return request<TokenResponse & AuthResponse>("/verify-email-code", {
    method: "POST",
    body: JSON.stringify({ email, code }),
  });
}

export function resendVerification(email: string) {
  return request<AuthResponse>("/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function ForgotPassword(email: string) {
  return request<AuthResponse>("/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function ResetPassword(token: string, email: string, passwd: string) {
  return request<TokenResponse & AuthResponse>("/reset-pass-code", {
    method: "POST",
    body: JSON.stringify({ token: token, email: email, password: passwd }),
  });
}

export function refreshSession(token: string) {
  return rawRequest<TokenResponse>(
    "/refresh",
    { method: "POST", body: JSON.stringify({ refresh_token: token }) },
    null,
  );
}

export function logout() {
  return request<AuthResponse>("/logout", { method: "POST" });
}

//LIVE

export function getLiveStatus() {
  return request<LiveStatus>("/v1/live/status");
}

export function startLive() {
  return request<LiveStatus & { message: string }>("/v1/live/start", {
    method: "POST",
  });
}

export function stopLive() {
  return request<{ message: string; status: string }>("/v1/live/stop", {
    method: "POST",
  });
}

/**
 * WebSocket URL for the live TTS/event stream. Must be built after the access
 * token is available; `startLive()` refreshes an expired token first.
 */
export function buildLiveSocketUrl() {
  if (!BACKEND_URL) {
    throw new ApiError("Backend URL is not configured.", 0);
  }
  const token = getAccessToken();
  if (!token) {
    throw new ApiError("Your session has expired. Please sign in again.", 401);
  }
  const wsBase = BACKEND_URL.replace(/^http/, "ws");
  return `${wsBase}/ws/v1/tts?token=${encodeURIComponent(token)}`;
}

export function lookupTikTokAccount(username: string) {
  return request<TikTokLookupResponse>("/v1/live/tiktok/lookup", {
    timeoutMs: LONG_TIMEOUT_MS,
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function connectTikTokAccount(username: string) {
  return request<TikTokConnectResponse>("/v1/live/tiktok/connect", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

//PREFRENCES
export function getPreferences() {
  return request<Preferences>("/v1/preferences");
}

export function updatePreferences(preferences: Preferences) {
  return request<Preferences>("/v1/preferences", {
    method: "PUT",
    body: JSON.stringify(preferences),
  });
}

/**
 * Restore the Starter defaults every new account starts with. The server owns
 * the default values, so the app never has to duplicate them.
 */
export function resetPreferences() {
  return request<Preferences>("/v1/preferences/reset", { method: "POST" });
}

// ACCOUNT

/**
 * Mark the first-run wizard done. ``skipped`` keeps "Finish setup" visible on
 * the dashboard instead of pretending the user configured anything.
 */
export function completeOnboarding(skipped = false) {
  return request<UserProfile>("/users/me/onboarding", {
    method: "PATCH",
    body: JSON.stringify({ skipped }),
  });
}

export type AccountDeletionCodeResponse = {
  status: string;
  message: string;
  masked_email: string;
  expires_in_minutes: number;
};

export type AccountDeletionResponse = {
  status: string;
  message: string;
  details: {
    deleted_at: string;
    recovery_deadline: string;
    recovery_days: number;
    what_was_deleted: string[];
    what_was_kept: string[];
    recovery_info: string;
  };
};

/** Emails a 6-digit code that must be supplied to delete the account. */
export function requestAccountDeletionCode() {
  return request<AccountDeletionCodeResponse>("/account/delete/request-code", {
    method: "POST",
  });
}

export function deleteAccount(input: {
  code: string;
  reason?: string;
  feedback?: string;
}) {
  return request<AccountDeletionResponse>("/account/delete", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// SUPPORT

export type SupportReportInput = {
  category: string;
  message: string;
  app_version?: string;
  platform?: string;
  diagnostics?: Record<string, unknown>;
};

export type SupportReportResponse = {
  status: string;
  report_id: number;
  reference: string;
  message: string;
};

export function submitSupportReport(input: SupportReportInput) {
  return request<SupportReportResponse>("/support/reports", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// DASHBOARD

export function getCurrentUser() {
  return request<UserProfile>("/users/me");
}

/** Returns the stored TikTok profile image, fetching it if it is missing. */
export function getTikTokImage() {
  return request<{ tt_image: string }>("/v1/users/tt-image", {
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

//TTS--- CHAT
export function getVoices() {
  return request<VoicesResponse>("/v1/tts/voices", {
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

export function generateTTS(payload: TTSRequest): Promise<ArrayBuffer> {
  return request<ArrayBuffer>(
    "/v1/tts",
    {
      method: "POST",
      headers: { Accept: "audio/mpeg" },
      body: JSON.stringify(payload),
      timeoutMs: AUDIO_TIMEOUT_MS,
    },
    "arrayBuffer",
  );
}

/**
 * Short voice sample for previews. Available on every plan — the paid gate on
 * `/v1/tts` is for real generations only.
 */
export function previewTTS(
  payload: Pick<TTSRequest, "text" | "voice" | "provider" | "speed">,
) {
  return request<ArrayBuffer>(
    "/v1/tts/preview",
    {
      method: "POST",
      headers: { Accept: "audio/mpeg" },
      body: JSON.stringify(payload),
      timeoutMs: AUDIO_TIMEOUT_MS,
    },
    "arrayBuffer",
  );
}

//TTS --- GIFT
export function getGifts() {
  return request<GiftsResponse>("/v1/gifts", {
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

export function getGiftsPreference() {
  return request<GiftsPreference>("/v1/gift-preferences");
}

export function putGiftsPreference(
  preferences: Partial<EventAlertConfig>,
  id: string,
) {
  return request<EventAlertConfig>(`/v1/gift-preferences/${id}`, {
    method: "PUT",
    body: JSON.stringify(preferences),
  });
}

export function deleteGiftsPreference(id: string) {
  return request<void>(`/v1/gift-preferences/${id}`, {
    method: "DELETE",
  });
}

// Admin Sound Alert
export function getSystemSounds() {
  return request<SystemSoundsResponse>("/v1/system-sounds", {
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

//User Sound Alerts
export function getUserSounds() {
  return request<UserSoundResponse>("/v1/sounds", {
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

export function getUserSound(soundId: string) {
  return request<SystemSound>(`/v1/sounds/${soundId}`);
}

export function uploadSound(
  name: string,
  asset: { uri: string; name: string; mimeType?: string | null },
) {
  const formData = new FormData();
  formData.append("name", name);
  // React Native's fetch/FormData polyfill accepts this shape for file
  // parts: { uri, name, type }.
  formData.append("file", {
    uri: asset.uri,
    name: asset.name,
    type: asset.mimeType || "audio/mpeg",
  } as unknown as Blob);

  return request<UserSoundUploadResponse>("/v1/gift-alerts/custom-audio", {
    method: "POST",
    body: formData,
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

//Voice Cloning
export function uploadVoiceSample(
  title: string,
  asset: { uri: string; name: string; mimeType?: string | null },
  options: {
    description?: string;
    tags?: string;
    referenceText?: string;
    enhanceAudioQuality?: boolean;
    generateSample?: boolean;
  } = {},
) {
  const formData = new FormData();
  formData.append("title", title);
  formData.append(
    "description",
    options.description ?? `Voice clone for ${title}`,
  );
  formData.append("tags", options.tags ?? "");
  formData.append("reference_text", options.referenceText ?? "");
  formData.append(
    "enhance_audio_quality",
    String(options.enhanceAudioQuality ?? true),
  );
  formData.append("generate_sample", String(options.generateSample ?? false));
  formData.append("audio", {
    uri: asset.uri,
    name: asset.name,
    type: asset.mimeType || "audio/mp4",
  } as unknown as Blob);

  return request<CloneResponse>("/v1/tts/fish/clone", {
    method: "POST",
    body: formData,
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

export function getClonedVoice() {
  return request<UserClonedResponse>("/v1/tts/fish/voices", {
    timeoutMs: LONG_TIMEOUT_MS,
  });
}

//Notificatioins

export function registerPushDevice(
  pushToken: string,
  platform: "ios" | "android",
  appVersion?: string | null,
) {
  return request<RegisterDeviceResponse>("/notifications/devices", {
    method: "POST",
    body: JSON.stringify({
      push_token: pushToken,
      platform,
      app_version: appVersion ?? null,
    }),
  });
}

export function getNotifPrefrence() {
  return request<NotificationPreferenceResponse>("/notifications/preferences");
}

export function putNotifPreference(
  preferences: Partial<NotificationPreferenceResponse>,
) {
  return request<NotificationPreferenceResponse>("/notifications/preferences", {
    method: "PUT",
    body: JSON.stringify(preferences),
  });
}

//HELP CENTER

export function getHelpCategories() {
  return request<HelpCategory[]>("/help/categories");
}

export function getFeaturedHelpArticles(limit = 50) {
  return request<HelpArticleSummary[]>(`/help/featured?limit=${limit}`);
}

export function searchHelpArticles(query: string, limit = 50) {
  return request<HelpSearchResponse>(
    `/help/search?q=${encodeURIComponent(query)}&limit=${limit}`,
  );
}

export function getHelpArticle(slug: string) {
  return request<HelpArticleResponse>(`/help/articles/${slug}`);
}

export function getHelpArticlesByCategory(categorySlug: string, limit = 50) {
  return request<HelpArticleSummary[]>(`/help/articles?category=${categorySlug}&limit=${limit}`);
}

export function getHelpArticles(options?: {
  category?: string;
  limit?: number;
}) {
  const params = new URLSearchParams();
  if (options?.category) params.set("category", options.category);
  if (options?.limit) params.set("limit", String(options.limit));
  const query = params.toString();
  return request<HelpArticleSummary[]>(
    `/help/articles${query ? `?${query}` : ""}`,
  );
}

//HELP CHAT / SUPPORT

export function getHelpConversations() {
  return request<HelpConversation[]>("/help/chat/conversations");
}

export function createHelpConversation(title?: string) {
  return request<HelpConversation>("/help/chat/conversations", {
    method: "POST",
    body: JSON.stringify({ title: title?.trim() || null }),
  });
}

export function getHelpConversation(conversationId: string) {
  return request<HelpConversationDetail>(
    `/help/chat/conversations/${encodeURIComponent(conversationId)}`,
  );
}

export function sendHelpMessage(conversationId: string, content: string) {
  return request<HelpChatResponse>(
    `/help/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ content }),
    },
  );
}

export function closeHelpConversation(conversationId: string) {
  return request<HelpConversation>(
    `/help/chat/conversations/${encodeURIComponent(conversationId)}/close`,
    { method: "POST" },
  );
}

//BILLING

export function getSubscriptionManagement() {
  return request<SubscriptionManagement>("/payments/manage");
}

export function getPaymentHistory(
  page = 1,
  perPage = 20,
  sort = "newest",
) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
    sort,
  });
  return request<PaymentHistoryResponse>(
    `/payments/history?${params.toString()}`,
  );
}

export function getPaymentReceipt(paymentId: string) {
  return request<PaymentReceiptResponse>(
    `/payments/history/${encodeURIComponent(paymentId)}/receipt`,
  );
}

// APPLE IN-APP PURCHASE

export function getAppleAccountToken() {
  return request<{ app_account_token: string; bundle_id: string }>(
    "/payments/apple/account-token",
  );
}

export function verifyApplePurchase(
  signedTransactionInfo: string,
  signedRenewalInfo?: string,
) {
  return request<{
    status: string;
    plan: string;
    purchased_plan: string;
    subscription_status: string;
    subscription_ends_at: string | null;
    transaction_id: string | null;
    product_id: string | null;
  }>("/payments/apple/verify", {
    method: "POST",
    body: JSON.stringify({
      signed_transaction_info: signedTransactionInfo,
      signed_renewal_info: signedRenewalInfo,
    }),
  });
}

// NOTIFICATIONS

export function getNotifications(page = 1, perPage = 20) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });
  return request<NotificationList>(`/notifications?${params.toString()}`);
}

export function getUnreadNotificationCount() {
  return request<{ unread: number }>("/notifications/unread-count");
}

export function markNotificationRead(notificationId: number) {
  return request<{ status: string; id: number }>(
    `/notifications/${notificationId}/read`,
    { method: "POST" },
  );
}

export function markAllNotificationsRead() {
  return request<{ status: string; updated: number }>(
    "/notifications/read-all",
    { method: "POST" },
  );
}

//LEGAL

export function getTermsOfService() {
  return request<string>("/terms-of-service", {
    headers: { Accept: "text/markdown" },
  });
}

export function getPrivacyPolicy() {
  return request<string>("/privacy-policy", {
    headers: { Accept: "text/markdown" },
  });
}
