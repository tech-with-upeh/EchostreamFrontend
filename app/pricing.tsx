import BillingToggle from "@/components/pricing/BillingToggle";
import PlanCard from "@/components/pricing/PlanCard";
import {
  type BillingInterval,
  type Plan,
  PLANS,
  formatPrice,
  getPlan,
} from "@/constants/plans";
import { useAppTheme } from "@/hooks/use-theme-color";
import { restorePurchases } from "@/lib/iap";
import { usePricesStore } from "@/store/prices.store";
import { useUserStore } from "@/store/user.store";
import type { Theme } from "@/constants/theme";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function PricingScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const user = useUserStore((state) => state.user);

  const [billingInterval, setBillingInterval] = useState<BillingInterval>("month");
  const priceFor = usePricesStore((state) => state.priceFor);

  useEffect(() => {
    // StoreKit prices override the USD constants so the amount shown is the
    // amount charged, in the user's currency.
    void usePricesStore.getState().load();
  }, []);
  const [isRestoring, setIsRestoring] = useState(false);

  const isWide = width >= 780;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(dashboard)");
  };

  const handleSelect = (plan: Plan) => {
    if (plan.id === "starter") {
      // Staying free is a valid choice, not a no-op: finish the wizard so the
      // account leaves with a voice and a connected TikTok.
      router.replace("/onboarding");
      return;
    }
    router.push(`/checkout?plan=${plan.id}&interval=${billingInterval}`);
  };

  const handleRestore = async () => {
    if (isRestoring) return;
    setIsRestoring(true);
    try {
      const restored = await restorePurchases();
      Alert.alert(
        "Restore purchases",
        restored
          ? "Your subscription has been restored."
          : "No previous purchases were found for this Apple ID.",
      );
    } catch {
      Alert.alert("Restore purchases", "Unable to restore right now. Try again.");
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* Atmospheric background */}
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        <LinearGradient
          colors={theme.bgGradient}
          style={StyleSheet.absoluteFillObject}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
        />
        <LinearGradient
          colors={[theme.topGlow, "transparent"]}
          style={styles.topAmbientGlow}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
        />
        <LinearGradient
          colors={[theme.bottomGlow, "transparent"]}
          style={styles.bottomAmbientGlow}
          start={{ x: 0.5, y: 1 }}
          end={{ x: 0.5, y: 0 }}
        />
      </View>

      {/* Header */}
      <View style={[styles.header, { borderBottomColor: theme.outline }]}>
        <Pressable
          onPress={goBack}
          style={styles.backButton}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={22} color={theme.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
          Plans
        </Text>
        <Pressable
          onPress={handleRestore}
          style={styles.restoreButton}
          hitSlop={8}
          disabled={isRestoring}
        >
          {isRestoring ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : (
            <Text style={[styles.restoreText, { color: theme.primary }]}>
              Restore
            </Text>
          )}
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          isWide ? styles.scrollContentWide : styles.scrollContentNarrow,
        ]}
      >
        {/* Brand */}
        <View style={styles.brandRow}>
          <MaterialCommunityIcons
            name="waveform"
            size={26}
            color={theme.primary}
          />
          <Text style={[styles.brandText, { color: theme.onSurfaceVariant }]}>
            ECHOSTREAM AI
          </Text>
        </View>

        {/* Heading */}
        <View style={styles.hero}>
          <Text style={[styles.heading, { color: theme.onSurface }]}>
            Your stream.
          </Text>
          <Text style={[styles.headingAccent, { color: theme.primary }]}>
            Turned up.
          </Text>
          <Text style={[styles.subtitle, { color: theme.onSurfaceVariant }]}>
            Pick the plan that matches how often you go live. Upgrade or cancel
            whenever you need.
          </Text>
        </View>

        <BillingToggle
          value={billingInterval}
          onChange={setBillingInterval}
          theme={theme}
        />

        {/* Plans */}
        <View
          style={[
            styles.plans,
            isWide ? styles.plansWide : styles.plansNarrow,
          ]}
        >
          {PLANS.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              interval={billingInterval}
              currentPlan={user?.plan}
              theme={theme}
              isDark={isDark}
              wide={isWide}
              onboardingIncomplete={!user?.onboarded_at}
              displayPrice={priceFor(plan.id, billingInterval)}
              onSelect={handleSelect}
            />
          ))}
        </View>

        {/* Trust row */}
        <View style={styles.trustRow}>
          <TrustItem
            icon="shield-checkmark-outline"
            label="Secure Apple payment"
            theme={theme}
          />
          <TrustItem
            icon="refresh-outline"
            label="Cancel anytime"
            theme={theme}
          />
          <TrustItem
            icon="flash-outline"
            label="Instant access"
            theme={theme}
          />
        </View>

        {/* Redeem */}
        <Pressable
          onPress={() =>
            Alert.alert(
              "Redeem a code",
              "Offer codes are created and redeemed through Apple. You can also redeem one from the checkout screen.",
            )
          }
          style={({ pressed }) => [
            styles.redeemRow,
            { opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Ionicons name="gift-outline" size={15} color={theme.primaryDim} />
          <Text style={[styles.redeemText, { color: theme.primaryDim }]}>
            Have an offer code? Redeem it at checkout
          </Text>
        </Pressable>

        <Text style={[styles.legal, { color: theme.onSurfaceVariant }]}>
          Payment will be charged to your Apple ID account at confirmation of
          purchase. Subscriptions automatically renew unless canceled at least
          24 hours before the end of the current period. Your account is charged
          for renewal within 24 hours before the period ends. Manage or cancel
          in your App Store account settings. Prices shown in USD;{" "}
          {formatPrice(getPlan("essential")?.pricing.year ?? 0)}/year for Essential and{" "}
          {formatPrice(getPlan("pro")?.pricing.year ?? 0)}/year for Pro.
        </Text>

        <Text style={[styles.legal, { color: theme.onSurfaceVariant }]}>
          By continuing, you agree to our{" "}
          <Text
            style={[styles.legalLink, { color: theme.primary }]}
            onPress={() => router.push("/legal/terms")}
            accessibilityRole="link"
          >
            Terms of Service
          </Text>{" "}
          and{" "}
          <Text
            style={[styles.legalLink, { color: theme.primary }]}
            onPress={() => router.push("/legal/privacy")}
            accessibilityRole="link"
          >
            Privacy Policy
          </Text>
          .
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function TrustItem({
  icon,
  label,
  theme,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  theme: Theme;
}) {
  return (
    <View style={styles.trustItem}>
      <Ionicons name={icon} size={16} color={theme.primary} />
      <Text style={[styles.trustText, { color: theme.onSurfaceVariant }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topAmbientGlow: {
    position: "absolute",
    top: -90,
    alignSelf: "center",
    width: "125%",
    height: 420,
    borderRadius: 400,
  },
  bottomAmbientGlow: {
    position: "absolute",
    bottom: -110,
    alignSelf: "center",
    width: "130%",
    height: 380,
    borderRadius: 400,
  },
  header: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  restoreButton: {
    minWidth: 62,
    height: 42,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  restoreText: {
    fontSize: 13,
    fontWeight: "700",
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
    paddingBottom: 48,
  },
  scrollContentWide: {
    paddingTop: 36,
    paddingHorizontal: 24,
  },
  scrollContentNarrow: {
    paddingTop: 24,
    paddingHorizontal: 18,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 20,
  },
  brandText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.6,
  },
  hero: {
    alignItems: "center",
    maxWidth: 560,
    marginBottom: 24,
  },
  heading: {
    fontSize: 36,
    lineHeight: 41,
    fontWeight: "400",
    letterSpacing: -1.1,
    textAlign: "center",
  },
  headingAccent: {
    fontSize: 36,
    lineHeight: 41,
    fontWeight: "700",
    letterSpacing: -1.1,
    textAlign: "center",
  },
  subtitle: {
    marginTop: 12,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
    maxWidth: 440,
  },
  plans: {
    width: "100%",
    maxWidth: 1000,
    marginTop: 34,
  },
  plansWide: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 16,
  },
  plansNarrow: {
    flexDirection: "column",
    gap: 22,
  },
  trustRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 18,
    marginTop: 34,
    paddingHorizontal: 8,
  },
  trustItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  trustText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  redeemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 22,
  },
  redeemText: {
    fontSize: 12,
    fontWeight: "600",
  },
  legal: {
    marginTop: 20,
    maxWidth: 620,
    paddingHorizontal: 8,
    fontSize: 9.5,
    lineHeight: 14,
    textAlign: "center",
    opacity: 0.7,
  },
  legalLink: {
    textDecorationLine: "underline",
    fontWeight: "700",
  },
});
