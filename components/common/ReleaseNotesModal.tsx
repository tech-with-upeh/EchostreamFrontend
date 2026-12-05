import { useAppTheme } from "@/hooks/use-theme-color";
import { RELEASE_NOTES } from "@/lib/release-notes";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import React from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

type ReleaseNotesModalProps = {
  visible: boolean;
  /** Close button. For the automatic gate this also marks the update as seen. */
  onClose: () => void;
  /**
   * Optional "Remind me later". The automatic gate passes this so the sheet
   * returns next launch; Settings omits it because it is already manual.
   */
  onRemindLater?: () => void;
};

/**
 * "What's New" sheet.
 *
 * Shown automatically after an OTA by ``ReleaseNotesGate`` and opened manually
 * from Settings. The list lives in ``lib/release-notes.ts``.
 */
export default function ReleaseNotesModal({
  visible,
  onClose,
  onRemindLater,
}: ReleaseNotesModalProps) {
  const { theme } = useAppTheme();
  const { height } = useWindowDimensions();

  const listMaxHeight = Math.min(320, Math.max(180, height * 0.36));
  const dismissFromBackdrop = onRemindLater ?? onClose;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={dismissFromBackdrop}
    >
      <View style={styles.root}>
        <BlurView
          intensity={70}
          tint="dark"
          experimentalBlurMethod="dimezisBlurView"
          style={StyleSheet.absoluteFill}
        />
        <Pressable
          style={[StyleSheet.absoluteFill, styles.scrim]}
          onPress={dismissFromBackdrop}
          accessibilityLabel="Close release notes"
        />

        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              maxHeight: height * 0.9,
            },
          ]}
        >
          <Image
            source={require("../../assets/images/icon.png")}
            style={styles.logo}
          />

          <Text
            style={[styles.eyebrow, { color: theme.onSurfaceVariant }]}
          >
            {RELEASE_NOTES.eyebrow}
          </Text>

          <Text style={[styles.title, { color: theme.onSurface }]}>
            {RELEASE_NOTES.title}
          </Text>

          <Text
            style={[styles.sectionLabel, { color: theme.onSurfaceVariant }]}
          >
            {"WHAT'S NEW"}
          </Text>

          <View
            style={[
              styles.listCard,
              {
                backgroundColor: theme.surfaceVariant,
                maxHeight: listMaxHeight,
              },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.listContent}
            >
              {RELEASE_NOTES.items.map((item) => (
                <View key={item} style={styles.itemRow}>
                  <Ionicons
                    name="checkmark-circle"
                    size={18}
                    color={theme.primary}
                  />
                  <Text
                    style={[styles.itemText, { color: theme.onSurface }]}
                  >
                    {item}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>

          <Pressable
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeButton,
              {
                backgroundColor: theme.primary,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text
              style={[styles.closeButtonText, { color: theme.buttonText }]}
            >
              Close
            </Text>
          </Pressable>

          {onRemindLater ? (
            <Pressable onPress={onRemindLater} style={styles.laterButton}>
              <Text
                style={[
                  styles.laterButtonText,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                Remind me later
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
    paddingVertical: 40,
  },
  scrim: {
    backgroundColor: "rgba(0, 0, 0, 0.42)",
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.38,
    shadowRadius: 32,
    elevation: 18,
  },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignSelf: "center",
    marginBottom: 14,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1.6,
    textTransform: "uppercase",
    textAlign: "center",
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 6,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
    marginTop: 22,
    marginBottom: 8,
  },
  listCard: {
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  listContent: {
    paddingVertical: 8,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 7,
  },
  itemText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "500",
  },
  closeButton: {
    marginTop: 18,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  closeButtonText: {
    fontSize: 14,
    fontWeight: "700",
  },
  laterButton: {
    marginTop: 6,
    paddingVertical: 10,
    alignItems: "center",
  },
  laterButtonText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
});
