import { useAppTheme } from "@/hooks/use-theme-color";
import { ApiError } from "@/lib/api";
import {
  connectTikTokProfile,
  lookupTikTokProfile,
  type TikTokLookupResult,
} from "@/lib/tiktok";
import { reportError } from "@/store/error.store";
import { usePreferencesStore } from "@/store/preference.store";
import { useUserStore } from "@/store/user.store";
import { FontAwesome5, Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import TikTokConfirmDialog from "./ttconfirm";

const SPRING = { damping: 16, stiffness: 180, mass: 0.9 };

function formatCooldownDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default function TikTokConnectForm({
  onConnected,
  theme,
}: {
  onConnected: (username: string) => void;
  theme: ReturnType<typeof useAppTheme>["theme"];
}) {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<TikTokLookupResult | null>(null);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const clean = value.trim().replace(/^@/, "");
  const isValid = clean.length >= 2;
  const user = useUserStore((state) => state.user);
  const isPaidUser = user?.plan === "essential" || user?.plan === "pro";
  const lockDate =
    !isPaidUser && user?.can_change_tiktok_username === false
      ? user.tiktok_username_change_available_at
      : null;
  const locked = Boolean(lockDate);
  const scale = useSharedValue(1);
  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  const buttonWidth = isTablet
    ? Math.min(width * 0.55, 420)
    : Math.min(width - 40, 360);

  /*
   * Ask the backend to look the handle up, then show a confirm/error dialog
   * with the real profile. Nothing is persisted until the user confirms.
   */
  const handleSubmit = async () => {
    if (!isValid || submitting || locked) return;

    Keyboard.dismiss();
    setSubmitting(true);
    setConnectError(null);

    try {
      const lookup = await lookupTikTokProfile(clean);
      setResult(lookup);
      setDialogVisible(true);
    } catch (err) {
      reportError(
        err,
        "Couldn't check that TikTok account. Please try again.",
        "tiktok.connect",
      );
      setResult({
        ok: false,
        message:
          "Something went wrong while checking that account. Please try again.",
      });
      setDialogVisible(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async () => {
    if (!result?.ok || confirming || locked) return;

    setConfirming(true);
    setConnectError(null);

    try {
      const connection = await connectTikTokProfile(result.profile.username);

      await Promise.allSettled([
        usePreferencesStore.getState().fetchPreferences(true),
        useUserStore.getState().fetchUser(true),
      ]);

      // The background R2 sync may not have finished yet. Use the profile
      // photo we already resolved so the avatar updates immediately.
      const currentImage = useUserStore.getState().user?.tt_image;
      if (!currentImage || currentImage === connection.tt_image) {
        useUserStore.getState().applyTikTokImage(connection.profile.avatar_url);
      }

      setDialogVisible(false);
      setValue("");
      onConnected(connection.tiktok_username);
    } catch (err) {
      const message =
        err instanceof ApiError && err.detail
          ? err.detail
          : "We couldn't connect that account. Please try again.";
      reportError(err, message, "tiktok.connect");
      setConnectError(message);
    } finally {
      setConfirming(false);
    }
  };

  const handleDismiss = () => {
    if (confirming) return;
    setConnectError(null);
    setDialogVisible(false);
  };

  const { isDark } = useAppTheme();
  return (
    <>
      <View
        style={[
          styles.connectCard,
          {
            backgroundColor: theme.surfaceVariant,
            borderColor: "transparent",
            boxShadow: isDark
              ? "0px 0px 18px #0000004d"
              : "0px 0px 18px #8681814d",
          },
        ]}
      >
        <View style={[styles.connectIcon, { backgroundColor: theme.surface }]}>
          <FontAwesome5 name="tiktok" size={22} color={theme.onSurface} />
        </View>
        <Text style={[styles.connectTitle, { color: theme.onSurface }]}>
          Connect your TikTok
        </Text>
        <Text
          style={[styles.connectSubtitle, { color: theme.onSurfaceVariant }]}
        >
          Enter your TikTok username so we can pull live comments to read out
          with text-to-speech.
        </Text>
        {locked ? (
          <View
            style={[
              styles.cooldownNote,
              { backgroundColor: theme.surface, borderColor: theme.outline },
            ]}
          >
            <Ionicons
              name="lock-closed-outline"
              size={16}
              color={theme.onSurfaceVariant}
            />
            <Text
              style={[
                styles.cooldownText,
                { color: theme.onSurfaceVariant },
              ]}
            >
              Free plans can change their TikTok account once every 7 days.
              You can connect a different account on{" "}
              {formatCooldownDate(lockDate)}.
            </Text>
          </View>
        ) : null}
        <View
          style={[
            styles.connectInputRow,
            { borderColor: theme.outline, backgroundColor: theme.surface },
          ]}
        >
          <Text style={[styles.atSign, { color: theme.onSurfaceVariant }]}>
            @
          </Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder="yourusername"
            placeholderTextColor={theme.onSurfaceVariant}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!submitting}
            style={[styles.connectInput, { color: theme.onSurface }]}
            onSubmitEditing={() => {
              void handleSubmit();
            }}
            returnKeyType="done"
          />
        </View>
        <Animated.View
          style={[
            scaleStyle,
            { width: buttonWidth, maxWidth: "100%", alignSelf: "center" },
          ]}
        >
          <Pressable
            onPress={() => {
              void handleSubmit();
            }}
            onPressIn={() => {
              if (isValid && !submitting && !locked)
                scale.value = withSpring(0.97, SPRING);
            }}
            onPressOut={() => {
              scale.value = withSpring(1, SPRING);
            }}
            disabled={!isValid || submitting || locked}
            style={[
              styles.connectButton,
              {
                backgroundColor: theme.primary,
                opacity: isValid && !submitting && !locked ? 1 : 0.5,
              },
            ]}
          >
            <Text
              style={[styles.connectButtonText, { color: theme.buttonText }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {submitting ? "Connecting…" : "Connect Account"}
            </Text>
            {submitting ? (
              <ActivityIndicator size="small" color={theme.buttonText} />
            ) : (
              <Ionicons
                name="arrow-forward"
                size={16}
                color={theme.buttonText}
              />
            )}
          </Pressable>
        </Animated.View>
      </View>

      <TikTokConfirmDialog
        visible={dialogVisible}
        result={result}
        confirming={confirming}
        error={connectError}
        onConfirm={() => {
          void handleConfirm();
        }}
        onDismiss={handleDismiss}
        onRetry={() => {
          setConnectError(null);
          void handleSubmit();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  connectedHandle: { fontSize: 12, marginTop: 4 },
  connectSection: { marginBottom: 24 },
  connectCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
  },
  connectIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  connectTitle: { fontSize: 17, fontWeight: "700", marginBottom: 6 },
  connectSubtitle: {
    fontSize: 12.5,
    textAlign: "center",
    lineHeight: 18,
    marginBottom: 18,
    paddingHorizontal: 6,
  },
  cooldownNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    width: "100%",
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  cooldownText: { flex: 1, fontSize: 11.5, lineHeight: 17 },
  connectInputRow: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    gap: 4,
  },
  atSign: { fontSize: 14, fontWeight: "700" },
  connectInput: { flex: 1, fontSize: 14, padding: 0 },
  connectButton: {
    width: "100%",
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 9999,
  },
  connectButtonText: { fontSize: 14, fontWeight: "700", flexShrink: 1 },
});
