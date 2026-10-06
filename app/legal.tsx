import { useAppTheme } from "@/hooks/use-theme-color";
import { getLegal } from "@/lib/api";
import { reportError } from "@/store/error.store";
import React, { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import Markdown from "react-native-markdown-renderer";
import { SafeAreaView } from "react-native-safe-area-context";

export default function LegalScreen() {
  const { theme } = useAppTheme();
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);
  const [markdown, setMarkdown] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setIsLoading(true);
      setIsError(false);
      try {
        const source = await getLegal();
        if (!cancelled) setMarkdown(source ?? "");
      } catch (err) {
        if (cancelled) return;
        reportError(err, "Unable to load the legal documents.");
        setIsError(true);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const markdownStyles = {
    body: { fontSize: 14, lineHeight: 22 },
    heading1: {
      color: theme.onSurface,
      fontSize: 22,
      fontWeight: "800",
      marginVertical: 12,
    },
    heading2: {
      color: theme.onSurface,
      fontSize: 18,
      fontWeight: "700",
      marginTop: 16,
      marginBottom: 8,
    },
    heading3: {
      color: theme.onSurface,
      fontSize: 15,
      fontWeight: "700",
      marginTop: 12,
      marginBottom: 6,
    },
    strong: { fontWeight: "700" },
    bullet_list: { marginVertical: 6 },
    paragraph: { marginBottom: 12 },
    link: { color: theme.primary },
  } as const;

  return (
    <SafeAreaView style={[styles.container]} edges={["top", "left", "right"]}>
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} />
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: theme.onSurfaceVariant }]}>
            We couldn't load this page.
          </Text>
          <Pressable
            onPress={() => setReloadKey((k) => k + 1)}
            style={({ pressed }) => [
              styles.retryButton,
              { backgroundColor: theme.primary, opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Text style={[styles.retryText, { color: theme.buttonText }]}>
              Try again
            </Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <Markdown>{markdown}</Markdown>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  content: { padding: 20, paddingBottom: 40 },
  errorText: { fontSize: 14, marginBottom: 16, textAlign: "center" },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
  },
  retryText: { fontSize: 14, fontWeight: "700" },
});
