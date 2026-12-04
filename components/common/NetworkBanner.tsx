import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import {
  getNetworkStatus,
  subscribeNetwork,
  type NetworkStatus,
} from "@/lib/network";
import { registerDevicePushToken } from "@/lib/usePushNotifications";
import { useUserStore } from "@/store/user.store";

const BACK_ONLINE_MS = 3500;

/**
 * Slim bar shown while the app cannot reach the backend, plus a short
 * confirmation when it comes back. Also re-runs the work that failed silently
 * while offline (push registration, profile refresh).
 */
export default function NetworkBanner() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const status = useSyncExternalStore<NetworkStatus>(
    subscribeNetwork,
    getNetworkStatus,
    () => "unknown",
  );

  const [showRecovered, setShowRecovered] = useState(false);
  const previous = useRef<NetworkStatus>(status);
  const fetchUser = useUserStore((state) => state.fetchUser);

  useEffect(() => {
    const was = previous.current;
    previous.current = status;

    if (!(was === "offline" && status === "online")) return;

    setShowRecovered(true);
    void registerDevicePushToken().catch(() => {});
    void fetchUser(true).catch(() => {});

    const timer = setTimeout(() => setShowRecovered(false), BACK_ONLINE_MS);
    return () => clearTimeout(timer);
  }, [status, fetchUser]);

  const offline = status === "offline";
  if (!offline && !showRecovered) return null;

  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(220)}
      style={[
        styles.bar,
        {
          top: insets.top + 6,
          backgroundColor: offline ? "#B42318" : "#0F766E",
        },
      ]}
      pointerEvents="none"
    >
      <View style={styles.content}>
        <Ionicons
          name={offline ? "cloud-offline-outline" : "checkmark-circle-outline"}
          size={15}
          color="#FFFFFF"
        />
        <Text style={styles.label}>
          {offline ? t("network.offline") : t("network.backOnline")}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 14,
    right: 14,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    zIndex: 9998,
    shadowColor: "#000000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  label: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700" },
});
