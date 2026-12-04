import { useAppTheme } from "@/hooks/use-theme-color";
import { getHelpArticle } from "@/lib/api";
import type { HelpArticleResponse } from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

export default function ArticleScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const { slug } = useLocalSearchParams<{ slug?: string }>();

  const [article, setArticle] = useState<HelpArticleResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!slug) {
      setIsLoading(false);
      return;
    }

    let active = true;

    const load = async () => {
      setIsLoading(true);
      try {
        const response = await getHelpArticle(slug);
        if (active) setArticle(response);
      } catch (error) {
        console.error("Error loading article:", error);
        reportError(error, "Unable to load the help article.");
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [slug]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* Background gradients */}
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
        <LinearGradient
          colors={[theme.bottomGlow, "transparent"]}
          style={styles.bottomGlow}
          start={{ x: 0.5, y: 1 }}
          end={{ x: 0.5, y: 0 }}
        />
      </View>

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
          {article?.category_title ?? "Help Article"}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : !article ? (
        <View style={styles.centered}>
          <Ionicons
            name="document-text-outline"
            size={44}
            color={theme.onSurfaceVariant}
          />
          <Text style={[styles.emptyText, { color: theme.onSurfaceVariant }]}>
            Article not found.
          </Text>
          <Pressable onPress={() => router.back()} style={styles.textButton}>
            <Text style={[styles.textButtonLabel, { color: theme.primary }]}>
              Go back
            </Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Article header */}
          <View style={styles.articleHeader}>
            <View
              style={[
                styles.articleIconBadge,
                { backgroundColor: `${theme.primary}14` },
              ]}
            >
              <Ionicons
                name={resolveIcon(article.icon, DEFAULT_FAQ_ICON)}
                size={26}
                color={theme.primary}
              />
            </View>
            <View style={styles.articleHeaderContent}>
              <Text style={[styles.articleTitle, { color: theme.onSurface }]}>
                {article.title}
              </Text>
              <Text
                style={[
                  styles.articleSubtitle,
                  { color: theme.onSurfaceVariant },
                ]}
              >
                {article.category_title}
              </Text>
            </View>
          </View>

          {/* Article body */}
          <View style={styles.articleBody}>
            {article.excerpt ? (
              <Text
                style={[
                  styles.articleExcerpt,
                  {
                    color: theme.onSurface,
                    borderLeftColor: theme.primary,
                  },
                ]}
              >
                {article.excerpt}
              </Text>
            ) : null}

            {article.content ? (
              <Text
                style={[styles.articleContent, { color: theme.onSurfaceVariant }]}
              >
                {article.content}
              </Text>
            ) : null}

            {article.tags.length > 0 ? (
              <View style={styles.articleTags}>
                {article.tags.map((tag) => (
                  <View
                    key={tag}
                    style={[
                      styles.tag,
                      {
                        backgroundColor: theme.surfaceVariant,
                        borderColor: theme.outline,
                      },
                    ]}
                  >
                    <Text style={[styles.tagText, { color: theme.onSurfaceVariant }]}>
                      {tag}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </ScrollView>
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

const DEFAULT_FAQ_ICON: keyof typeof Ionicons.glyphMap = "help-circle-outline";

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
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
  },
  headerSpacer: {
    width: 42,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  emptyText: {
    fontSize: 15,
  },
  textButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  textButtonLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  scrollContent: {
    paddingBottom: 48,
  },
  topGlow: {
    position: "absolute",
    top: -60,
    alignSelf: "center",
    width: SCREEN_WIDTH * 1.2,
    height: SCREEN_HEIGHT * 0.45,
    borderRadius: SCREEN_WIDTH,
  },
  bottomGlow: {
    position: "absolute",
    bottom: -60,
    alignSelf: "center",
    width: SCREEN_WIDTH * 1.2,
    height: SCREEN_HEIGHT * 0.35,
    borderRadius: SCREEN_WIDTH,
  },
  articleHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 24,
    paddingHorizontal: 20,
    marginBottom: 22,
  },
  articleIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  articleHeaderContent: {
    flex: 1,
    marginLeft: 14,
  },
  articleTitle: {
    fontSize: 21,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  articleSubtitle: {
    fontSize: 12.5,
    marginTop: 4,
  },
  articleBody: {
    paddingHorizontal: 20,
  },
  articleExcerpt: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 20,
    paddingLeft: 14,
    borderLeftWidth: 2,
  },
  articleContent: {
    fontSize: 15,
    lineHeight: 23,
  },
  articleTags: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 24,
    gap: 8,
  },
  tag: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  tagText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
});
