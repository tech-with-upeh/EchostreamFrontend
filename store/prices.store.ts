import { create } from "zustand";

import { PLANS, type BillingInterval, type Plan } from "@/constants/plans";
import { fetchSubscriptionPrices } from "@/lib/iap";

/**
 * Store-provided subscription prices.
 *
 * The plans in `constants/plans.ts` carry USD fallbacks. When StoreKit answers,
 * these take over so the app shows the price the user will actually be charged,
 * in their own currency, without an app update every time a tier changes.
 */

type PricesState = {
  /** product id → localised price string, e.g. "$49.99", "₦62,000", "€54,99". */
  prices: Record<string, string>;
  loading: boolean;
  loaded: boolean;
  load: () => Promise<void>;
  /** Localised price for a plan/interval, or null when the store has not answered. */
  priceFor: (planId: Plan["id"], interval: BillingInterval) => string | null;
};

export const usePricesStore = create<PricesState>((set, get) => ({
  prices: {},
  loading: false,
  loaded: false,

  load: async () => {
    if (get().loading || get().loaded) return;

    set({ loading: true });
    try {
      const prices = await fetchSubscriptionPrices();
      set({ prices, loaded: true });
    } catch {
      // Keep the currency fallback rather than blocking the screen.
      set({ loaded: true });
    } finally {
      set({ loading: false });
    }
  },

  priceFor: (planId, interval) => {
    const plan = PLANS.find((candidate) => candidate.id === planId);
    const productId = plan?.productIds[interval];
    if (!productId) return null;
    return get().prices[productId] ?? null;
  },
}));
