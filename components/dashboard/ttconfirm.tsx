import { useAppTheme } from "@/hooks/use-theme-color";
import type { TikTokLookupResult } from "@/lib/tiktok";
import { FontAwesome5, Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

const ERROR_COLOR = "#FF6B6B";

type ContentProps = {
  result: TikTokLookupResult;
  /** True while the connection is being saved after the user confirms. */
  confirming?: boolean;
  /** Error from the connect request, shown above the confirm button. */
  error?: string | null;
  onConfirm: () => void;
  /** Returns to the handle input. */
  onDismiss: () => void;
  /** Re-runs the lookup (used by the error state's "Try again"). */
  onRetry?: () => void;
  /**
   * Card width. The standalone dialog caps it to the window; the Settings
   * sheet passes "100%" so the card fills the sheet it is already inside.
   */
  width?: number | `${number}%`;
};

type Props = {
  visible: boolean;
  result: TikTokLookupResult | null;
} & Omit<ContentProps, "result" | "width">;

function initialsFor(profile: {
  username: string;
  displayName?: string | null;
}) {
  const source = profile.displayName?.trim() || profile.username;
  return source.slice(0, 2).toUpperCase();
}

/**
 * The confirmation card itself — no Modal, no backdrop.
 *
 * Rendered two ways:
 *   - inside `TikTokConfirmDialog` (onboarding), as its own presented Modal
 *   - directly inside the Connect TikTok bottom sheet (settings)
 *
 * The second form exists because iOS cannot present a sibling Modal on top of
 * another presented Modal: the sheet was swallowing the dialog, so confirming
 * a handle did nothing at all.
 */
export function TikTokConfirmContent({
  result,
  confirming = false,
  error,
  onConfirm,
  onDismiss,
  onRetry,
  width = "100%",
}: ContentProps) {
  const { theme, isDark } = useAppTheme();
  const [avatarFailed, setAvatarFailed] = useState(false);

  // A new lookup means a new avatar URL.
  useEffect(() => {
    setAvatarFailed(false);
  }, [result]);

  return (
    <View
      style={[
        styles.card,
        {
          width,
          backgroundColor: theme.surface,
          boxShadow: isDark
            ? "0px 0px 18px #0000004d"
            : "0px 0px 18px #8681814d",
        },
      ]}
    >
      <Pressable
        onPress={onDismiss}
        disabled={confirming}
        hitSlop={10}
        style={({ pressed }) => [
          styles.closeButton,
          { opacity: pressed || confirming ? 0.4 : 0.7 },
        ]}
      >
        <Ionicons name="close" size={18} color={theme.onSurfaceVariant} />
      </Pressable>

      {result.ok ? (
        <>
          <View style={styles.avatarWrap}>
            {result.profile.avatarUrl && !avatarFailed ? (
              <Image
                source={{ uri: result.profile.avatarUrl }}
                style={[styles.avatar, { borderColor: theme.outline }]}
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <View
                style={[
                  styles.avatar,
                  styles.avatarFallback,
                  {
                    backgroundColor: theme.surfaceVariant,
                    borderColor: theme.outline,
                  },
                ]}
              >
                <Text
                  style={[styles.avatarInitials, { color: theme.primary }]}
                >
                  {initialsFor(result.profile)}
                </Text>
              </View>
            )}
            <View
              style={[
                styles.avatarBadge,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.outline,
                },
              ]}
            >
              <FontAwesome5
                name="tiktok"
                size={12}
                color={theme.onSurface}
              />
            </View>
          </View>

          <Text style={[styles.title, { color: theme.onSurface }]}>
            Is this your account?
          </Text>
          <Text style={[styles.subtitle, { color: theme.onSurfaceVariant }]}>
            We found this TikTok profile. Connect it so EchoStream can read your
            live comments out loud.
          </Text>

          <View
            style={[
              styles.identity,
              {
                backgroundColor: theme.surfaceVariant,
                borderColor: theme.outline,
              },
            ]}
          >
            <Text
              style={[styles.handle, { color: theme.onSurface }]}
              numberOfLines={1}
            >
              @{result.profile.username}
            </Text>
            {result.profile.displayName ? (
              <Text
                style={[styles.displayName, { color: theme.onSurfaceVariant }]}
                numberOfLines={1}
              >
                {result.profile.displayName}
              </Text>
            ) : null}
          </View>

          {error ? (
            <View
              style={[
                styles.inlineError,
                {
                  backgroundColor: `${ERROR_COLOR}12`,
                  borderColor: `${ERROR_COLOR}30`,
                },
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={15}
                color={ERROR_COLOR}
              />
              <Text
                style={[styles.inlineErrorText, { color: theme.onSurface }]}
              >
                {error}
              </Text>
            </View>
          ) : null}

          <Pressable
            onPress={onConfirm}
            disabled={confirming}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.primary,
                opacity: pressed || confirming ? 0.85 : 1,
              },
            ]}
          >
            {confirming ? (
              <ActivityIndicator size="small" color={theme.buttonText} />
            ) : (
              <Ionicons
                name="checkmark"
                size={17}
                color={theme.buttonText}
              />
            )}
            <Text
              style={[styles.primaryButtonText, { color: theme.buttonText }]}
            >
              {confirming ? "Connecting…" : "Yes, connect"}
            </Text>
          </Pressable>

          <Pressable
            onPress={onDismiss}
            disabled={confirming}
            style={({ pressed }) => [
              styles.ghostButton,
              { opacity: pressed || confirming ? 0.5 : 1 },
            ]}
          >
            <Text
              style={[styles.ghostButtonText, { color: theme.onSurfaceVariant }]}
            >
              Not me
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          <View
            style={[
              styles.errorIcon,
              { backgroundColor: `${ERROR_COLOR}1F` },
            ]}
          >
            <Ionicons
              name="alert-circle-outline"
              size={30}
              color={ERROR_COLOR}
            />
          </View>

          <Text style={[styles.title, { color: theme.onSurface }]}>
            Couldn&apos;t connect
          </Text>
          <Text style={[styles.subtitle, { color: theme.onSurfaceVariant }]}>
            {result.message}
          </Text>

          <Pressable
            onPress={() => {
              if (onRetry) onRetry();
              else onDismiss();
            }}
            disabled={confirming}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.primary,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons name="refresh" size={16} color={theme.buttonText} />
            <Text
              style={[styles.primaryButtonText, { color: theme.buttonText }]}
            >
              Try again
            </Text>
          </Pressable>

          <Pressable
            onPress={onDismiss}
            style={({ pressed }) => [
              styles.ghostButton,
              { opacity: pressed ? 0.5 : 1 },
            ]}
          >
            <Text
              style={[styles.ghostButtonText, { color: theme.onSurfaceVariant }]}
            >
              Cancel
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

/** Standalone modal presentation, used by onboarding where no sheet is open. */
export default function TikTokConfirmDialog({
  visible,
  result,
  confirming = false,
  error,
  onConfirm,
  onDismiss,
  onRetry,
}: Props) {
  const { width } = useWindowDimensions();

  if (!result) return null;

  const cardWidth = Math.min(width - 48, 400);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={confirming ? undefined : onDismiss}
          accessibilityLabel="Close dialog"
        />
        <TikTokConfirmContent
          result={result}
          confirming={confirming}
          error={error}
          onConfirm={onConfirm}
          onDismiss={onDismiss}
          onRetry={onRetry}
          width={cardWidth}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  card: {
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 18,
    alignItems: "center",
    boxShadow: "0px 0px 18px #0000004d",
  },
  closeButton: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarWrap: { marginBottom: 16 },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: { fontSize: 26, fontWeight: "800" },
  avatarBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  errorIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginBottom: 18,
    paddingHorizontal: 4,
  },
  identity: {
    width: "100%",
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    marginBottom: 20,
  },
  handle: { fontSize: 16, fontWeight: "800" },
  displayName: { fontSize: 12.5, marginTop: 3 },
  inlineError: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  primaryButton: {
    width: "100%",
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 9999,
  },
  primaryButtonText: { fontSize: 14, fontWeight: "700" },
  ghostButton: {
    width: "100%",
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  ghostButtonText: { fontSize: 13.5, fontWeight: "600" },
});
