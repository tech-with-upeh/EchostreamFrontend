import type { Theme } from "@/constants/theme";
import { useAppTheme } from "@/hooks/use-theme-color";
import { ApiError, getSubscriptionManagement } from "@/lib/api";
import type { SubscriptionManagement } from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { useUserStore } from "@/store/user.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const APPLE_SUBSCRIPTIONS_URL = "https://apps.apple.com/account/subscriptions";

type Provider = "apple" | "paystack" | "none" | "unknown";

function humanize(value: string | null | undefined, fallback = "") {
  if (!value) return fallback;
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatInterval(value: string | null | undefined) {
  if (!value) return "—";
  const key = value.toLowerCase();
  if (key === "month" || key === "monthly") return "Monthly";
  if (key === "year" || key === "yearly" || key === "annual") return "Yearly";
  return humanize(value);
}

function cardLabel(management: SubscriptionManagement | null) {
  const details = management?.payment_method_details;
  if (details?.brand && details?.last4) {
    return `${humanize(details.brand)} •••• ${details.last4}`;
  }
  if (details?.last4) return `Card •••• ${details.last4}`;
  return "Saved card";
}

export default function PaymentMethodScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const user = useUserStore((state) => state.user);

  const isPaid = user?.plan === "essential" || user?.plan === "pro";

  const [management, setManagement] = useState<SubscriptionManagement | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(Boolean(user && isPaid));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadManagement = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (mode === "initial") setIsLoading(true);
      else setIsRefreshing(true);
      setError(null);

      try {
        const data = await getSubscriptionManagement();
        setManagement(data);
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.status === 400 || err.status === 404)
        ) {
          // Free plan or an entitlement that is not managed by Paystack
          // (for example an App Store subscription). Infer below.
          setManagement(null);
        } else {
          setError("We couldn't load your saved card details.");
          reportError(err, "Unable to load payment method.");
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!user?.id) return;

    if (!isPaid) {
      setManagement(null);
      setIsLoading(false);
      return;
    }

    void loadManagement("initial");
  }, [user?.id, user?.plan, isPaid, loadManagement]);

  const provider: Provider = management
    ? "paystack"
    : error
      ? "unknown"
      : isPaid
        ? "apple"
        : "none";

  const methodTitle =
    provider === "apple"
      ? "Apple ID"
      : provider === "paystack"
        ? cardLabel(management)
        : provider === "unknown"
          ? "Payment method unavailable"
          : "No active payment method";

  const methodSubtitle =
    provider === "apple"
      ? "In-app purchase · App Store"
      : provider === "paystack"
        ? "Card on file"
        : provider === "unknown"
          ? "We couldn't load your saved card details."
          : "You're on the free Starter plan";

  // App Store guideline 3.1.1: an iOS build must not offer a route to an
  // outside checkout. A subscription bought on the web is still visible here,
  // but the only in-app action is contacting support — the Paystack management
  // link is deliberately not exposed.
  const manageUrl = provider === "apple" ? APPLE_SUBSCRIPTIONS_URL : null;

  const planLabel = humanize(user?.plan, "Starter");
  const renewal = formatDate(user?.subscription_ends_at);
  const billingInterval = formatInterval(management?.interval);
  const rawStatus =
    management?.subscription_status ?? user?.subscription_status ?? "Active";
  const statusLabel =
    provider === "none"
      ? "Free"
      : provider === "unknown"
        ? "Unknown"
        : humanize(rawStatus, "Active");
  const statusColor =
    provider === "none"
      ? theme.onSurfaceVariant
      : provider === "unknown" || /cancel|expire|inactive|non.?renew|past.due|fail/i.test(rawStatus)
        ? "#F59E0B"
        : "#22C55E";

  const openManage = async () => {
    if (provider === "unknown") {
      void loadManagement("initial");
      return;
    }
    if (provider === "none") {
      router.push("/pricing");
      return;
    }

    if (provider === "paystack" && !manageUrl) {
      router.push("/support");
      return;
    }

    if (!manageUrl) return;

    try {
      await Linking.openURL(manageUrl);
    } catch {
      Alert.alert(
        "Unable to open",
        provider === "apple"
          ? "Open the App Store app and go to your Apple ID subscriptions."
          : "Open your subscription management page from your account settings.",
      );
    }
  };

  if (!user) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
      >
        <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
        <View style={styles.loadingScreen}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      </SafeAreaView>
    );
  }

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

      <View style={[styles.header, { borderBottomColor: theme.outline }]}>
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/settings")
          }
          style={styles.backButton}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={22} color={theme.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
          Payment method
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadManagement("refresh")}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        {error ? (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: "#EF444412", borderColor: "#EF444430" },
            ]}
          >
            <Ionicons
              name="alert-circle-outline"
              size={18}
              color="#EF4444"
            />
            <Text style={[styles.errorText, { color: theme.onSurface }]}>
              {error}
            </Text>
            <Pressable
              onPress={() => void loadManagement("initial")}
              hitSlop={8}
            >
              <Text style={[styles.errorAction, { color: theme.primary }]}>
                Retry
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.outline },
          ]}
        >
          {isLoading ? (
            <View style={styles.cardLoading}>
              <ActivityIndicator color={theme.primary} />
              <Text
                style={[
                  styles.cardLoadingText,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Checking your payment method…
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.methodRow}>
                <View
                  style={[
                    styles.methodIcon,
                    {
                      backgroundColor:
                        provider === "none"
                          ? theme.surfaceVariant
                          : `${theme.primary}14`,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      provider === "apple"
                        ? "logo-apple"
                        : provider === "unknown"
                          ? "alert-circle-outline"
                          : "card-outline"
                    }
                    size={24}
                    color={
                      provider === "none" || provider === "unknown"
                        ? theme.onSurfaceVariant
                        : theme.primary
                    }
                  />
                </View>

                <View style={styles.methodText}>
                  <Text
                    style={[styles.methodTitle, { color: theme.onSurface }]}
                    numberOfLines={1}
                  >
                    {methodTitle}
                  </Text>
                  <Text
                    style={[
                      styles.methodSubtitle,
                      { color: theme.onSurfaceVariant },
                    ]}
                  >
                    {methodSubtitle}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: `${statusColor}18` },
                  ]}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: statusColor },
                    ]}
                  />
                  <Text
                    style={[
                      styles.statusText,
                      { color: statusColor },
                    ]}
                  >
                    {statusLabel}
                  </Text>
                </View>
              </View>

              <View
                style={[styles.divider, { backgroundColor: theme.outline }]}
              />

              <InfoRow label="Plan" value={planLabel} theme={theme} />
              <InfoRow
                label="Renews"
                value={provider === "none" ? "—" : renewal}
                theme={theme}
              />
              <InfoRow
                label="Billing"
                value={
                  provider === "paystack"
                    ? billingInterval
                    : provider === "apple"
                      ? "App Store"
                      : "—"
                }
                theme={theme}
              />
              {provider === "paystack" &&
              management?.payment_method_details.bank ? (
                <InfoRow
                  label="Bank"
                  value={management.payment_method_details.bank}
                  theme={theme}
                />
              ) : null}
              {provider === "paystack" &&
              management?.payment_method_details.card_type ? (
                <InfoRow
                  label="Card type"
                  value={humanize(
                    management.payment_method_details.card_type,
                  )}
                  theme={theme}
                />
              ) : null}

              <Pressable
                onPress={() => void openManage()}
                style={({ pressed }) => [
                  styles.manageButton,
                  {
                    backgroundColor:
                      provider === "none" || provider === "unknown"
                        ? theme.surface
                        : theme.primary,
                    borderColor:
                      provider === "none" || provider === "unknown"
                        ? theme.outline
                        : theme.primary,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Ionicons
                  name={
                    provider === "apple"
                      ? "open-outline"
                      : provider === "paystack"
                        ? "headset-outline"
                        : provider === "unknown"
                          ? "refresh"
                          : "sparkles"
                  }
                  size={16}
                  color={
                    provider === "none" || provider === "unknown"
                      ? theme.onSurface
                      : theme.buttonText
                  }
                />
                <Text
                  style={[
                    styles.manageText,
                    {
                      color:
                        provider === "none" ? theme.onSurface : theme.buttonText,
                    },
                  ]}
                >
                  {provider === "apple"
                    ? "Manage in App Store"
                    : provider === "paystack"
                      ? manageUrl
                        ? "Manage subscription"
                        : "Contact support"
                      : provider === "unknown"
                        ? "Retry"
                        : "View plans"}
                </Text>
              </Pressable>
            </>
          )}
        </View>

        {provider === "apple" ? (
          <View
            style={[
              styles.note,
              { backgroundColor: `${theme.primary}0E`, borderColor: theme.outline },
            ]}
          >
            <Ionicons
              name="information-circle-outline"
              size={17}
              color={theme.primary}
            />
            <Text style={[styles.noteText, { color: theme.onSurfaceVariant }]}>
              This subscription is managed in the app. App Store purchases are
              billed through your Apple ID, so your card details never reach
              EchoStream.
            </Text>
          </View>
        ) : null}

        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.outline },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: theme.onSurface }]}>
            About your subscription
          </Text>

          {provider === "paystack" ? (
            <BillingExplainer
              icon="card-outline"
              title="Card on file"
              description={
                manageUrl
                  ? "This subscription is linked to the card shown above. Use Manage subscription to update or cancel it."
                  : "This subscription was purchased outside the app and is billed to the card shown above. Contact support to change or cancel it."
              }
              theme={theme}
            />
          ) : (
            <BillingExplainer
              icon="logo-apple"
              title="App Store billing"
              description="Subscriptions purchased in the app are billed through your Apple ID. Apple handles renewals, cancellations, and refunds. You can manage them in your App Store account settings."
              theme={theme}
            />
          )}
        </View>

        <Pressable
          onPress={() => router.push("/billing-history")}
          style={({ pressed }) => [
            styles.historyRow,
            {
              backgroundColor: theme.surface,
              borderColor: theme.outline,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.historyIcon,
              { backgroundColor: `${theme.primary}14` },
            ]}
          >
            <Ionicons
              name="receipt-outline"
              size={20}
              color={theme.primary}
            />
          </View>
          <View style={styles.historyText}>
            <Text style={[styles.historyTitle, { color: theme.onSurface }]}>
              Billing history
            </Text>
            <Text
              style={[styles.historySubtitle, { color: theme.onSurfaceVariant }]}
            >
              Receipts and past payments
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={theme.onSurfaceVariant}
          />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({
  label,
  value,
  theme,
}: {
  label: string;
  value: string;
  theme: Theme;
}) {
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: theme.onSurfaceVariant }]}>
        {label}
      </Text>
      <Text style={[styles.infoValue, { color: theme.onSurface }]}>
        {value}
      </Text>
    </View>
  );
}

function BillingExplainer({
  icon,
  title,
  description,
  theme,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  theme: Theme;
}) {
  return (
    <View style={styles.explainerRow}>
      <View
        style={[
          styles.explainerIcon,
          { backgroundColor: `${theme.primary}12` },
        ]}
      >
        <Ionicons name={icon} size={18} color={theme.primary} />
      </View>
      <View style={styles.explainerText}>
        <Text style={[styles.explainerTitle, { color: theme.onSurface }]}>
          {title}
        </Text>
        <Text
          style={[
            styles.explainerDescription,
            { color: theme.onSurfaceVariant },
          ]}
        >
          {description}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topGlow: {
    position: "absolute",
    top: -80,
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
  headerSpacer: { width: 42 },
  loadingScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    padding: 18,
    paddingBottom: 44,
    gap: 14,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  errorAction: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  cardLoading: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 34,
    gap: 10,
  },
  cardLoadingText: {
    fontSize: 12,
    fontWeight: "500",
  },
  methodRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  methodIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  methodText: {
    flex: 1,
    minWidth: 0,
  },
  methodTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  methodSubtitle: {
    fontSize: 11.5,
    marginTop: 3,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginLeft: 8,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginRight: 4,
  },
  statusText: {
    fontSize: 9.5,
    fontWeight: "700",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 14,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  infoLabel: {
    fontSize: 12.5,
  },
  infoValue: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  manageButton: {
    marginTop: 14,
    minHeight: 46,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  manageText: {
    fontSize: 13,
    fontWeight: "700",
  },
  note: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  noteText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 17,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 14,
  },
  explainerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
  },
  explainerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  explainerText: {
    flex: 1,
  },
  explainerTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  explainerDescription: {
    fontSize: 11.5,
    lineHeight: 17,
    marginTop: 3,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  historyIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 11,
  },
  historyText: {
    flex: 1,
  },
  historyTitle: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  historySubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
});
