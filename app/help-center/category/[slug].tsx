import GamerTTSMascot from "@/components/common/Mascot";
import { useAppTheme } from "@/hooks/use-theme-color";
import {
    HelpArticleSummary,
    HelpCategory,
    listHelpArticles,
    listHelpCategories,
} from "@/lib/api";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

const { width, height } = Dimensions.get("window");

function getIcon(
  icon: string | null | undefined,
): keyof typeof Ionicons.glyphMap {
  if (!icon) {
    return "folder-outline";
  }

  const candidate = icon as keyof typeof Ionicons.glyphMap;

  if (candidate in Ionicons.glyphMap) {
    return candidate;
  }

  return "folder-outline";
}

export default function HelpCategoryScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  const params = useLocalSearchParams<{
    slug: string;
  }>();

  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;

  const [category, setCategory] = useState<HelpCategory | null>(null);
  const [articles, setArticles] = useState<HelpArticleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCategory = useCallback(async () => {
    if (!slug) {
      setError("Category not found.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const [categories, allArticles] = await Promise.all([
        listHelpCategories(),
        listHelpArticles(),
      ]);

      const foundCategory =
        categories.find((item) => item.slug === slug) ?? null;

      if (!foundCategory) {
        setError("We couldn't find this help category.");
        setCategory(null);
        setArticles([]);
        return;
      }

      setCategory(foundCategory);

      setArticles(
        allArticles.filter(
          (article) => article.category_slug === foundCategory.slug,
        ),
      );
    } catch (err) {
      console.error("Failed to load help category:", err);

      setError("Unable to load this category.");
      setCategory(null);
      setArticles([]);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadCategory();
  }, [loadCategory]);

  const openArticle = (article: HelpArticleSummary) => {
    router.push({
      pathname: "/help-center/article/[slug]",
      params: {
        slug: article.slug,
      },
    });
  };

  const openChat = () => {
    router.push("/livechat");
  };

  return (
    <SafeAreaView
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
        },
      ]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* Background */}
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        <LinearGradient
          colors={theme.bgGradient}
          style={StyleSheet.absoluteFillObject}
        />

        <LinearGradient
          colors={[theme.topGlow, "transparent"]}
          style={styles.topAmbientGlow}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
        />

        <LinearGradient
          colors={[theme.bottomGlow, "transparent"]}
          style={styles.bottomAmbientGlow}
          start={{ x: 0.5, y: 1 }}
          end={{ x: 0.5, y: 0 }}
        />
      </View>

      {/* Header */}
      <Animated.View entering={FadeInDown.duration(400)} style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={8}
          style={({ pressed }) => [
            styles.backButton,
            {
              opacity: pressed ? 0.6 : 1,
            },
          ]}
        >
          <Ionicons name="chevron-back" size={21} color={theme.onSurface} />
        </Pressable>

        <Text
          style={[
            styles.headerTitle,
            {
              color: theme.onSurface,
            },
          ]}
          numberOfLines={1}
        >
          Help Category
        </Text>

        <View style={styles.headerSpacer} />
      </Animated.View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="small" color={theme.primary} />

          <Text
            style={[
              styles.stateText,
              {
                color: theme.onSurfaceVariant,
              },
            ]}
          >
            Loading category...
          </Text>
        </View>
      ) : error || !category ? (
        <View style={styles.centerState}>
          <View style={[styles.stateIcon]}>
            <Ionicons
              name="folder-open-outline"
              size={26}
              color={theme.primary}
            />
          </View>

          <Text
            style={[
              styles.stateTitle,
              {
                color: theme.onSurface,
              },
            ]}
          >
            Category unavailable
          </Text>

          <Text
            style={[
              styles.stateText,
              {
                color: theme.onSurfaceVariant,
              },
            ]}
          >
            {error ?? "We couldn't find this category."}
          </Text>

          <Pressable
            onPress={loadCategory}
            style={({ pressed }) => [
              styles.retryButton,
              {
                borderColor: theme.primary,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons name="refresh" size={17} color={theme.primary} />

            <Text
              style={[
                styles.retryText,
                {
                  color: theme.primary,
                },
              ]}
            >
              Try again
            </Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Category hero */}
          <Animated.View entering={FadeInUp.duration(500).delay(70)}>
            <View
              style={[
                styles.categoryHero,
                {
                  backgroundColor: theme.surfaceVariant,
                  boxShadow: isDark
                    ? "0px 0px 18px #0000004d"
                    : "0px 0px 18px #8681814d",
                },
              ]}
            >
              <View style={[styles.categoryIcon]}>
                <Ionicons
                  name={getIcon(category.icon)}
                  size={29}
                  color={theme.primary}
                />
              </View>

              <Text
                style={[
                  styles.categoryTitle,
                  {
                    color: theme.onSurface,
                  },
                ]}
              >
                {category.title}
              </Text>

              <Text
                style={[
                  styles.categoryDescription,
                  {
                    color: theme.onSurfaceVariant,
                  },
                ]}
              >
                {category.description}
              </Text>

              <View style={[styles.articleBadge]}>
                <Ionicons
                  name="document-text-outline"
                  size={14}
                  color={theme.primary}
                />

                <Text
                  style={[
                    styles.articleBadgeText,
                    {
                      color: theme.primary,
                    },
                  ]}
                >
                  {articles.length}{" "}
                  {articles.length === 1 ? "article" : "articles"}
                </Text>
              </View>
            </View>
          </Animated.View>

          {/* Articles */}
          <Animated.View
            entering={FadeInUp.duration(500).delay(150)}
            style={styles.articlesSection}
          >
            <View style={styles.sectionHeader}>
              <Text
                style={[
                  styles.sectionTitle,
                  {
                    color: theme.onSurface,
                  },
                ]}
              >
                Articles
              </Text>
            </View>

            {articles.length > 0 ? (
              <View style={styles.articleList}>
                {articles.map((article, index) => (
                  <Animated.View
                    key={article.id}
                    entering={FadeInUp.duration(350).delay(200 + index * 45)}
                  >
                    <Pressable
                      onPress={() => openArticle(article)}
                      style={({ pressed }) => [
                        styles.articleCard,
                        {
                          backgroundColor: theme.surfaceVariant,
                          boxShadow: isDark
                            ? "0px 0px 18px #0000004d"
                            : "0px 0px 18px #8681814d",
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <View style={[styles.articleIcon]}>
                        <Ionicons
                          name={getIcon(article.icon)}
                          size={21}
                          color={theme.primary}
                        />
                      </View>

                      <View style={styles.articleContent}>
                        <Text
                          style={[
                            styles.articleTitle,
                            {
                              color: theme.onSurface,
                            },
                          ]}
                          numberOfLines={2}
                        >
                          {article.title}
                        </Text>

                        {!!article.excerpt && (
                          <Text
                            style={[
                              styles.articleExcerpt,
                              {
                                color: theme.onSurfaceVariant,
                              },
                            ]}
                            numberOfLines={2}
                          >
                            {article.excerpt}
                          </Text>
                        )}
                      </View>

                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={theme.onSurfaceVariant}
                      />
                    </Pressable>
                  </Animated.View>
                ))}
              </View>
            ) : (
              <View
                style={[
                  styles.emptyState,
                  {
                    backgroundColor: theme.surfaceVariant,
                  },
                ]}
              >
                <View style={[styles.emptyIcon]}>
                  <Ionicons
                    name="document-text-outline"
                    size={25}
                    color={theme.primary}
                  />
                </View>

                <Text
                  style={[
                    styles.emptyTitle,
                    {
                      color: theme.onSurface,
                    },
                  ]}
                >
                  No articles yet
                </Text>

                <Text
                  style={[
                    styles.emptyText,
                    {
                      color: theme.onSurfaceVariant,
                    },
                  ]}
                >
                  There aren't any published articles in this category yet.
                </Text>
              </View>
            )}
          </Animated.View>

          {/* Still need help */}
          <Animated.View
            entering={FadeInUp.duration(500).delay(300)}
            style={[
              styles.contactCard,
              {
                backgroundColor: theme.surfaceVariant,
                boxShadow: isDark
                  ? "0px 0px 18px #0000004d"
                  : "0px 0px 18px #8681814d",
              },
            ]}
          >
            <View style={[styles.contactIcon]}>
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={23}
                color={theme.primary}
              />
            </View>

            <View style={styles.contactContent}>
              <Text
                style={[
                  styles.contactTitle,
                  {
                    color: theme.onSurface,
                  },
                ]}
              >
                Still need help?
              </Text>

              <Text
                style={[
                  styles.contactSubtitle,
                  {
                    color: theme.onSurfaceVariant,
                  },
                ]}
              >
                Ask our AI assistant for more help.
              </Text>
            </View>

            <Pressable
              onPress={openChat}
              hitSlop={8}
              style={({ pressed }) => [
                {
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Ionicons
                name="arrow-forward-circle"
                size={28}
                color={theme.primary}
              />
            </Pressable>
          </Animated.View>

          <View style={styles.bottomSpace} />
        </ScrollView>
      )}

      {/* Floating assistant */}
      {!loading && (
        <Animated.View
          entering={FadeInUp.duration(450).delay(300)}
          style={styles.chatbotWrapper}
        >
          <Pressable
            onPress={openChat}
            style={({ pressed }) => [
              styles.chatbotButton,
              {
                backgroundColor: theme.surfaceVariant,
                boxShadow: isDark
                  ? "0px 0px 18px #0000004d"
                  : "0px 0px 18px #8681814d",
                transform: [
                  {
                    scale: pressed ? 0.94 : 1,
                  },
                ],
              },
            ]}
          >
            <GamerTTSMascot height={76} width={76} />
          </Pressable>
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  topAmbientGlow: {
    position: "absolute",
    top: -60,
    alignSelf: "center",
    width: width * 1.2,
    height: height * 0.45,
    borderRadius: width,
  },

  bottomAmbientGlow: {
    position: "absolute",
    bottom: -60,
    alignSelf: "center",
    width: width * 1.2,
    height: height * 0.35,
    borderRadius: width,
  },

  header: {
    height: 62,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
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
    marginLeft: 10,
  },

  headerSpacer: {
    width: 42,
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 130,
  },

  categoryHero: {
    borderRadius: 24,
    padding: 22,
  },

  categoryIcon: {
    width: 58,
    height: 58,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 17,
  },

  categoryTitle: {
    fontSize: 27,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -0.7,
  },

  categoryDescription: {
    fontSize: 13.5,
    lineHeight: 21,
    fontWeight: "500",
    marginTop: 10,
  },

  articleBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    marginTop: 17,
  },

  articleBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    marginLeft: 5,
  },

  articlesSection: {
    marginTop: 28,
  },

  sectionHeader: {
    marginBottom: 13,
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.2,
  },

  articleList: {
    gap: 10,
  },

  articleCard: {
    minHeight: 92,
    borderRadius: 19,
    padding: 13,
    flexDirection: "row",
    alignItems: "center",
  },

  articleIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  articleContent: {
    flex: 1,
    paddingRight: 8,
  },

  articleTitle: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "700",
  },

  articleExcerpt: {
    fontSize: 10.5,
    lineHeight: 15,
    marginTop: 4,
  },

  emptyState: {
    minHeight: 180,
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },

  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
  },

  emptyText: {
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 6,
  },

  contactCard: {
    borderRadius: 19,
    padding: 16,
    marginTop: 24,
    flexDirection: "row",
    alignItems: "center",
  },

  contactIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 13,
  },

  contactContent: {
    flex: 1,
    paddingRight: 10,
  },

  contactTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    marginBottom: 4,
  },

  contactSubtitle: {
    fontSize: 10.5,
    lineHeight: 15,
  },

  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
  },

  stateIcon: {
    width: 60,
    height: 60,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },

  stateTitle: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },

  stateText: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 7,
  },

  retryButton: {
    minHeight: 42,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
  },

  retryText: {
    fontSize: 12.5,
    fontWeight: "700",
    marginLeft: 6,
  },

  chatbotWrapper: {
    position: "absolute",
    right: 20,
    bottom: 25,
  },

  chatbotButton: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
  },

  bottomSpace: {
    height: 30,
  },
});
