import {
  formatDate,
  formatPrice,
  getPaidPlan,
  isBillingInterval,
} from "@/constants/plans";
import { useAppTheme } from "@/hooks/use-theme-color";
import { useCheckoutStore } from "@/store/checkout.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeInUp, ZoomIn } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CheckoutSuccessScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{
    plan?: string;
    interval?: string;
    total?: string;
    transaction?: string;
    renewsOn?: string;
  }>();

  const lastPurchase = useCheckoutStore((state) => state.lastPurchase);
  const plan = getPaidPlan(params.plan);
  const interval = isBillingInterval(params.interval) ? params.interval : "month";

  const planName = plan?.name ?? lastPurchase?.planName ?? "Premium";
  const total = Number(params.total ?? lastPurchase?.total ?? 0);
  const transaction = params.transaction ?? lastPurchase?.transactionId ?? "";
  const renewsOn = params.renewsOn
    ? new Date(params.renewsOn)
    : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const intervalLabel = interval === "year" ? "Yearly" : "Monthly";

  const goToDashboard = () => {
    router.replace("/(dashboard)");
  };

  const viewReceipt = () => {
    Alert.alert(
      "Receipt",
      [
        `EchoStream ${planName}`,
        `${intervalLabel} subscription`,
        `Total: ${formatPrice(total)}`,
        `Renews: ${formatDate(renewsOn)}`,
        transaction ? `Transaction: ${transaction}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        <LinearGradient
          colors={theme.bgGradient}
          style={StyleSheet.absoluteFillObject}
        />
        <LinearGradient
          colors={[theme.topGlow, "transparent"]}
          style={styles.glow}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
        />
      </View>

      <View style={styles.topBar}>
        <Pressable onPress={goToDashboard} hitSlop={8}>
          <Text style={[styles.doneText, { color: theme.onSurfaceVariant }]}>
            Done
          </Text>
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <Animated.View
          entering={ZoomIn.springify().damping(14)}
          style={[styles.checkOuter, { backgroundColor: `${theme.primary}1F` }]}
        >
          <View style={[styles.checkInner, { backgroundColor: theme.primary }]}>
            <Ionicons name="checkmark" size={44} color={theme.buttonText} />
          </View>
        </Animated.View>

        <Animated.View entering={FadeInUp.delay(160).duration(420)}>
          <Text style={[styles.eyebrow, { color: theme.primary }]}>
            PURCHASE COMPLETE
          </Text>
          <Text style={[styles.title, { color: theme.onSurface }]}>
            Welcome to {planName}.
          </Text>
          <Text style={[styles.subtitle, { color: theme.onSurfaceVariant }]}>
            Your subscription is active. Your new plan is ready on the
            dashboard.
          </Text>
        </Animated.View>

        <Animated.View
          entering={FadeInUp.delay(260).duration(420)}
          style={[
            styles.summaryCard,
            { backgroundColor: theme.surface, borderColor: theme.outline },
          ]}
        >
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: theme.onSurfaceVariant }]}>
              Plan
            </Text>
            <Text style={[styles.summaryValue, { color: theme.onSurface }]}>
              EchoStream {planName}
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
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: theme.onSurfaceVariant }]}>
              Renews
            </Text>
            <Text style={[styles.summaryValue, { color: theme.onSurface }]}>
              {formatDate(renewsOn)}
            </Text>
          </View>
          <View style={[styles.divider, { backgroundColor: theme.outline }]} />
          <View style={styles.summaryRow}>
            <Text style={[styles.totalLabel, { color: theme.onSurface }]}>
              Paid today
            </Text>
            <Text style={[styles.totalValue, { color: theme.onSurface }]}>
              {formatPrice(total)}
            </Text>
          </View>
        </Animated.View>

        <Animated.View
          entering={FadeInUp.delay(360).duration(420)}
          style={styles.actions}
        >
          <Pressable
            accessibilityRole="button"
            onPress={goToDashboard}
            style={({ pressed }) => [
              styles.primaryButton,
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <LinearGradient
              colors={[theme.primary, theme.primaryDim]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryGradient}
            >
              <Text style={[styles.primaryText, { color: theme.buttonText }]}>
                Go to Dashboard
              </Text>
              <Ionicons
                name="arrow-forward"
                size={17}
                color={theme.buttonText}
              />
            </LinearGradient>
          </Pressable>

          <Pressable
            onPress={viewReceipt}
            style={({ pressed }) => [
              styles.secondaryButton,
              {
                borderColor: theme.outline,
                backgroundColor: theme.surface,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Ionicons name="receipt-outline" size={17} color={theme.onSurface} />
            <Text style={[styles.secondaryText, { color: theme.onSurface }]}>
              View receipt
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              Alert.alert(
                "Manage subscription",
                "Subscription management will open from your App Store account settings.",
              )
            }
            style={styles.manageLink}
          >
            <Text style={[styles.manageText, { color: theme.onSurfaceVariant }]}>
              Manage subscription
            </Text>
          </Pressable>
        </Animated.View>

        <Text style={[styles.legal, { color: theme.onSurfaceVariant }]}>
          {Platform.OS === "ios"
            ? "A receipt has been sent to your Apple ID. You can cancel anytime in Settings."
            : "A receipt has been sent to your email. You can cancel anytime in Settings."}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  glow: {
    position: "absolute",
    top: -80,
    alignSelf: "center",
    width: "130%",
    height: 420,
    borderRadius: 420,
  },
  topBar: {
    height: 48,
    alignItems: "flex-end",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  doneText: {
    fontSize: 14,
    fontWeight: "700",
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 44,
  },
  checkOuter: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  checkInner: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.6,
    textAlign: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.7,
    textAlign: "center",
    marginTop: 8,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 10,
    maxWidth: 340,
  },
  summaryCard: {
    width: "100%",
    maxWidth: 440,
    marginTop: 26,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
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
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 2,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: "700",
  },
  totalValue: {
    fontSize: 18,
    fontWeight: "700",
  },
  actions: {
    width: "100%",
    maxWidth: 440,
    marginTop: 22,
    gap: 10,
  },
  primaryButton: {
    borderRadius: 14,
    overflow: "hidden",
  },
  primaryGradient: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryButton: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: "600",
  },
  manageLink: {
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  manageText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  legal: {
    marginTop: 18,
    fontSize: 10.5,
    lineHeight: 15,
    textAlign: "center",
    maxWidth: 320,
    opacity: 0.7,
  },
});
