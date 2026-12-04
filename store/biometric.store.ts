import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";

const BIOMETRIC_LOCK_KEY = "echostream.biometric_lock";

type EnableResult = {
  success: boolean;
  message?: string;
};

type BiometricState = {
  enabled: boolean;
  isLocked: boolean;
  isReady: boolean;
  isAuthenticating: boolean;
  error: string | null;
  load: () => Promise<void>;
  enable: () => Promise<EnableResult>;
  disable: () => Promise<void>;
  lock: () => void;
  unlock: () => Promise<boolean>;
  authenticate: (promptMessage: string) => Promise<boolean>;
  clearError: () => void;
};

function friendlyAuthError(code: string | undefined) {
  switch (code) {
    case "not_enrolled":
      return "Set up Face ID, Touch ID, or a fingerprint in your device settings first.";
    case "not_available":
    case "passcode_not_set":
      return "Biometric authentication isn't available on this device.";
    case "lockout":
      return "Too many attempts. Try again later or use your device passcode.";
    case "user_cancel":
    case "system_cancel":
    case "app_cancel":
      return null;
    default:
      return "Authentication failed. Please try again.";
  }
}

export const useBiometricStore = create<BiometricState>((set, get) => ({
  enabled: false,
  isLocked: false,
  isReady: false,
  isAuthenticating: false,
  error: null,

  load: async () => {
    try {
      const stored = await SecureStore.getItemAsync(BIOMETRIC_LOCK_KEY);
      const enabled = stored === "1";
      set({ enabled, isLocked: enabled, isReady: true });
    } catch {
      set({ enabled: false, isLocked: false, isReady: true });
    }
  },

  authenticate: async (promptMessage) => {
    if (get().isAuthenticating) return false;

    set({ isAuthenticating: true, error: null });

    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      if (!hasHardware) {
        set({
          error: "This device doesn't support biometric authentication.",
        });
        return false;
      }

      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!enrolled) {
        set({
          error:
            "Set up Face ID, Touch ID, or a fingerprint in your device settings first.",
        });
        return false;
      }

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage,
        cancelLabel: "Cancel",
        fallbackLabel: "Use passcode",
        disableDeviceFallback: false,
      });

      if (!result.success) {
        set({ error: friendlyAuthError(result.error) });
        return false;
      }

      set({ error: null });
      return true;
    } catch {
      set({ error: "Authentication failed. Please try again." });
      return false;
    } finally {
      set({ isAuthenticating: false });
    }
  },

  enable: async () => {
    const ok = await get().authenticate("Enable biometric lock");
    if (!ok) {
      return {
        success: false,
        message: get().error ?? "Authentication was cancelled.",
      };
    }

    try {
      await SecureStore.setItemAsync(BIOMETRIC_LOCK_KEY, "1");
      set({ enabled: true, isLocked: false, error: null });
      return { success: true };
    } catch {
      return {
        success: false,
        message: "Could not save the biometric lock setting.",
      };
    }
  },

  disable: async () => {
    try {
      await SecureStore.deleteItemAsync(BIOMETRIC_LOCK_KEY);
    } finally {
      set({ enabled: false, isLocked: false, error: null });
    }
  },

  lock: () => {
    if (get().enabled) {
      set({ isLocked: true });
    }
  },

  unlock: async () => {
    const ok = await get().authenticate("Unlock EchoStream");
    if (ok) {
      set({ isLocked: false, error: null });
    }
    return ok;
  },

  clearError: () => set({ error: null }),
}));

/**
 * Reads the biometric-lock flag without side effects (unlike `load()`, which
 * also sets `isLocked`). Used by the login path to decide whether a session
 * must be persisted: a biometric lock is meaningless if the session is dropped
 * on the next app launch.
 */
export async function isBiometricLockEnabled(): Promise<boolean> {
  const state = useBiometricStore.getState();
  if (state.isReady) return state.enabled;
  try {
    return (await SecureStore.getItemAsync(BIOMETRIC_LOCK_KEY)) === "1";
  } catch {
    return false;
  }
}
