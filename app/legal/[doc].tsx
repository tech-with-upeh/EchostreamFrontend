import LegalMarkdown from "@/components/legal/LegalMarkdown";
import { useAppTheme } from "@/hooks/use-theme-color";
import { getPrivacyPolicy, getTermsOfService } from "@/lib/api";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { reportError } from "@/store/error.store";

/**
 * Full-screen legal document.
 *
 * App Store guideline 3.1.2 requires the subscription screen to link to the
 * Terms of Use and the Privacy Policy. Opening the API's Markdown in Safari
 * would show raw text, so this renders it in-app with the same component the
 * Settings sheets use.
 */
export default function LegalDocumentScreen() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const isTerms = doc === "terms";
  const title = isTerms ? "Terms of Service" : "Privacy Policy";

  const router = useRouter();
  const { theme } = useAppTheme();

  const [content, setContent] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setContent(null);
    setFailed(false);

    void (async () => {
      try {
        const text = isTerms ? await getTermsOfService() : await getPrivacyPolicy();
        if (!cancelled) setContent(text);
      } catch (error) {
        reportError(error, `Unable to load the ${title}.`);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isTerms, title]);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
      edges={["top", "left", "right", "bottom"]}
    >
      <View style={[styles.header, { borderBottomColor: theme.outline }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [
            styles.backButton,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={theme.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
          {title}
        </Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {content ? (
          <LegalMarkdown markdown={content} />
        ) : failed ? (
          <View style={styles.state}>
            <Ionicons
              name="alert-circle-outline"
              size={38}
              color={theme.onSurfaceVariant}
            />
            <Text style={[styles.stateTitle, { color: theme.onSurface }]}>
              Couldn&apos;t load the {title}
            </Text>
            <Text style={[styles.stateText, { color: theme.onSurfaceVariant }]}>
              Check your connection and try again.
            </Text>
          </View>
        ) : (
          <View style={styles.state}>
            <ActivityIndicator color={theme.primary} />
            <Text style={[styles.stateText, { color: theme.onSurfaceVariant }]}>
              Loading {title}…
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 16, fontWeight: "700" },
  content: { paddingHorizontal: 20, paddingVertical: 20, paddingBottom: 48 },
  state: { alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 10 },
  stateTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  stateText: { fontSize: 13, lineHeight: 19, textAlign: "center" },
});
