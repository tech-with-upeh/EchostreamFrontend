import ReleaseNotesModal from "@/components/common/ReleaseNotesModal";
import { RELEASE_NOTES_ID } from "@/lib/release-notes";
import { useAuthStore } from "@/store/auth.store";
import { useUserStore } from "@/store/user.store";
import * as SecureStore from "expo-secure-store";
import * as Updates from "expo-updates";
import { useSegments } from "expo-router";
import React, { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "echostream.last_seen_release_notes";

// Local Release builds can force the sheet even when the native project still
// has expo-updates enabled. EAS builds never set this.
const FORCE_LOCAL_NOTES =
  process.env.EXPO_PUBLIC_SHOW_RELEASE_NOTES === "3";

/**
 * Returns the signature of the build that is currently running.
 *
 * - OTA bundle: `update:<updateId>` — a new publish shows the sheet once.
 * - Local Release build with updates disabled: `release:<notesId>` — lets the
 *   developer see the same sheet without publishing an OTA.
 * - EAS build running its embedded bundle (fresh install): null, so a first
 *   install does not get a "what's new" sheet.
 */
function currentSignature(): string | null {
  if (FORCE_LOCAL_NOTES) return `release:${RELEASE_NOTES_ID}`;

  try {
    if (Updates.isEnabled) {
      if (Updates.isEmbeddedLaunch || !Updates.updateId) return null;
      return `update:${Updates.updateId}`;
    }
    return `release:${RELEASE_NOTES_ID}`;
  } catch {
    // expo-updates unavailable (web preview / unusual build): keep the local
    // behaviour so the sheet can still be tested.
    return `release:${RELEASE_NOTES_ID}`;
  }
}

/**
 * Shows the “What’s New” sheet automatically after an update. Settings has a
 * separate manual entry that always opens the same modal.
 */
export default function ReleaseNotesGate() {
  const segments = useSegments();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useUserStore((state) => state.user);

  const [visible, setVisible] = useState(false);
  const checkedRef = useRef(false);

  const onBoard = !!user?.onboarded_at || !!user?.onboarding_skipped_at;
  const blockedRoute =
    segments[0] === "(auth)" ||
    segments[0] === "onboarding" ||
    segments[0] === "checkout" ||
    segments[0] === "checkout-success";

  useEffect(() => {
    if (checkedRef.current) return;
    if (!isAuthenticated || !user || !onBoard || blockedRoute) return;

    const signature = currentSignature();
    if (!signature) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        let lastSeen: string | null = null;
        try {
          lastSeen = await SecureStore.getItemAsync(STORAGE_KEY);
        } catch {
          // Keychain unavailable: show once per session.
        }

        if (cancelled || lastSeen === signature) {
          if (!cancelled) checkedRef.current = true;
          return;
        }

        checkedRef.current = true;
        setVisible(true);
      })();
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [blockedRoute, isAuthenticated, onBoard, user]);

  const closeForGood = async () => {
    setVisible(false);

    const signature = currentSignature();
    if (!signature) return;

    try {
      await SecureStore.setItemAsync(STORAGE_KEY, signature);
    } catch {
      // Best effort; the sheet simply appears again next launch.
    }
  };

  // Deliberately does NOT touch SecureStore: the sheet comes back next launch.
  const remindLater = () => {
    setVisible(false);
  };

  return (
    <ReleaseNotesModal
      visible={visible}
      onClose={() => void closeForGood()}
      onRemindLater={remindLater}
    />
  );
}
