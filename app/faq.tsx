import { useAppTheme } from "@/hooks/use-theme-color";
import { getHelpArticles } from "@/lib/api";
import type { HelpArticleSummary } from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function FaqScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const { slug } = useLocalSearchParams<{ slug?: string }>();

  const [articles, setArticles] = useState<HelpArticleSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      try {
        const fetched = await getHelpArticles(
          slug ? { category: slug, limit: 100 } : { limit: 100 },
        );
        if (active) setArticles(fetched);
      } catch (error) {
        console.error("Error loading FAQ articles:", error);
        reportError(error, "Unable to load FAQ articles.");
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [slug]);

  const headerTitle = useMemo(() => {
    if (!slug) return "FAQ";
    return articles[0]?.category_title ?? "Category Articles";
  }, [slug, articles]);

  if (isLoading) {
    return (
      <SafeAreaView
        style={[styles.safeContainer, { backgroundColor: theme.background }]}
      >
        <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const renderItem = ({ item }: { item: HelpArticleSummary }) => (
    <Pressable
      style={[
        styles.articleCard,
        { backgroundColor: theme.surface, borderColor: theme.outline },
      ]}
      onPress={() => router.push(`/article?slug=${item.slug}`)}
    >
      <View
        style={[
          styles.articleIcon,
          { backgroundColor: `${theme.primary}14` },
        ]}
      >
        <Ionicons name="help-circle-outline" size={22} color={theme.primary} />
      </View>
      <View style={styles.articleContent}>
        <Text style={[styles.articleTitle, { color: theme.onSurface }]}>
          {item.title}
        </Text>
        <Text
          style={[styles.articleSubtitle, { color: theme.onSurfaceVariant }]}
          numberOfLines={1}
        >
          {item.category_title}
        </Text>
      </View>
      <Ionicons
        name="chevron-forward"
        size={18}
        color={theme.onSurfaceVariant}
      />
    </Pressable>
  );

  return (
    <SafeAreaView
      style={[styles.safeContainer, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* Header */}
      <View style={[styles.header, { borderBottomColor: theme.outline }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backButton}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={22} color={theme.onSurface} />
        </Pressable>

        <Text
          style={[styles.headerTitle, { color: theme.onSurface }]}
          numberOfLines={1}
        >
          {headerTitle}
        </Text>

        <View style={styles.headerSpacer} />
      </View>

      {/* Articles list */}
      <FlatList
        data={articles}
        renderItem={renderItem}
        keyExtractor={(item) => item.slug}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons
              name="document-text-outline"
              size={40}
              color={theme.onSurfaceVariant}
            />
            <Text style={[styles.emptyText, { color: theme.onSurfaceVariant }]}>
              No articles here yet.
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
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
  headerSpacer: {
    width: 42,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    padding: 20,
    paddingBottom: 40,
  },
  separator: {
    height: 10,
  },
  articleCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  articleIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  articleContent: {
    flex: 1,
    marginRight: 8,
  },
  articleTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  articleSubtitle: {
    fontSize: 12,
    marginTop: 3,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    gap: 12,
  },
  emptyText: {
    fontSize: 14,
  },
});
