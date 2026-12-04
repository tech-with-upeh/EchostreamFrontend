import BottomSheet from "@/components/common/bottomSheet";
import type { Theme } from "@/constants/theme";
import { useAppTheme } from "@/hooks/use-theme-color";
import {
  ApiError,
  getPaymentHistory,
  getPaymentReceipt,
} from "@/lib/api";
import type {
  PaymentHistoryItem,
  PaymentReceiptResponse,
} from "@/lib/schema";
import { formatMinorUnits } from "@/lib/money";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type HistorySort = "newest" | "oldest" | "highest";

const PER_PAGE = 20;

const SORTS: { value: HistorySort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "highest", label: "Highest" },
];

function humanize(value: string | null | undefined, fallback = "") {
  if (!value) return fallback;
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusTone(status: string) {
  switch (status.toLowerCase().replaceAll("-", "_")) {
    case "success":
    case "successful":
    case "paid":
      return { label: "Paid", color: "#22C55E" };
    case "pending":
    case "processing":
      return { label: "Pending", color: "#F59E0B" };
    case "refunded":
      return { label: "Refunded", color: "#38BDF8" };
    case "revoked":
      return { label: "Revoked", color: "#EF4444" };
    case "refund_pending":
    case "refund pending":
      return { label: "Refund pending", color: "#F59E0B" };
    case "refund_declined":
    case "refund declined":
    case "refund_failed":
      return { label: "Refund declined", color: "#EF4444" };
    default:
      return { label: "Failed", color: "#EF4444" };
  }
}

function formatAmount(amountMinor: number | null, currency: string) {
  return formatMinorUnits(amountMinor, currency);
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

function formatPlan(plan: string) {
  return `${humanize(plan, "EchoStream")} Plan`;
}

function formatInterval(interval: string | null) {
  if (!interval) return "One-time";
  const key = interval.toLowerCase();
  if (key === "month" || key === "monthly") return "Monthly";
  if (key === "year" || key === "yearly" || key === "annual") return "Yearly";
  return humanize(interval, "One-time");
}

function formatMethod(item: PaymentHistoryItem) {
  const provider = item.provider?.toLowerCase() ?? "";
  if (provider === "apple") return "Apple ID";
  if (item.method_brand && item.method_last4) {
    return `${humanize(item.method_brand)} •••• ${item.method_last4}`;
  }
  if (item.method_last4) return `Card •••• ${item.method_last4}`;
  if (item.method) return humanize(item.method);
  return provider === "paystack" ? "Paystack" : "Payment";
}

function providerLabel(provider: string) {
  const key = provider?.toLowerCase() ?? "";
  if (key === "apple") return "Apple";
  if (key === "paystack") return "Paystack";
  return humanize(provider, "Payment");
}

function providerIcon(provider: string): "logo-apple" | "card-outline" {
  return provider?.toLowerCase() === "apple" ? "logo-apple" : "card-outline";
}

export default function BillingHistoryScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  const [items, setItems] = useState<PaymentHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<HistorySort>("newest");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [receiptVisible, setReceiptVisible] = useState(false);
  const [receiptItem, setReceiptItem] = useState<PaymentHistoryItem | null>(
    null,
  );
  const [receipt, setReceipt] = useState<PaymentReceiptResponse | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const requestId = useRef(0);

  const load = useCallback(
    async (
      targetPage: number,
      targetSort: HistorySort,
      mode: "initial" | "refresh" | "more",
    ) => {
      const id = requestId.current + 1;
      requestId.current = id;

      if (mode === "initial") setIsLoading(true);
      if (mode === "refresh") setIsRefreshing(true);
      if (mode === "more") setIsLoadingMore(true);
      setError(null);

      try {
        const response = await getPaymentHistory(
          targetPage,
          PER_PAGE,
          targetSort,
        );
        if (id !== requestId.current) return;

        setTotal(response.total);
        setPage(targetPage);
        setItems((current) =>
          targetPage === 1 ? response.items : [...current, ...response.items],
        );
      } catch (err) {
        if (id !== requestId.current) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load your billing history.",
        );
        reportError(err, "Unable to load billing history.");
      } finally {
        if (id === requestId.current) {
          setIsLoading(false);
          setIsRefreshing(false);
          setIsLoadingMore(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    void load(1, sort, "initial");
  }, [sort, load]);

  const changeSort = (next: HistorySort) => {
    if (next === sort) return;
    setPage(1);
    setSort(next);
  };

  const refresh = () => {
    setPage(1);
    void load(1, sort, "refresh");
  };

  const loadMore = () => {
    if (isLoading || isLoadingMore || items.length === 0) return;
    if (items.length >= total) return;
    void load(page + 1, sort, "more");
  };

  const openReceipt = async (item: PaymentHistoryItem) => {
    setReceiptItem(item);
    setReceipt(null);
    setReceiptError(null);
    setReceiptVisible(true);
    setReceiptLoading(true);

    try {
      const data = await getPaymentReceipt(item.payment_id);
      setReceipt(data);
    } catch (err) {
      setReceiptError(
        err instanceof ApiError
          ? err.detail
          : "Unable to load this receipt.",
      );
      reportError(err, "Unable to load the payment receipt.");
    } finally {
      setReceiptLoading(false);
    }
  };

  const header = (
    <View>
      <View style={styles.toolbar}>
        <Text style={[styles.toolbarCount, { color: theme.onSurfaceVariant }]}>
          {total} {total === 1 ? "payment" : "payments"}
        </Text>

        <View style={styles.sortRow}>
          {SORTS.map((option) => {
            const active = option.value === sort;
            return (
              <Pressable
                key={option.value}
                onPress={() => changeSort(option.value)}
                style={[
                  styles.sortChip,
                  {
                    backgroundColor: active
                      ? theme.primary
                      : theme.surface,
                    borderColor: active ? theme.primary : theme.outline,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sortChipText,
                    {
                      color: active
                        ? theme.buttonText
                        : theme.onSurfaceVariant,
                    },
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error && items.length > 0 ? (
        <View
          style={[
            styles.inlineError,
            { backgroundColor: "#EF444412", borderColor: "#EF444430" },
          ]}
        >
          <Ionicons
            name="alert-circle-outline"
            size={17}
            color="#EF4444"
          />
          <Text style={[styles.inlineErrorText, { color: theme.onSurface }]}>
            {error}
          </Text>
          <Pressable onPress={refresh} hitSlop={8}>
            <Text style={[styles.inlineErrorAction, { color: theme.primary }]}>
              Retry
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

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
          Billing history
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <PaymentCard
            item={item}
            theme={theme}
            onReceipt={() => void openReceipt(item)}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text
                style={[styles.centerTitle, { color: theme.onSurfaceVariant }]}
              >
                Loading payments…
              </Text>
            </View>
          ) : error ? (
            <View style={styles.centerState}>
              <Ionicons
                name="alert-circle-outline"
                size={40}
                color={theme.onSurfaceVariant}
              />
              <Text style={[styles.centerTitle, { color: theme.onSurface }]}>
                Couldn&apos;t load billing history
              </Text>
              <Text
                style={[styles.centerText, { color: theme.onSurfaceVariant }]}
              >
                {error}
              </Text>
              <Pressable
                onPress={refresh}
                style={({ pressed }) => [
                  styles.stateButton,
                  {
                    borderColor: theme.primary,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Ionicons name="refresh" size={16} color={theme.primary} />
                <Text style={[styles.stateButtonText, { color: theme.primary }]}>
                  Retry
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.centerState}>
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: `${theme.primary}14` },
                ]}
              >
                <Ionicons
                  name="receipt-outline"
                  size={32}
                  color={theme.primary}
                />
              </View>
              <Text style={[styles.centerTitle, { color: theme.onSurface }]}>
                No payments yet
              </Text>
              <Text
                style={[styles.centerText, { color: theme.onSurfaceVariant }]}
              >
                Payments to Echostream will appear here. App Store purchases
                sync after purchase.
              </Text>
              <Pressable
                onPress={() => router.push("/pricing")}
                style={({ pressed }) => [
                  styles.stateButton,
                  {
                    borderColor: theme.primary,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Ionicons name="sparkles" size={16} color={theme.primary} />
                <Text style={[styles.stateButtonText, { color: theme.primary }]}>
                  View plans
                </Text>
              </Pressable>
            </View>
          )
        }
        ListFooterComponent={
          items.length === 0 ? null : (
            <View style={styles.footer}>
              {isLoadingMore ? (
                <ActivityIndicator color={theme.primary} />
              ) : items.length < total ? (
                <Pressable
                  onPress={loadMore}
                  style={({ pressed }) => [
                    styles.loadMore,
                    {
                      borderColor: theme.outline,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[styles.loadMoreText, { color: theme.onSurface }]}
                  >
                    Load more
                  </Text>
                </Pressable>
              ) : (
                <Text
                  style={[styles.footerText, { color: theme.onSurfaceVariant }]}
                >
                  You&apos;re all caught up.
                </Text>
              )}
            </View>
          )
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refresh}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
      />

      <BottomSheet
        visible={receiptVisible}
        title="Receipt"
        icon="receipt-outline"
        onClose={() => setReceiptVisible(false)}
        maxHeight={0.86}
      >
        {receiptLoading ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={theme.primary} />
            <Text
              style={[styles.centerTitle, { color: theme.onSurfaceVariant }]}
            >
              Loading receipt…
            </Text>
          </View>
        ) : receiptError ? (
          <View style={styles.centerState}>
            <Ionicons
              name="alert-circle-outline"
              size={38}
              color={theme.onSurfaceVariant}
            />
            <Text style={[styles.centerTitle, { color: theme.onSurface }]}>
              Couldn&apos;t load this receipt
            </Text>
            <Text
              style={[styles.centerText, { color: theme.onSurfaceVariant }]}
            >
              {receiptError}
            </Text>
          </View>
        ) : receipt ? (
          <View>
            <View style={styles.receiptBrandRow}>
              <View
                style={[
                  styles.receiptBrandIcon,
                  { backgroundColor: `${theme.primary}14` },
                ]}
              >
                <Ionicons
                  name="receipt-outline"
                  size={24}
                  color={theme.primary}
                />
              </View>
              <View style={styles.receiptBrandText}>
                <Text
                  style={[styles.receiptBrand, { color: theme.onSurface }]}
                >
                  EchoStream
                </Text>
                <Text
                  style={[
                    styles.receiptBrandSub,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  Payment receipt
                </Text>
              </View>
              <StatusPill status={receipt.payment.status} />
            </View>

            <View
              style={[
                styles.receiptCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.outline,
                },
              ]}
            >
              <ReceiptRow
                label="Receipt number"
                value={receipt.payment.receipt_number}
                theme={theme}
              />
              <ReceiptRow
                label="Plan"
                value={formatPlan(receipt.payment.plan)}
                theme={theme}
              />
              <ReceiptRow
                label="Billing"
                value={formatInterval(receipt.payment.interval)}
                theme={theme}
              />
              <ReceiptRow
                label="Amount"
                value={formatAmount(
                  receipt.payment.amount_minor,
                  receipt.payment.currency,
                )}
                theme={theme}
              />
              <ReceiptRow
                label="Method"
                value={
                  receiptItem
                    ? formatMethod(receiptItem)
                    : receipt.payment.method
                      ? humanize(receipt.payment.method)
                      : providerLabel(receipt.payment.provider)
                }
                theme={theme}
              />
              <ReceiptRow
                label="Paid on"
                value={formatDate(receipt.payment.paid_at)}
                theme={theme}
              />
              <ReceiptRow
                label="Customer"
                value={`${receipt.customer.name}\n${receipt.customer.email}`}
                theme={theme}
              />
              <ReceiptRow
                label="Reference"
                value={receipt.payment.provider_reference}
                theme={theme}
              />
              <ReceiptRow
                label="Access"
                value={
                  receipt.subscription.starts_at && receipt.subscription.ends_at
                    ? `${formatDate(receipt.subscription.starts_at)} – ${formatDate(
                        receipt.subscription.ends_at,
                      )}`
                    : "—"
                }
                theme={theme}
              />
            </View>

            <Text
              style={[styles.receiptNote, { color: theme.onSurfaceVariant }]}
            >
              Issued by EchoStream on {formatDate(receipt.issued_at)}.
            </Text>
          </View>
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  );
}

function PaymentCard({
  item,
  theme,
  onReceipt,
}: {
  item: PaymentHistoryItem;
  theme: Theme;
  onReceipt: () => void;
}) {
  return (
    <View
      style={[
        styles.paymentCard,
        { backgroundColor: theme.surface, borderColor: theme.outline },
      ]}
    >
      <View style={styles.paymentTopRow}>
        <View
          style={[
            styles.providerIcon,
            { backgroundColor: `${theme.primary}12` },
          ]}
        >
          <Ionicons
            name={providerIcon(item.provider)}
            size={20}
            color={theme.primary}
          />
        </View>

        <View style={styles.paymentTitleBlock}>
          <Text
            style={[styles.paymentTitle, { color: theme.onSurface }]}
            numberOfLines={1}
          >
            {formatPlan(item.plan)}
          </Text>
          <Text
            style={[styles.paymentSubtitle, { color: theme.onSurfaceVariant }]}
          >
            {formatInterval(item.interval)} · {providerLabel(item.provider)}
          </Text>
        </View>

        <Text style={[styles.paymentAmount, { color: theme.onSurface }]}>
          {formatAmount(item.amount_minor, item.currency)}
        </Text>
      </View>

      <View style={[styles.paymentDivider, { backgroundColor: theme.outline }]} />

      <View style={styles.paymentBottomRow}>
        <View style={styles.paymentMeta}>
          <Ionicons
            name="card-outline"
            size={13}
            color={theme.onSurfaceVariant}
          />
          <Text
            style={[styles.paymentMetaText, { color: theme.onSurfaceVariant }]}
            numberOfLines={1}
          >
            {formatMethod(item)}
          </Text>
        </View>

        <StatusPill status={item.status} />

        <Pressable
          onPress={onReceipt}
          hitSlop={8}
          style={({ pressed }) => [
            styles.receiptLink,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Text style={[styles.receiptLinkText, { color: theme.primary }]}>
            Receipt
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.paymentDate, { color: theme.onSurfaceVariant }]}>
        {formatDate(item.paid_at ?? item.created_at)}
      </Text>
    </View>
  );
}

function StatusPill({ status }: { status: string }) {
  const tone = statusTone(status);

  return (
    <View
      style={[styles.statusPill, { backgroundColor: `${tone.color}16` }]}
    >
      <View style={[styles.statusDot, { backgroundColor: tone.color }]} />
      <Text style={[styles.statusText, { color: tone.color }]}>
        {tone.label}
      </Text>
    </View>
  );
}

function ReceiptRow({
  label,
  value,
  theme,
}: {
  label: string;
  value: string;
  theme: Theme;
}) {
  return (
    <View style={styles.receiptRow}>
      <Text style={[styles.receiptLabel, { color: theme.onSurfaceVariant }]}>
        {label}
      </Text>
      <Text style={[styles.receiptValue, { color: theme.onSurface }]}>
        {value}
      </Text>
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
  listContent: {
    padding: 18,
    paddingBottom: 40,
    flexGrow: 1,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  toolbarCount: {
    fontSize: 12,
    fontWeight: "600",
  },
  sortRow: {
    flexDirection: "row",
    gap: 6,
  },
  sortChip: {
    minHeight: 30,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  sortChipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  inlineError: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  inlineErrorAction: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  paymentCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    marginBottom: 10,
  },
  paymentTopRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  providerIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 11,
  },
  paymentTitleBlock: {
    flex: 1,
    minWidth: 0,
  },
  paymentTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  paymentSubtitle: {
    fontSize: 11.5,
    marginTop: 2,
  },
  paymentAmount: {
    fontSize: 15,
    fontWeight: "700",
    marginLeft: 10,
  },
  paymentDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 11,
  },
  paymentBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  paymentMeta: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minWidth: 0,
  },
  paymentMetaText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: "500",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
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
  receiptLink: {
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  receiptLinkText: {
    fontSize: 11,
    fontWeight: "700",
  },
  paymentDate: {
    fontSize: 10.5,
    marginTop: 7,
  },
  centerState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 52,
    gap: 10,
  },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  centerTitle: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  centerText: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: "center",
    maxWidth: 300,
  },
  stateButton: {
    marginTop: 8,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  stateButtonText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  footer: {
    paddingTop: 8,
    paddingBottom: 8,
    alignItems: "center",
  },
  loadMore: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  footerText: {
    fontSize: 11,
    fontWeight: "500",
  },
  receiptBrandRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  receiptBrandIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  receiptBrandText: {
    flex: 1,
    marginLeft: 11,
  },
  receiptBrand: {
    fontSize: 16,
    fontWeight: "800",
  },
  receiptBrandSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  receiptCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  receiptRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
  },
  receiptLabel: {
    fontSize: 11.5,
    flexShrink: 0,
  },
  receiptValue: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: "600",
    textAlign: "right",
  },
  receiptNote: {
    fontSize: 10.5,
    lineHeight: 15,
    textAlign: "center",
    marginTop: 16,
    opacity: 0.8,
  },
});
