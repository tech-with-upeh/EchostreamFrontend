import {
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  openRedeemOfferCode,
  requestPurchase,
  type Purchase,
} from "expo-iap";
import { Platform } from "react-native";

import { verifyApplePurchase } from "@/lib/api";
import { PLANS } from "@/constants/plans";

/**
 * In-app-purchase adapter with a provider split.
 *
 * Apple is the first real provider; Google Play is the same shape so adding it
 * later is a new branch here, not a rewrite of the checkout screen.
 *
 * The screens only talk to this module. The store returns a signed transaction
 * and the *backend* is the only side allowed to grant access.
 *
 * Set `EXPO_PUBLIC_IAP_MOCK=true` to keep the UI usable in Expo Go, where no
 * StoreKit exists.
 */
export const IAP_IS_MOCKED = process.env.EXPO_PUBLIC_IAP_MOCK === "true";

export type PurchaseProvider = "apple" | "google";
export type PurchaseEnvironment = "Sandbox" | "Production";

export type PurchaseResult = {
  provider: PurchaseProvider;
  transactionId: string;
  productId: string;
  purchaseDate: string;
  environment: PurchaseEnvironment;
  /** Apple: the JWS StoreKit gave us. The backend verifies it. */
  signedTransactionInfo?: string;
  /** Apple: optional renewal-info JWS. */
  signedRenewalInfo?: string;
};

export type PurchaseParams = {
  productId: string;
  /** Stable per-user token so Apple can correlate the transaction. */
  appAccountToken?: string;
};

const PROCESSING_MS = 1500;

let connected = false;

async function ensureConnection() {
  if (connected) return;
  await initConnection();
  connected = true;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function mockTransactionId() {
  return `2000000${Math.floor(Math.random() * 900000 + 100000)}`;
}

export function currentProvider(): PurchaseProvider {
  return Platform.OS === "ios" ? "apple" : "google";
}

/**
 * Product ids are the same string on both stores for now; the backend maps
 * them to a plan/interval. Keep the mapping in one place if that changes.
 */
export function storeProductId(productId: string): string {
  return productId;
}

/**
 * StoreKit exposes the signed transaction as `purchaseToken` on iOS (unified
 * with Android's purchase token). Guard against a token that is not a JWS.
 */
function signedTransactionOf(purchase: Purchase): string | undefined {
  const token = purchase.purchaseToken;
  if (typeof token !== "string") return undefined;
  return token.split(".").length === 3 ? token : undefined;
}

function environmentOf(purchase: Purchase): PurchaseEnvironment {
  const value = String(
    (purchase as { environmentIOS?: string | null }).environmentIOS ?? "",
  ).toLowerCase();
  return value === "sandbox" ? "Sandbox" : "Production";
}

function toResult(purchase: Purchase): PurchaseResult {
  return {
    provider: currentProvider(),
    transactionId: String(purchase.id ?? purchase.transactionDate ?? ""),
    productId: purchase.productId,
    purchaseDate: new Date(purchase.transactionDate ?? Date.now()).toISOString(),
    environment: environmentOf(purchase),
    signedTransactionInfo: signedTransactionOf(purchase),
  };
}

function isCancellation(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === ErrorCode.UserCancelled || /cancel/i.test(String(code ?? ""));
}

export async function purchaseSubscription(
  params: PurchaseParams,
): Promise<PurchaseResult> {
  if (IAP_IS_MOCKED) {
    await wait(PROCESSING_MS);
    return {
      provider: currentProvider(),
      transactionId: mockTransactionId(),
      productId: params.productId,
      purchaseDate: new Date().toISOString(),
      environment: __DEV__ ? "Sandbox" : "Production",
    };
  }

  await ensureConnection();

  let purchase: Purchase | Purchase[] | null;
  try {
    purchase = await requestPurchase({
      request: {
        apple: {
          sku: params.productId,
          appAccountToken: params.appAccountToken ?? null,
        },
      },
      type: "subs",
    });
  } catch (error) {
    if (isCancellation(error)) {
      const cancelled = new Error("Purchase cancelled");
      (cancelled as { code?: string }).code = "E_PURCHASE_CANCELLED";
      throw cancelled;
    }
    throw error;
  }

  const resolved = Array.isArray(purchase) ? purchase[0] : purchase;
  if (!resolved) {
    const cancelled = new Error("Purchase cancelled");
    (cancelled as { code?: string }).code = "E_PURCHASE_CANCELLED";
    throw cancelled;
  }

  // StoreKit keeps returning the transaction until it is finished, so this
  // must happen even if the backend verification below fails.
  await finishTransaction({ purchase: resolved, isConsumable: false });

  return toResult(resolved);
}

/**
 * Restore an existing subscription and let the backend grant access.
 *
 * Returns the newest purchase, or null when there is nothing to restore.
 */
export async function restorePurchases(): Promise<PurchaseResult | null> {
  if (IAP_IS_MOCKED) {
    await wait(900);
    return null;
  }

  await ensureConnection();
  const purchases = await getAvailablePurchases();
  const newest = [...(purchases ?? [])]
    .filter((purchase) => Boolean(purchase.productId))
    .sort(
      (a, b) => Number(b.transactionDate ?? 0) - Number(a.transactionDate ?? 0),
    )[0];

  if (!newest) return null;

  const result = toResult(newest);
  if (result.signedTransactionInfo) {
    // The backend is the only side allowed to grant access.
    await verifyApplePurchase(result.signedTransactionInfo);
  }
  return result;
}

/**
 * Opens the App Store offer-code redemption sheet. Offer codes are configured
 * in App Store Connect; this is the only Apple-supported way to reduce the
 * App Store charge, and Apple applies the discount itself, never the client.
 */
export async function presentOfferCodeRedemption(): Promise<void> {
  if (IAP_IS_MOCKED) {
    await wait(600);
    return;
  }
  await ensureConnection();
  await openRedeemOfferCode();
}

export function subscriptionButtonLabel(): string {
  if (currentProvider() === "apple") return "Subscribe with Apple";
  return "Subscribe with Google Play";
}

export function paymentMethodIcon(): "logo-apple" | "logo-google" | "card-outline" {
  if (currentProvider() === "apple") return "logo-apple";
  if (currentProvider() === "google") return "logo-google";
  return "card-outline";
}

/**
 * Localised price strings straight from the store, keyed by product id.
 *
 * The pricing screen used to render hardcoded USD. That is fine in the US
 * storefront and wrong everywhere else: a Nigerian or German customer would see
 * dollars while the store charges naira or euros, and any price change in App
 * Store Connect would leave the app lying.
 *
 * Returns an empty object when the store is unreachable, so callers fall back
 * to the constants rather than showing nothing.
 */
export async function fetchSubscriptionPrices(): Promise<Record<string, string>> {
  if (IAP_IS_MOCKED) return {};

  const skus = PLANS.flatMap((plan) => Object.values(plan.productIds)).filter(
    Boolean,
  );
  if (!skus.length) return {};

  try {
    await initConnection();
    const products = await fetchProducts({ skus, type: "subs" });
    const prices: Record<string, string> = {};

    for (const product of products ?? []) {
      const displayPrice = (product as { displayPrice?: string }).displayPrice;
      if (product.id && displayPrice) prices[product.id] = displayPrice;
    }

    return prices;
  } catch {
    return {};
  }
}
