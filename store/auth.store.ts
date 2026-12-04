import {
  login as apiLogin,
  loginWithGoogle as apiLoginWithGoogle,
  loginWithApple as apiLoginWithApple,
  type AppleAuthPayload,
  logout as apiLogout,
  register as apiRegister,
  resendVerification as apiResendVerification,
  clearAuthTokens,
  ForgotPassword,
  persistAuthTokens,
  ResetPassword,
  restoreAuthSession,
  setSessionExpiredHandler,
  stopLive,
  verifyEmailCode,
  type RegisterResponse,
  type TokenResponse,
} from "@/lib/api";
import type { AuthResponse } from "@/lib/schema";
import { useUserStore } from "@/store/user.store";
import { reportError, useErrorStore } from "@/store/error.store";
import { create } from "zustand";
import { useCheckoutStore } from "./checkout.store";
import { useGiftPreferencesStore } from "./giftpref.store";
import { useLiveSessionStore } from "./livesession.store";
import { useLiveStatusStore } from "./livestatus.store";
import { usePreferencesStore } from "./preference.store";
import { useUserSoundsStore } from "./usersound.store";
import { useVoicePreviewStore } from "./voicepreview.store";
import { isBiometricLockEnabled } from "./biometric.store";

type AuthState = {
  isInitialized: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  login: (email: string, password: string, remember?: boolean) => Promise<TokenResponse>;
  loginWithGoogle: (idToken: string) => Promise<TokenResponse>;
  loginWithApple: (payload: AppleAuthPayload) => Promise<TokenResponse>;
  register: (
    firstName: string,
    lastName: string,
    email: string,
    password: string,
  ) => Promise<RegisterResponse>;
  verifyEmail: (
    email: string,
    code: string,
  ) => Promise<TokenResponse & AuthResponse>;
  resendVerification: (email: string) => Promise<AuthResponse>;
  forgotPassword: (email: string) => Promise<AuthResponse>;
  resetPassword: (
    token: string,
    email: string,
    password: string,
  ) => Promise<TokenResponse & AuthResponse>;
  setSession: (tokens: TokenResponse) => Promise<void>;
  logout: () => Promise<void>;
  /** Drops local state without calling the API (e.g. after account deletion). */
  clearSession: () => void;
  clearError: () => void;
};

/**
 * Everything that belongs to the signed-in account. Kept in one place so
 * `logout` and `clearSession` cannot drift: on a shared device the next person
 * must never see the previous user's custom sounds, gift alerts or purchase
 * summary, and a still-running live session must not keep listening.
 */
function resetUserScopedState() {
  useUserStore.getState().clearUser();
  usePreferencesStore.getState().clearPreferences();
  useUserSoundsStore.getState().clearUserSounds();
  useGiftPreferencesStore.getState().clearGiftspref();
  useCheckoutStore.getState().clearLastPurchase();
  useLiveStatusStore.getState().clearLiveStatus();
  useVoicePreviewStore.getState().cleanup();
  // Diagnostic history can carry the previous account's errors and request
  // details into the next person's "Report a problem" payload.
  useErrorStore.getState().clearHistory();
}

export const useAuthStore = create<AuthState>((set) => ({
  isInitialized: false,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  initialize: async () => {
    set({ isLoading: true, error: null });
    try {
      const authenticated = await restoreAuthSession();
      set({ isAuthenticated: authenticated, isInitialized: true });
    } catch (error) {
      reportError(error, "Unable to restore session.");
      set({
        isAuthenticated: false,
        isInitialized: true,
        error:
          error instanceof Error ? error.message : "Unable to restore session.",
      });
    } finally {
      set({ isLoading: false });
    }
  },

  login: async (email, password, remember = true) => {
    set({ isLoading: true, error: null });
    try {
      const tokens = await apiLogin(email, password);
      // A biometric lock is pointless over a session that dies with the
      // process, so enabling it forces persistence whatever the checkbox says.
      const persist = remember || (await isBiometricLockEnabled());
      await persistAuthTokens(tokens, { persist });
      set({ isAuthenticated: true });
      return tokens;
    } catch (error) {
      reportError(error, "Unable to log in.");
      set({
        error: error instanceof Error ? error.message : "Unable to log in.",
        isAuthenticated: false,
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  loginWithGoogle: async (idToken) => {
    set({ isLoading: true, error: null });
    try {
      const tokens = await apiLoginWithGoogle(idToken);
      await persistAuthTokens(tokens);
      set({ isAuthenticated: true });
      return tokens;
    } catch (error) {
      reportError(error, "Unable to log in with Google.");
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to log in with Google.",
        isAuthenticated: false,
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  loginWithApple: async (payload) => {
    set({ isLoading: true, error: null });
    try {
      const tokens = await apiLoginWithApple(payload);
      await persistAuthTokens(tokens);
      set({ isAuthenticated: true });
      return tokens;
    } catch (error) {
      reportError(error, "Unable to sign in with Apple.");
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to sign in with Apple.",
        isAuthenticated: false,
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  register: async (firstName, lastName, email, password) => {
    set({ isLoading: true, error: null });
    try {
      return await apiRegister(firstName, lastName, email, password);
    } catch (error) {
      reportError(error, "Unable to create your account.");
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to create your account.",
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  verifyEmail: async (email, code) => {
    set({ isLoading: true, error: null });
    try {
      const result = await verifyEmailCode(email, code);
      if (!result.access_token || !result.refresh_token)
        throw new Error(
          "Verification succeeded but the server did not return a session.",
        );
      await persistAuthTokens(result);
      set({ isAuthenticated: true });
      return result;
    } catch (error) {
      reportError(error, "Unable to verify your email.");
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to verify your email.",
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  resendVerification: async (email) => {
    set({ isLoading: true, error: null });
    try {
      return await apiResendVerification(email);
    } catch (error) {
      reportError(error, "Unable to resend the verification code.");
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to resend the verification code.",
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  forgotPassword: async (email) => {
    set({ isLoading: true, error: null });
    try {
      return await ForgotPassword(email);
    } catch (error) {
      reportError(error, "Unable to send the reset code.");
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to send the reset code.",
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  resetPassword: async (token, email, password) => {
    set({ isLoading: true, error: null });
    try {
      const result = await ResetPassword(token, email, password);
      if (!result.access_token || !result.refresh_token)
        throw new Error("The server returned an invalid login response.");
      await persistAuthTokens(result);
      set({ isAuthenticated: true });
      return result;
    } catch (error) {
      reportError(error, "Unable to reset your password.");
      set({
        error:
          error instanceof Error
            ? error.message
            : "Unable to reset your password.",
      });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  setSession: async (tokens) => {
    await persistAuthTokens(tokens);
    set({ isAuthenticated: true, isInitialized: true, error: null });
  },

  logout: async () => {
    set({ isLoading: true, error: null });
    try {
      // End a running live session before the tokens are revoked: tear the
      // local side down immediately (socket, audio, background keep-alive) and
      // ask the server to stop it best-effort. A slow stop must not block
      // logout, so it is deliberately not awaited.
      const live = useLiveSessionStore.getState();
      if (live.phase !== "idle") {
        live.resetLocalSession();
        void stopLive().catch(() => {});
      }
      await apiLogout();
    } catch (error) {
      reportError(error, "Unable to log out.");
      set({
        error: error instanceof Error ? error.message : "Unable to log out.",
      });
    } finally {
      clearAuthTokens();
      useLiveSessionStore.getState().resetLocalSession();
      resetUserScopedState();
      set({ isAuthenticated: false, isLoading: false });
    }
  },

  clearSession: () => {
    clearAuthTokens();
    // No server call here: this runs after account deletion or a rejected
    // session, when the token is already useless.
    useLiveSessionStore.getState().resetLocalSession();
    resetUserScopedState();
    set({ isAuthenticated: false, isLoading: false, error: null });
  },

  clearError: () => set({ error: null }),
}));

// The API layer cannot import this store (require cycle), so a rejected
// refresh token is reported through this callback. Tear down the in-memory
// session and everything cached for that user; the root guard then redirects
// to login.
setSessionExpiredHandler(() => {
  useAuthStore.getState().clearSession();
  reportError("Your session expired. Please sign in again.");
});
