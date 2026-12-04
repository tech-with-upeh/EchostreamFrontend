import PaymentSheet, {
  type PaymentSheetStatus,
} from "@/components/checkout/PaymentSheet";
import OfferCodeSection from "@/components/checkout/OfferCodeSection";
import {
  type BillingInterval,
  formatDate,
  formatPrice,
  getPaidPlan,
  isBillingInterval,
  renewalDate,
} from "@/constants/plans";
import { useAppTheme } from "@/hooks/use-theme-color";
import {
  IAP_IS_MOCKED,
  currentProvider,
  paymentMethodIcon,
  purchaseSubscription,
  restorePurchases,
  subscriptionButtonLabel,
} from "@/lib/iap";
import { getAppleAccountToken, verifyApplePurchase } from "@/lib/api";
import { useCheckoutStore } from "@/store/checkout.store";
import { usePricesStore } from "@/store/prices.store";
import { useUserStore } from "@/store/user.store";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CheckoutScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  // This screen uses depth instead of outlines: cards carry a soft shadow so
  // they lift off the gradient background without a border.
  const cardShadow = {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: isDark ? 8 : 6 },
    shadowOpacity: isDark ? 0.5 : 0.08,
    shadowRadius: isDark ? 16 : 14,
    elevation: isDark ? 8 : 3,
  };
  const params = useLocalSearchParams<{
    plan?: string;
    interval?: string;
  }>();

  const plan = getPaidPlan(params.plan);
  const billing: BillingInterval = isBillingInterval(params.interval)
    ? params.interval
    : "month";

  const applyLocalPlan = useUserStore((state) => state.applyLocalPlan);
  const setLastPurchase = useCheckoutStore((state) => state.setLastPurchase);

  const [sheetVisible, setSheetVisible] = useState(false);
  const [sheetStatus, setSheetStatus] = useState<PaymentSheetStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/pricing");
  };

  const navigateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (navigateTimer.current) clearTimeout(navigateTimer.current);
    },
    [],
  );

  const total = plan ? plan.pricing[billing] : 0;
  const storePrice = usePricesStore((state) =>
    plan ? state.priceFor(plan.id, billing) : null,
  );
  // Show the price StoreKit will charge (local currency). The USD constant is
  // only a fallback for when the store has not answered yet.
  const displayTotal = storePrice ?? formatPrice(total);
  const renewsOn = useMemo(() => renewalDate(billing), [billing]);

  useEffect(() => {
    // Deep links can land here without visiting the pricing screen first.
    void usePricesStore.getState().load();
  }, []);

  if (!plan) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
      >
        <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
        <View style={styles.missing}>
          <Ionicons
            name="alert-circle-outline"
            size={44}
            color={theme.onSurfaceVariant}
          />
          <Text style={[styles.missingTitle, { color: theme.onSurface }]}>
            Plan not found
          </Text>
          <Pressable
            onPress={() => router.replace("/pricing")}
            style={[styles.missingButton, { backgroundColor: theme.primary }]}
          >
            <Text style={[styles.missingButtonText, { color: theme.buttonText }]}>
              Back to plans
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const intervalLabel = billing === "year" ? "Yearly" : "Monthly";
  const priceLabel = displayTotal;

  const finishPurchase = (transactionId: string) => {
    setLastPurchase({
      planId: plan.id,
      planName: plan.name,
      interval: billing,
      total,
      transactionId,
      purchasedAt: new Date().toISOString(),
    });

    applyLocalPlan(plan.id, renewsOn.toISOString());

    navigateTimer.current = setTimeout(() => {
      router.replace({
        pathname: "/checkout-success",
        params: {
          plan: plan.id,
          interval: billing,
          total: String(total),
          transaction: transactionId,
          renewsOn: renewsOn.toISOString(),
        },
      });
    }, 850);
  };

  const handleConfirm = async () => {
    if (sheetStatus === "processing" || sheetStatus === "success") return;

    setErrorMessage(null);
    setSheetStatus("processing");

    try {
      let appAccountToken: string | undefined;
      if (!IAP_IS_MOCKED && currentProvider() === "apple") {
        const token = await getAppleAccountToken();
        appAccountToken = token.app_account_token;
      }

      const result = await purchaseSubscription({
        productId: plan.productIds[billing],
        appAccountToken,
      });

      // Real store purchases must be granted by the backend, never locally.
      // The mock path has no signed transaction, so it stays UI-only.
      if (!IAP_IS_MOCKED && currentProvider() === "apple") {
        if (!result.signedTransactionInfo) {
          throw new Error("The App Store did not return a transaction to verify.");
        }
        await verifyApplePurchase(
          result.signedTransactionInfo,
          result.signedRenewalInfo,
        );
      }

      setSheetStatus("success");
      await Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      );
      finishPurchase(result.transactionId);
    } catch (error) {
      // Cancelling the App Store sheet is not a failure.
      if ((error as { code?: string } | null)?.code === "E_PURCHASE_CANCELLED") {
        setSheetStatus("idle");
        return;
      }
      setSheetStatus("error");
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "The App Store could not complete this purchase.",
      );
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const openSheet = () => {
    setErrorMessage(null);
    setSheetStatus("idle");
    setSheetVisible(true);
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

      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        <LinearGradient
          colors={theme.bgGradient}
          style={StyleSheet.absoluteFillObject}
        />
        <LinearGradient
          colors={[theme.topGlow, "transparent"]}
          style={styles.topGlow}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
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
          Checkout
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Order summary */}
        <View
          style={[styles.card, { backgroundColor: theme.surface }, cardShadow]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardEyebrow, { color: theme.onSurfaceVariant }]}>
              YOUR PLAN
            </Text>
            <Pressable onPress={goBack} hitSlop={8}>
              <Text style={[styles.changeText, { color: theme.primary }]}>
                Change
              </Text>
            </Pressable>
          </View>

          <View style={styles.planRow}>
            <Ionicons name="sparkles" size={20} color={theme.primary} />
            <View style={styles.planInfo}>
              <Text style={[styles.planName, { color: theme.onSurface }]}>
                EchoStream {plan.name}
              </Text>
              <Text
                style={[styles.planMeta, { color: theme.onSurfaceVariant }]}
              >
                {intervalLabel} · renews {formatDate(renewsOn)}
              </Text>
            </View>
            <Text style={[styles.planPrice, { color: theme.onSurface }]}>
              {displayTotal}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.outline }]} />

          <View style={styles.featureList}>
            {plan.features.slice(0, 3).map((feature) => (
              <View key={feature} style={styles.featureRow}>
                <Ionicons
                  name="checkmark-circle"
                  size={15}
                  color={theme.primary}
                />
                <Text
                  style={[
                    styles.featureText,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  {feature}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* App Store offer codes */}
        <OfferCodeSection
          theme={theme}
          isDark={isDark}
          disabled={sheetStatus === "processing"}
        />

        <View style={styles.secureRow}>
          <Ionicons
            name="lock-closed-outline"
            size={13}
            color={theme.onSurfaceVariant}
          />
          <Text style={[styles.secureText, { color: theme.onSurfaceVariant }]}>
            Payments are processed by the App Store. EchoStream never sees your
            card details.
          </Text>
        </View>
      </ScrollView>

      {/* Sticky footer */}
      <View
        style={[
          styles.footer,
          {
            backgroundColor: theme.background,
            borderTopColor: theme.outline,
            paddingBottom: 12,
          },
        ]}
      >
        {/* Price breakdown — pinned directly above the pay button */}
        <View
          style={[
            styles.card,
            styles.footerCard,
            { backgroundColor: theme.surface },
            cardShadow,
          ]}
        >
          <Text style={[styles.cardEyebrow, { color: theme.onSurfaceVariant }]}>
            PRICE DETAILS
          </Text>

          <View style={styles.priceRow}>
            <Text style={[styles.totalLabel, { color: theme.onSurface }]}>
              Total today
            </Text>
            <Text style={[styles.totalValue, { color: theme.onSurface }]}>
              {displayTotal}
            </Text>
          </View>

          <Text style={[styles.billingNote, { color: theme.onSurfaceVariant }]}>
            {`Billed ${billing === "year" ? "yearly" : "monthly"} · renews ${formatDate(renewsOn)}`}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={openSheet}
          style={({ pressed }) => [
            styles.payButton,
            {
              backgroundColor: theme.onSurface,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons
            name={paymentMethodIcon()}
            size={19}
            color={theme.background}
          />
          <Text style={[styles.payButtonText, { color: theme.background }]}>
            {`${subscriptionButtonLabel()} · ${displayTotal}`}
          </Text>
        </Pressable>

        <View style={styles.footerLinks}>
          <Pressable onPress={handleRestore} hitSlop={8} disabled={isRestoring}>
            <Text
              style={[styles.footerLink, { color: theme.onSurfaceVariant }]}
            >
              {isRestoring ? "Restoring…" : "Restore purchases"}
            </Text>
          </Pressable>
          <View style={[styles.footerDot, { backgroundColor: theme.outline }]} />
          <Pressable
            onPress={() =>
              Alert.alert(
                "Subscription terms",
                "Subscriptions renew automatically unless canceled at least 24 hours before the end of the current period. Manage or cancel in your App Store account settings.",
              )
            }
            hitSlop={8}
          >
            <Text
              style={[styles.footerLink, { color: theme.onSurfaceVariant }]}
            >
              Terms
            </Text>
          </Pressable>
        </View>
      </View>

      <PaymentSheet
        visible={sheetVisible}
        status={sheetStatus}
        planName={`EchoStream ${plan.name}`}
        priceLabel={priceLabel}
        intervalLabel={`${intervalLabel} · ${displayTotal}`}
        theme={theme}
        isDark={isDark}
        errorMessage={errorMessage}
        onConfirm={handleConfirm}
        onClose={() => setSheetVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topGlow: {
    position: "absolute",
    top: -80,
    alignSelf: "center",
    width: "125%",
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
  headerSpacer: {
    width: 42,
  },
  scrollContent: {
    padding: 18,
    gap: 14,
    paddingBottom: 28,
  },
  card: {
    borderRadius: 18,
    padding: 16,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  cardEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  changeText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  planRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  planInfo: {
    flex: 1,
  },
  planName: {
    fontSize: 15,
    fontWeight: "700",
  },
  planMeta: {
    fontSize: 11.5,
    marginTop: 3,
  },
  planPrice: {
    fontSize: 17,
    fontWeight: "700",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 14,
  },
  featureList: {
    gap: 8,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  featureText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: "700",
  },
  totalValue: {
    fontSize: 19,
    fontWeight: "700",
  },
  billingNote: {
    fontSize: 11,
    marginTop: 6,
  },
  secureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    paddingHorizontal: 6,
    marginTop: 2,
  },
  secureText: {
    flex: 1,
    fontSize: 10.5,
    lineHeight: 15,
    opacity: 0.85,
  },
  footerCard: {
    marginBottom: 12,
    paddingVertical: 14,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  payButton: {
    minHeight: 54,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  payButtonText: {
    fontSize: 15,
    fontWeight: "700",
  },
  footerLinks: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 10,
  },
  footerLink: {
    fontSize: 11,
    fontWeight: "600",
  },
  footerDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
  },
  missing: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  missingTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  missingButton: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  missingButtonText: {
    fontSize: 14,
    fontWeight: "700",
  },
});
