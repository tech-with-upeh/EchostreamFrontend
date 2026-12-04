export type BillingInterval = "month" | "year";
export type PlanId = "starter" | "essential" | "pro";
export type PaidPlanId = Exclude<PlanId, "starter">;

export type Plan = {
  id: PlanId;
  name: string;
  tagline: string;
  features: string[];
  /** Price in USD. Starter is always free. */
  pricing: Record<BillingInterval, number>;
  /** App Store Connect product identifiers, used by expo-iap. */
  productIds: Record<BillingInterval, string>;
  popular?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    tagline: "Everything you need to try EchoStream.",
    features: [
      "Live comments read aloud",
      "Message filters & spam protection",
      "Audience controls",
      "3 custom gift sound alerts",
      "System sound alerts",
    ],
    pricing: { month: 0, year: 0 },
    productIds: { month: "", year: "" },
  },
  {
    id: "essential",
    name: "Essential",
    tagline: "For creators going live every day.",
    features: [
      "Everything in Starter",
      "Upload custom alert sounds",
      "10 custom gift sound alerts",
    ],
    pricing: { month: 4.99, year: 49.99 },
    productIds: {
      month: "com.utechit.echostreams.essential.monthly",
      year: "com.utechit.echostreams.essential.yearly",
    },
    popular: true,
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "For studios and high-volume streamers.",
    features: [
      "Everything in Essential",
      "AI voice cloning",
      "Premium Fish Audio voices",
      "Unlimited gift sound alerts",
    ],
    pricing: { month: 10.99, year: 109.99 },
    productIds: {
      month: "com.utechit.echostreams.pro.monthly",
      year: "com.utechit.echostreams.pro.yearly",
    },
  },
];

export const PAID_PLANS = PLANS.filter(
  (plan): plan is Plan & { id: PaidPlanId } =>
    plan.id === "essential" || plan.id === "pro",
);

export function getPlan(id: string | undefined): Plan | undefined {
  return PLANS.find((plan) => plan.id === id);
}

export function getPaidPlan(
  id: string | undefined,
): (Plan & { id: PaidPlanId }) | undefined {
  return PAID_PLANS.find((plan) => plan.id === id);
}

export function isBillingInterval(
  value: string | undefined,
): value is BillingInterval {
  return value === "month" || value === "year";
}

export function formatPrice(value: number): string {
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

export function perMonthLabel(
  plan: Plan,
  interval: BillingInterval,
): string {
  if (interval === "month") return `${formatPrice(plan.pricing.month)}/mo`;
  return `${formatPrice(plan.pricing.year / 12)}/mo`;
}

export function renewalDate(interval: BillingInterval, from = new Date()): Date {
  const next = new Date(from);
  if (interval === "year") {
    next.setFullYear(next.getFullYear() + 1);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  return next;
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
