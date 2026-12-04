import { useAppTheme } from "@/hooks/use-theme-color";
import { getHelpCategories } from "@/lib/api";
import type { HelpCategory } from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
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

export default function CategoriesScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  const [categories, setCategories] = useState<HelpCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const fetched = await getHelpCategories();
        if (active) setCategories(fetched);
      } catch (error) {
        console.error("Error loading categories:", error);
        reportError(error, "Unable to load categories.");
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => {
      active = false;
    };
  }, []);

  const renderItem = ({ item: category }: { item: HelpCategory }) => (
    <Pressable
      style={[
        styles.categoryItem,
        { backgroundColor: theme.surface, borderColor: theme.outline },
      ]}
      onPress={() =>
        router.push(
          `/category-articles?slug=${encodeURIComponent(
            category.slug,
          )}&title=${encodeURIComponent(category.title)}`,
        )
      }
    >
      <View
        style={[styles.categoryIcon, { backgroundColor: `${theme.primary}14` }]}
      >
        <Ionicons
          name={resolveIcon(category.icon, DEFAULT_CATEGORY_ICON)}
          size={24}
          color={theme.primary}
        />
      </View>
      <View style={styles.categoryContent}>
        <Text style={[styles.categoryTitle, { color: theme.onSurface }]}>
          {category.title}
        </Text>
        <Text
          style={[styles.categorySubtitle, { color: theme.onSurfaceVariant }]}
          numberOfLines={2}
        >
          {category.description}
        </Text>
        <Text style={[styles.categoryCount, { color: theme.primaryDim }]}>
          {category.article_count}{" "}
          {category.article_count === 1 ? "article" : "articles"}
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
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      <View style={[styles.header, { borderBottomColor: theme.outline }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backButton}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={22} color={theme.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
          Categories
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : (
        <FlatList
          data={categories}
          renderItem={renderItem}
          keyExtractor={(item) => item.slug}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons
                name="folder-open-outline"
                size={40}
                color={theme.onSurfaceVariant}
              />
              <Text
                style={[styles.emptyText, { color: theme.onSurfaceVariant }]}
              >
                No categories available.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

function resolveIcon(
  icon: string | null | undefined,
  fallback: keyof typeof Ionicons.glyphMap,
): keyof typeof Ionicons.glyphMap {
  if (!icon) return fallback;

  const outline = `${icon}-outline`;

  if (outline in Ionicons.glyphMap) {
    return outline as keyof typeof Ionicons.glyphMap;
  }

  if (icon in Ionicons.glyphMap) {
    return icon as keyof typeof Ionicons.glyphMap;
  }

  return fallback;
}

const DEFAULT_CATEGORY_ICON: keyof typeof Ionicons.glyphMap =
  "document-text-outline";

const styles = StyleSheet.create({
  container: {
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
  listContent: {
    padding: 20,
    paddingBottom: 40,
  },
  categoryItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  categoryIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  categoryContent: {
    flex: 1,
    marginRight: 8,
  },
  categoryTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  categorySubtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  categoryCount: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 6,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  separator: {
    height: 10,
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
