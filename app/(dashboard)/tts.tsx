import SegmentedTabs from "@/components/common/SegmentedTabs";
import { useAppTheme } from "@/hooks/use-theme-color";
import { reportError } from "@/store/error.store";
import { useGiftPreferencesStore } from "@/store/giftpref.store";
import { usePreferencesStore } from "@/store/preference.store";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import TtsChatTab from "../../components/dashboard/ttschat";
import TtsGiftTab from "../../components/dashboard/ttsgift";

const { width, height } = Dimensions.get("window");

export default function TtsScreen() {
  const { theme } = useAppTheme();
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState(0);
  const [resetting, setResetting] = useState(false);

  const resetPreferences = usePreferencesStore(
    (state) => state.resetPreferences,
  );
  const fetchGiftspref = useGiftPreferencesStore(
    (state) => state.fetchGiftspref,
  );

  const runReset = async () => {
    if (resetting) return;
    setResetting(true);

    try {
      await resetPreferences();
      // The endpoint also deletes custom per-gift alerts, so refresh the list
      // instead of leaving rows that no longer exist server-side.
      await fetchGiftspref(true);
    } catch (error) {
      reportError(error, "Unable to reset your settings. Please try again.");
    } finally {
      setResetting(false);
    }
  };

  const confirmReset = () => {
    if (resetting) return;

    Alert.alert(t("tts.resetTitle"), t("tts.resetBody"), [
      { text: t("tts.resetCancel"), style: "cancel" },
      {
        text: t("tts.resetConfirm"),
        style: "destructive",
        onPress: () => void runReset(),
      },
    ]);
  };

  return (
    <SafeAreaView
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
        },
      ]}
      edges={["top", "left", "right"]}
    >
      <View style={StyleSheet.absoluteFillObject}>
        <LinearGradient
          colors={theme.bgGradient}
          style={StyleSheet.absoluteFillObject}
        />

        <LinearGradient
          colors={[theme.topGlow, "transparent"]}
          style={styles.topGlow}
        />

        <LinearGradient
          colors={[theme.bottomGlow, "transparent"]}
          style={styles.bottomGlow}
        />
      </View>

      <Animated.View entering={FadeInDown.duration(450)} style={styles.header}>
        <MaterialCommunityIcons
          name="waveform"
          size={20}
          color={theme.primary}
          style={styles.headerIcon}
        />

        <Text
          style={[
            styles.headerTitle,
            {
              color: theme.onSurface,
            },
          ]}
        >
          {t("tts.title")}
        </Text>

        <Pressable
          onPress={confirmReset}
          disabled={resetting}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel={t("tts.reset")}
          style={styles.headerReset}
        >
          {resetting ? (
            <ActivityIndicator size="small" color={theme.onSurfaceVariant} />
          ) : (
            <Ionicons
              name="refresh-outline"
              size={20}
              color={theme.onSurfaceVariant}
            />
          )}
        </Pressable>
      </Animated.View>

      <View style={styles.scrollContent}>
        <Animated.View
          entering={FadeInDown.duration(500).delay(80)}
          style={[
            styles.tabsWrapper,
            {
              backgroundColor: theme.surfaceVariant,
              borderRadius: 25,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.25,
              shadowRadius: 8,
              elevation: 5,
            },
          ]}
        >
          <SegmentedTabs
            tabs={[t("tts.chatTab"), t("tts.giftTab")]}
            activeIndex={activeTab}
            onChange={setActiveTab}
          />
        </Animated.View>

        {activeTab === 0 ? <TtsChatTab /> : <TtsGiftTab />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  topGlow: {
    position: "absolute",
    top: -60,
    alignSelf: "center",
    width: width * 1.2,
    height: height * 0.45,
    borderRadius: width,
  },

  bottomGlow: {
    position: "absolute",
    bottom: -60,
    alignSelf: "center",
    width: width * 1.2,
    height: height * 0.35,
    borderRadius: width,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
  },

  headerIcon: {
    position: "absolute",
    left: 20,
  },

  headerReset: {
    position: "absolute",
    right: 20,
  },

  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 140,
  },

  tabsWrapper: {
    marginBottom: 22,
  },
});
