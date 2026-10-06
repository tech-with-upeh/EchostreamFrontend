import GamerTTSMascot from "@/components/common/Mascot";
import { useAppTheme } from "@/hooks/use-theme-color";
import {
  HelpArticleSummary,
  HelpCategory,
  listFeaturedHelpArticles,
  listHelpCategories,
} from "@/lib/api";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  FadeInDown,
  FadeInUp,
  Layout,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

const { width, height } = Dimensions.get("window");

type Article = HelpArticleSummary;

function getIcon(
  icon: string | null | undefined,
  fallback: keyof typeof Ionicons.glyphMap,
): keyof typeof Ionicons.glyphMap {
  if (!icon) {
    return fallback;
  }

  const validIcon = icon as keyof typeof Ionicons.glyphMap;

  if (validIcon in Ionicons.glyphMap) {
    return validIcon;
  }

  return fallback;
}

function getCategoryColors(
  category: string,
  theme: ReturnType<typeof useAppTheme>["theme"],
) {
  switch (category) {
    case "Voice Cloning":
      return {
        background: `${theme.primary}18`,
        icon: theme.primary,
      };

    case "Pricing":
    case "Pricing & Plans":
      return {
        background: "#A855F715",
        icon: "#A855F7",
      };

    case "Live Runtime":
      return {
        background: "#3B82F615",
        icon: "#3B82F6",
      };

    case "Voices":
      return {
        background: "#10B98115",
        icon: "#10B981",
      };

    case "Account":
      return {
        background: "#F59E0B15",
        icon: "#F59E0B",
      };

    default:
      return {
        background: `${theme.primary}14`,
        icon: theme.primary,
      };
  }
}

export default function HelpCenterScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<HelpCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHelpCenter = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [featuredArticles, helpCategories] = await Promise.all([
        listFeaturedHelpArticles(),
        listHelpCategories(),
      ]);

      setArticles(featuredArticles);
      setCategories(helpCategories);
    } catch (err) {
      console.error("Failed to load help center:", err);

      setError("Unable to load the Help Center.");

      setArticles([]);
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHelpCenter();
  }, [loadHelpCenter]);

  const filteredArticles = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) {
      return articles;
    }

    return articles.filter((article) => {
      return (
        article.title.toLowerCase().includes(query) ||
        (article.excerpt ?? "").toLowerCase().includes(query) ||
        article.category_title.toLowerCase().includes(query)
      );
    });
  }, [articles, search]);

  const openArticle = (article: Article) => {
    router.push({
      pathname: "/help-center/article/[slug]",
      params: {
        slug: article.slug,
      },
    });
  };

  const openCategory = (category: HelpCategory) => {
    router.push({
      pathname: "/help-center/category/[slug]",
      params: {
        slug: category.slug,
      },
    });
  };

  const openChat = () => {
    router.push("/livechat");
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* Background */}
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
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

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        {/* Header */}
        <Animated.View
          entering={FadeInDown.duration(450)}
          style={styles.header}
        >
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={21} color={theme.onSurface} />
          </Pressable>
        </Animated.View>

        {/* Hero */}
        <Animated.View
          entering={FadeInUp.duration(500).delay(80)}
          style={styles.hero}
        >
          <Text
            style={[
              styles.heroTitle,
              {
                color: theme.onSurface,
                marginBottom: 20,
              },
            ]}
          >
            Have a question in mind?
          </Text>

          {/* Search */}
          <View
            style={[
              styles.searchContainer,
              {
                backgroundColor: theme.surfaceVariant,
                borderColor: "transparent",
                boxShadow: isDark
                  ? "0px 0px 18px #0000004d"
                  : "0px 0px 18px #8681814d",
              },
            ]}
          >
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search for topics or questions"
              placeholderTextColor={theme.onSurfaceVariant}
              style={[
                styles.searchInput,
                {
                  color: theme.onSurface,
                },
              ]}
              returnKeyType="search"
            />

            <View style={styles.searchIcon}>
              <Ionicons name="search" size={18} color={theme.onSurface} />
            </View>
          </View>
        </Animated.View>

        {/* Loading */}
        {loading ? (
          <Animated.View
            entering={FadeInUp.duration(400)}
            style={[
              styles.loadingState,
              {
                backgroundColor: theme.surfaceVariant,
              },
            ]}
          >
            <ActivityIndicator size="small" color={theme.primary} />

            <Text
              style={[
                styles.loadingText,
                {
                  color: theme.onSurfaceVariant,
                },
              ]}
            >
              Loading Help Center...
            </Text>
          </Animated.View>
        ) : error ? (
          <Animated.View
            entering={FadeInUp.duration(400)}
            style={[
              styles.errorState,
              {
                backgroundColor: theme.surfaceVariant,
              },
            ]}
          >
            <View
              style={[
                styles.emptyIcon,
                {
                  backgroundColor: `${theme.primary}14`,
                },
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={24}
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
              Help Center unavailable
            </Text>

            <Text
              style={[
                styles.emptySubtitle,
                {
                  color: theme.onSurfaceVariant,
                },
              ]}
            >
              {error}
            </Text>

            <Pressable
              onPress={loadHelpCenter}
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
          </Animated.View>
        ) : (
          <>
            {/* Frequently Asked */}
            <Animated.View
              entering={FadeInUp.duration(500).delay(160)}
              layout={Layout.springify()}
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
                  Frequently asked
                </Text>

                {articles.length > 0 && (
                  <Text
                    style={[
                      styles.articleCount,
                      {
                        color: theme.onSurfaceVariant,
                      },
                    ]}
                  >
                    {articles.length}
                  </Text>
                )}
              </View>

              {filteredArticles.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.faqRow}
                >
                  {filteredArticles.map((article) => {
                    const categoryColors = getCategoryColors(
                      article.category_title,
                      theme,
                    );

                    return (
                      <Pressable
                        key={article.id}
                        onPress={() => openArticle(article)}
                        style={({ pressed }) => [
                          styles.faqCard,
                          {
                            backgroundColor: theme.surfaceVariant,
                            borderColor: "transparent",
                            boxShadow: isDark
                              ? "0px 0px 18px #0000004d"
                              : "0px 0px 18px #8681814d",
                            opacity: pressed ? 0.78 : 1,
                            overflow: "hidden",
                          },
                        ]}
                      >
                        <View>
                          <Text
                            style={[
                              styles.faqQuestion,
                              {
                                color: theme.onSurface,
                              },
                            ]}
                            numberOfLines={3}
                          >
                            {article.title}
                          </Text>
                        </View>

                        <View style={styles.faqBottom}>
                          <View style={styles.readMore}>
                            <Text
                              style={[
                                styles.readMoreText,
                                {
                                  color: theme.onSurfaceVariant,
                                },
                              ]}
                            >
                              Read article
                            </Text>

                            <Ionicons
                              name="arrow-forward"
                              size={13}
                              color={theme.onSurfaceVariant}
                            />
                          </View>

                          <Ionicons
                            name={getIcon(article.icon, "help-circle-outline")}
                            size={44}
                            color={categoryColors.icon}
                          />
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : (
                <View
                  style={[
                    styles.emptySearch,
                    {
                      backgroundColor: theme.surfaceVariant,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.emptyIcon,
                      {
                        backgroundColor: `${theme.primary}14`,
                      },
                    ]}
                  >
                    <Ionicons
                      name="search-outline"
                      size={24}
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
                    No results found
                  </Text>

                  <Text
                    style={[
                      styles.emptySubtitle,
                      {
                        color: theme.onSurfaceVariant,
                      },
                    ]}
                  >
                    Try searching for something else.
                  </Text>
                </View>
              )}
            </Animated.View>

            {/* Categories */}
            <Animated.View
              entering={FadeInUp.duration(500).delay(240)}
              style={styles.categoriesSection}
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
                  Categories
                </Text>

                {categories.length > 0 && (
                  <Text
                    style={[
                      styles.articleCount,
                      {
                        color: theme.onSurfaceVariant,
                      },
                    ]}
                  >
                    {categories.length}
                  </Text>
                )}
              </View>

              {categories.length > 0 ? (
                <View style={styles.categoryGrid}>
                  {categories.map((category, index) => (
                    <Animated.View
                      key={category.id}
                      entering={FadeInUp.duration(400).delay(280 + index * 45)}
                      style={styles.categoryColumn}
                    >
                      <Pressable
                        onPress={() => openCategory(category)}
                        style={({ pressed }) => [
                          styles.categoryCard,
                          {
                            backgroundColor: theme.surfaceVariant,
                            borderColor: "transparent",
                            boxShadow: isDark
                              ? "0px 0px 18px #0000004d"
                              : "0px 0px 18px #8681814d",
                            opacity: pressed ? 0.78 : 1,
                          },
                        ]}
                      >
                        <View style={[styles.categoryIcon]}>
                          <Ionicons
                            name={getIcon(category.icon, "folder-outline")}
                            size={22}
                            color={theme.primary}
                          />
                        </View>

                        <View style={styles.categoryContent}>
                          <Text
                            style={[
                              styles.categoryTitle,
                              {
                                color: theme.onSurface,
                              },
                            ]}
                            numberOfLines={1}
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
                            numberOfLines={1}
                          >
                            {category.article_count}{" "}
                            {category.article_count === 1
                              ? "article"
                              : "articles"}
                          </Text>
                        </View>

                        <Ionicons
                          name="chevron-forward"
                          size={17}
                          color={theme.onSurfaceVariant}
                        />
                      </Pressable>
                    </Animated.View>
                  ))}
                </View>
              ) : (
                <View
                  style={[
                    styles.emptySearch,
                    {
                      backgroundColor: theme.surfaceVariant,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.emptySubtitle,
                      {
                        color: theme.onSurfaceVariant,
                      },
                    ]}
                  >
                    No help categories available.
                  </Text>
                </View>
              )}
            </Animated.View>
          </>
        )}

        {/* Still Need Help */}
        <Animated.View
          entering={FadeInUp.duration(500).delay(500)}
          style={[
            styles.contactCard,
            {
              backgroundColor: theme.surfaceVariant,
            },
          ]}
        >
          <View style={[styles.contactIcon]}>
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={24}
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
              Ask our AI assistant and get help with EchoStream.
            </Text>
          </View>

          <Pressable
            onPress={openChat}
            hitSlop={8}
            style={({ pressed }) => ({
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <Ionicons
              name="arrow-forward-circle"
              size={27}
              color={theme.primary}
            />
          </Pressable>
        </Animated.View>

        <View style={styles.bottomSpace} />
      </ScrollView>

      {/* Floating AI Chatbot */}
      <Animated.View
        entering={FadeInUp.duration(500).delay(550)}
        style={styles.chatbotWrapper}
      >
        <Pressable
          onPress={openChat}
          style={({ pressed }) => [
            styles.chatbotButton,
            {
              backgroundColor: theme.surfaceVariant,
              transform: [{ scale: pressed ? 0.94 : 1 }],
              borderColor: theme.primary,
              shadowColor: theme.primary,
            },
          ]}
        >
          <GamerTTSMascot height={80} width={80} />
        </Pressable>
      </Animated.View>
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

  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 130,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 30,
  },

  backButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  hero: {
    marginBottom: 30,
  },

  heroTitle: {
    fontSize: 27,
    fontWeight: "800",
    letterSpacing: -0.8,
    marginBottom: 8,
  },

  searchContainer: {
    height: 56,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 17,
    paddingRight: 7,
  },

  searchInput: {
    flex: 1,
    height: "100%",
    fontSize: 13,
    paddingVertical: 0,
  },

  searchIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },

  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: -0.2,
  },

  articleCount: {
    fontSize: 12,
    fontWeight: "700",
    marginLeft: 8,
    opacity: 0.75,
  },

  faqRow: {
    gap: 18,
    paddingRight: 20,
  },

  faqCard: {
    width: 205,
    height: 175,
    borderRadius: 18,
    padding: 16,
    justifyContent: "space-between",
  },

  faqCategory: {
    fontSize: 10.5,
    fontWeight: "700",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },

  faqQuestion: {
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 21,
    paddingRight: 8,
  },

  faqBottom: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },

  readMore: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  readMoreText: {
    fontSize: 10.5,
    fontWeight: "500",
  },

  categoriesSection: {
    marginTop: 32,
  },

  categoryGrid: {
    gap: 10,
  },

  categoryColumn: {
    width: "100%",
  },

  categoryCard: {
    minHeight: 82,
    borderRadius: 17,
    padding: 13,
    flexDirection: "row",
    alignItems: "center",
  },

  categoryIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 13,
  },

  categoryContent: {
    flex: 1,
    paddingRight: 10,
  },

  categoryTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    marginBottom: 4,
  },

  categoryDescription: {
    fontSize: 10.5,
    lineHeight: 15,
  },

  emptySearch: {
    minHeight: 160,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },

  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },

  emptyTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 4,
    textAlign: "center",
  },

  emptySubtitle: {
    fontSize: 11.5,
    textAlign: "center",
  },

  loadingState: {
    minHeight: 150,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },

  loadingText: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 10,
  },

  errorState: {
    minHeight: 220,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 28,
    marginBottom: 20,
  },

  retryButton: {
    minHeight: 42,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },

  retryText: {
    fontSize: 12.5,
    fontWeight: "700",
    marginLeft: 6,
  },

  contactCard: {
    borderRadius: 19,
    padding: 16,
    marginTop: 28,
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

  bottomSpace: {
    height: 40,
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
    borderWidth: 1,
  },
});
