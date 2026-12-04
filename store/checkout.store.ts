import type { BillingInterval, PaidPlanId } from "@/constants/plans";
import { create } from "zustand";

export type CheckoutSummary = {
  planId: PaidPlanId;
  planName: string;
  interval: BillingInterval;
  total: number;
  transactionId: string;
  purchasedAt: string;
};

type CheckoutState = {
  lastPurchase: CheckoutSummary | null;
  setLastPurchase: (purchase: CheckoutSummary) => void;
  clearLastPurchase: () => void;
};

export const useCheckoutStore = create<CheckoutState>((set) => ({
  lastPurchase: null,
  setLastPurchase: (purchase) => set({ lastPurchase: purchase }),
  clearLastPurchase: () => set({ lastPurchase: null }),
}));
