import type { Theme } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import React from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInUp, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type PaymentSheetStatus = "idle" | "processing" | "success" | "error";

type Props = {
  visible: boolean;
  status: PaymentSheetStatus;
  planName: string;
  priceLabel: string;
  intervalLabel: string;
  theme: Theme;
  isDark: boolean;
  errorMessage?: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

export default function PaymentSheet({
  visible,
  status,
  planName,
  priceLabel,
  intervalLabel,
  theme,
  isDark,
  errorMessage,
  onConfirm,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const isIOS = Platform.OS === "ios";
  const busy = status === "processing" || status === "success";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      <View style={styles.root}>
        <BlurView
          intensity={Platform.OS === "ios" ? 32 : 18}
          tint={isDark ? "dark" : "light"}
          style={StyleSheet.absoluteFill}
        />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!busy) onClose();
          }}
        />

        <Animated.View
          entering={FadeIn.duration(180)}
          exiting={FadeOut.duration(150)}
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.outline,
              paddingBottom: Math.max(insets.bottom, 18) + 8,
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.outline }]} />

          <Animated.View entering={FadeInUp.duration(260)}>
            <View style={styles.header}>
              <View
                style={[
                  styles.appleBadge,
                  { backgroundColor: theme.onSurface },
                ]}
              >
                <Ionicons
                  name={isIOS ? "logo-apple" : "card-outline"}
                  size={26}
                  color={theme.background}
                />
              </View>
              <Text style={[styles.headerEyebrow, { color: theme.onSurfaceVariant }]}>
                {isIOS ? "App Store" : "Secure checkout"}
              </Text>
              <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
                Confirm subscription
              </Text>
            </View>

            <View
              style={[
                styles.summary,
                {
                  backgroundColor: theme.surfaceVariant,
                  borderColor: theme.outline,
                },
              ]}
            >
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: theme.onSurfaceVariant }]}>
                  Plan
                </Text>
                <Text style={[styles.summaryValue, { color: theme.onSurface }]}>
                  {planName}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: theme.onSurfaceVariant }]}>
                  Billing
                </Text>
                <Text style={[styles.summaryValue, { color: theme.onSurface }]}>
                  {intervalLabel}
                </Text>
              </View>
              <View style={[styles.summaryDivider, { backgroundColor: theme.outline }]} />
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryTotalLabel, { color: theme.onSurface }]}>
                  Total
                </Text>
                <Text style={[styles.summaryTotal, { color: theme.onSurface }]}>
                  {priceLabel}
                </Text>
              </View>
            </View>

            {status === "idle" ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={onConfirm}
                  style={({ pressed }) => [
                    styles.confirmButton,
                    {
                      backgroundColor: theme.primary,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.confirmText, { color: theme.buttonText }]}>
                    Pay now
                  </Text>
                </Pressable>

                <Pressable onPress={onClose} style={styles.cancelButton}>
                  <Text style={[styles.cancelText, { color: theme.onSurfaceVariant }]}>
                    Cancel
                  </Text>
                </Pressable>
              </>
            ) : null}

            {status === "processing" ? (
              <View style={styles.statusBlock}>
                <ActivityIndicator size="large" color={theme.primary} />
                <Text style={[styles.statusTitle, { color: theme.onSurface }]}>
                  {isIOS ? "Contacting the App Store…" : "Processing payment…"}
                </Text>
                <Text style={[styles.statusText, { color: theme.onSurfaceVariant }]}>
                  Don&apos;t close the app.
                </Text>
              </View>
            ) : null}

            {status === "success" ? (
              <View style={styles.statusBlock}>
                <View
                  style={[styles.successCircle, { backgroundColor: `${theme.primary}22` }]}
                >
                  <Ionicons name="checkmark" size={30} color={theme.primary} />
                </View>
                <Text style={[styles.statusTitle, { color: theme.onSurface }]}>
                  Purchase complete
                </Text>
                <Text style={[styles.statusText, { color: theme.onSurfaceVariant }]}>
                  Unlocking {planName}…
                </Text>
              </View>
            ) : null}

            {status === "error" ? (
              <View style={styles.statusBlock}>
                <Ionicons name="alert-circle" size={34} color="#FF5A5F" />
                <Text style={[styles.statusTitle, { color: theme.onSurface }]}>
                  Payment didn&apos;t go through
                </Text>
                <Text style={[styles.statusText, { color: theme.onSurfaceVariant }]}>
                  {errorMessage ?? "Please try again in a moment."}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={onConfirm}
                  style={({ pressed }) => [
                    styles.confirmButton,
                    styles.errorButton,
                    {
                      backgroundColor: theme.primary,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.confirmText, { color: theme.buttonText }]}>
                    Try again
                  </Text>
                </Pressable>
                <Pressable onPress={onClose} style={styles.cancelButton}>
                  <Text style={[styles.cancelText, { color: theme.onSurfaceVariant }]}>
                    Cancel
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <Text style={[styles.legal, { color: theme.onSurfaceVariant }]}>
              {isIOS
                ? "Payment is charged to your Apple ID at confirmation. The subscription renews automatically unless canceled at least 24 hours before the period ends. Manage or cancel in Settings."
                : "Payment is charged at confirmation. The subscription renews automatically unless canceled before the period ends. Manage or cancel in Settings."}
            </Text>
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 16,
  },
  header: {
    alignItems: "center",
  },
  appleBadge: {
    width: 54,
    height: 54,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  headerEyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "700",
    marginTop: 3,
  },
  summary: {
    marginTop: 18,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryLabel: {
    fontSize: 13,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: "600",
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
  },
  summaryTotalLabel: {
    fontSize: 15,
    fontWeight: "700",
  },
  summaryTotal: {
    fontSize: 17,
    fontWeight: "700",
  },
  confirmButton: {
    minHeight: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
  },
  confirmText: {
    fontSize: 15,
    fontWeight: "700",
  },
  cancelButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: "600",
  },
  statusBlock: {
    alignItems: "center",
    paddingTop: 22,
    gap: 8,
  },
  successCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  errorButton: {
    // `statusBlock` centres its children, so the button has to opt into
    // stretching or it collapses to the width of its label.
    alignSelf: "stretch",
    marginTop: 22,
    paddingHorizontal: 24,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  statusText: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 18,
    paddingHorizontal: 10,
  },
  legal: {
    fontSize: 10,
    lineHeight: 15,
    textAlign: "center",
    marginTop: 18,
    opacity: 0.7,
  },
});
