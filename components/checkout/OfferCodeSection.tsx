import type { Theme } from "@/constants/theme";
import { presentOfferCodeRedemption } from "@/lib/iap";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

type Props = {
  theme: Theme;
  isDark?: boolean;
  disabled?: boolean;
};

/**
 * The only discount entry point an App Store purchase can have.
 *
 * Offer codes are configured in App Store Connect and redeemed in Apple's own
 * sheet, which also renders the discounted price and the renewal terms. There
 * is no client-side calculation here on purpose: a locally computed percentage
 * would show a price StoreKit will not charge.
 */
export default function OfferCodeSection({ theme, isDark, disabled }: Props) {
  const [isOpening, setIsOpening] = useState(false);

  const redeem = async () => {
    if (isOpening || disabled) return;
    setIsOpening(true);
    try {
      // Apple's sheet reports success and failure itself, so a successful
      // hand-off needs no follow-up UI.
      await presentOfferCodeRedemption();
    } catch {
      Alert.alert(
        "Offer code",
        "The App Store couldn't open right now. Please try again.",
      );
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Redeem an App Store offer code"
      disabled={disabled || isOpening}
      onPress={redeem}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.surface,
          opacity: disabled ? 0.55 : pressed ? 0.85 : 1,
        },
        {
          shadowColor: "#000",
          shadowOffset: { width: 0, height: isDark ? 8 : 6 },
          shadowOpacity: isDark ? 0.5 : 0.08,
          shadowRadius: isDark ? 16 : 14,
          elevation: isDark ? 8 : 3,
        },
      ]}
    >
      <Ionicons name="logo-apple" size={20} color={theme.primary} />

      <View style={styles.copy}>
        <Text style={[styles.title, { color: theme.onSurface }]}>
          Redeem an App Store offer code
        </Text>
        <Text style={[styles.subtitle, { color: theme.onSurfaceVariant }]}>
          For discounts or free periods from Apple.
        </Text>
      </View>

      {isOpening ? (
        <ActivityIndicator size="small" color={theme.primary} />
      ) : (
        <Ionicons
          name="chevron-forward"
          size={16}
          color={theme.onSurfaceVariant}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 11.5,
    lineHeight: 16,
  },
});
