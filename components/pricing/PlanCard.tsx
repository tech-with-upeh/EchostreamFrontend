import {
  type BillingInterval,
  type Plan,
  formatPrice,
  perMonthLabel,
} from "@/constants/plans";
import type { Theme } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

const PLAN_RANK: Record<string, number> = {
  starter: 0,
  essential: 1,
  pro: 2,
};

type Props = {
  plan: Plan;
  interval: BillingInterval;
  currentPlan: string | undefined;
  theme: Theme;
  isDark: boolean;
  wide?: boolean;
  /**
   * True until the first-run wizard is finished. The Starter card is then the
   * "set this up for free" button instead of a disabled "Included free".
   */
  onboardingIncomplete?: boolean;
  /** Localised price from StoreKit. Falls back to the USD constant when null. */
  displayPrice?: string | null;
  onSelect: (plan: Plan) => void;
};

export default function PlanCard({
  plan,
  interval,
  currentPlan,
  theme,
  isDark,
  wide,
  onboardingIncomplete = false,
  displayPrice,
  onSelect,
}: Props) {
  const isCurrent = currentPlan === plan.id;
  const isStarter = plan.id === "starter";
  const isPopular = plan.popular === true;

  const price = plan.pricing[interval];
  const periodLabel = isStarter ? "/forever" : interval === "year" ? "/yr" : "/mo";

  const currentRank = PLAN_RANK[currentPlan ?? "starter"] ?? 0;
  const planRank = PLAN_RANK[plan.id] ?? 0;
  const isDowngrade = planRank < currentRank;
  const isUpgrade = planRank > currentRank;

  // Free plan + unfinished setup: the card is an entry point, not a dead end.
  const freeSetupPending = isStarter && onboardingIncomplete;

  const disabled = freeSetupPending
    ? isDowngrade
    : isCurrent || isStarter || isDowngrade;

  let ctaLabel = `Choose ${plan.name}`;
  if (freeSetupPending) ctaLabel = "Continue with Starter";
  else if (isCurrent) ctaLabel = "Current plan";
  else if (isStarter) ctaLabel = "Included free";
  else if (isDowngrade) ctaLabel = "Manage in Settings";
  else if (isUpgrade) ctaLabel = `Upgrade to ${plan.name}`;

  const showAnnualNote =
    !isStarter && interval === "year" && plan.pricing.month > 0;

  return (
    <View
      style={[
        styles.wrapper,
        wide && styles.wrapperWide,
        isPopular && !isStarter && styles.popularLift,
      ]}
    >
      {isPopular ? (
        <View
          style={[styles.popularBadge, { backgroundColor: theme.primary }]}
        >
          <Ionicons name="sparkles" size={10} color={theme.buttonText} />
          <Text
            style={[styles.popularBadgeText, { color: theme.buttonText }]}
          >
            MOST POPULAR
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.surface,
            borderColor: isPopular ? `${theme.primaryDim}55` : theme.outline,
          },
          isPopular &&
            isDark && {
              shadowColor: theme.primary,
              shadowOpacity: 0.18,
              shadowRadius: 22,
              shadowOffset: { width: 0, height: 10 },
              elevation: 8,
            },
        ]}
      >
        <Text
          style={[
            styles.planName,
            { color: isPopular ? theme.primary : theme.onSurface },
          ]}
        >
          {plan.name}
        </Text>

        <Text
          style={[styles.tagline, { color: theme.onSurfaceVariant }]}
          numberOfLines={2}
        >
          {plan.tagline}
        </Text>

        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: theme.onSurface }]}>
            {displayPrice ?? formatPrice(price)}
          </Text>
          <Text style={[styles.period, { color: theme.onSurfaceVariant }]}>
            {periodLabel}
          </Text>
        </View>

        <Text style={[styles.priceNote, { color: theme.onSurfaceVariant }]}>
          {isStarter
            ? "No card required"
            : showAnnualNote
              ? `${perMonthLabel(plan, "year")} · billed ${displayPrice ?? formatPrice(price)} yearly`
              : "Cancel anytime"}
        </Text>

        <View style={[styles.divider, { backgroundColor: theme.outline }]} />

        <View style={styles.features}>
          {plan.features.map((feature) => (
            <View key={feature} style={styles.featureRow}>
              <View
                style={[
                  styles.checkCircle,
                  {
                    backgroundColor: isPopular
                      ? theme.primary
                      : `${theme.primaryDim}33`,
                  },
                ]}
              >
                <Ionicons
                  name="checkmark"
                  size={10}
                  color={isPopular ? theme.buttonText : theme.primary}
                />
              </View>
              <Text
                style={[styles.featureText, { color: theme.onSurfaceVariant }]}
              >
                {feature}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.buttonWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onSelect(plan)}
            style={({ pressed }) => [
              styles.button,
              {
                borderColor: isPopular ? theme.primary : theme.outline,
                opacity: pressed && !disabled ? 0.85 : 1,
              },
              disabled && { opacity: 0.55 },
            ]}
          >
            {isPopular ? (
              <LinearGradient
                colors={[theme.primary, theme.primaryDim]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.buttonContent}
              >
                <Text style={[styles.buttonText, { color: theme.buttonText }]}>
                  {ctaLabel}
                </Text>
                <Ionicons
                  name="arrow-forward"
                  size={15}
                  color={theme.buttonText}
                />
              </LinearGradient>
            ) : (
              <View style={styles.buttonContent}>
                <Text style={[styles.buttonText, { color: theme.onSurface }]}>
                  {ctaLabel}
                </Text>
                {!disabled ? (
                  <Ionicons
                    name="arrow-forward"
                    size={15}
                    color={theme.primary}
                  />
                ) : null}
              </View>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    minWidth: 0,
    position: "relative",
  },
  wrapperWide: {
    flex: 1,
  },
  popularLift: {
    transform: [{ translateY: -10 }],
  },
  popularBadge: {
    position: "absolute",
    top: -11,
    alignSelf: "center",
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  popularBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  card: {
    minHeight: 430,
    borderRadius: 18,
    borderWidth: 1,
    padding: 22,
  },
  planName: {
    fontSize: 18,
    fontWeight: "700",
  },
  tagline: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
    minHeight: 34,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginTop: 14,
  },
  price: {
    fontSize: 38,
    fontWeight: "500",
    letterSpacing: -1.4,
  },
  period: {
    fontSize: 13,
    marginLeft: 5,
  },
  priceNote: {
    fontSize: 11,
    marginTop: 2,
    minHeight: 15,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 18,
  },
  features: {
    gap: 12,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },
  checkCircle: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  featureText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  buttonWrap: {
    marginTop: "auto",
    paddingTop: 24,
  },
  button: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  buttonContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  buttonText: {
    fontSize: 13,
    fontWeight: "700",
  },
});
