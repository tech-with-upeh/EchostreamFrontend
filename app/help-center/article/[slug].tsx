import GamerTTSMascot from "@/components/common/Mascot";
import { useAppTheme } from "@/hooks/use-theme-color";
import { ApiError, getHelpArticle } from "@/lib/api";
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

type Article = {
  id: number;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  icon: string | null;
  category_slug: string;
  category_title: string;
  is_featured: boolean;
};

function getIcon(
  icon: string | null | undefined,
): keyof typeof Ionicons.glyphMap {
  if (!icon) {
    return "document-text-outline";
  }

  const candidate = icon as keyof typeof Ionicons.glyphMap;

  if (candidate in Ionicons.glyphMap) {
    return candidate;
  }

  return "document-text-outline";
}

export default function HelpArticleScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();

  const params = useLocalSearchParams<{
    slug: string;
  }>();

  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;

  const [article, setArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadArticle = useCallback(async () => {
    if (!slug) {
      setError("Article not found.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const result = await getHelpArticle(slug);

      setArticle(result);
    } catch (err) {
      console.error("Failed to load help article:", err);

      setError(
        err instanceof ApiError ? err.message : "Unable to load this article.",
      );
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadArticle();
  }, [loadArticle]);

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
          numberOfLines={1}
          style={[
            styles.headerTitle,
            {
              color: theme.onSurface,
            },
          ]}
        >
          Help {article ? `· ${article.category_title}` : ""}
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
            Loading article...
          </Text>
        </View>
      ) : error || !article ? (
        <View style={styles.centerState}>
          <View
            style={[
              styles.stateIcon,
              {
                backgroundColor: `${theme.primary}14`,
              },
            ]}
          >
            <Ionicons
              name="document-text-outline"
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
            Article unavailable
          </Text>

          <Text
            style={[
              styles.stateText,
              {
                color: theme.onSurfaceVariant,
              },
            ]}
          >
            {error ?? "We couldn't find this article."}
          </Text>

          <Pressable
            onPress={loadArticle}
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
          {/* Article hero */}
          <Animated.View entering={FadeInUp.duration(500).delay(80)}>
            <View
              style={[
                styles.articleHero,
                {
                  backgroundColor: theme.surfaceVariant,
                  boxShadow: isDark
                    ? "0px 0px 18px #0000004d"
                    : "0px 0px 18px #8681814d",
                },
              ]}
            >
              <View style={[styles.articleIcon]}>
                <Ionicons
                  name={getIcon(article.icon)}
                  size={27}
                  color={theme.primary}
                />
              </View>

              <Text
                style={[
                  styles.articleTitle,
                  {
                    color: theme.onSurface,
                  },
                ]}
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
                >
                  {article.excerpt}
                </Text>
              )}
            </View>
          </Animated.View>

          {/* Article content */}
          <Animated.View
            entering={FadeInUp.duration(500).delay(160)}
            style={[
              styles.contentCard,
              {
                backgroundColor: theme.surfaceVariant,
                boxShadow: isDark
                  ? "0px 0px 18px #0000004d"
                  : "0px 0px 18px #8681814d",
              },
            ]}
          >
            <Text
              style={[
                styles.articleContent,
                {
                  color: theme.onSurface,
                },
              ]}
            >
              {article.content}
            </Text>
          </Animated.View>

          {/* Still need help */}
          <Animated.View
            entering={FadeInUp.duration(500).delay(240)}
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
                Ask our AI assistant about this topic.
              </Text>
            </View>

            <Pressable
              onPress={openChat}
              hitSlop={8}
              style={({ pressed }) => ({
                opacity: pressed ? 0.6 : 1,
              })}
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

  articleHero: {
    borderRadius: 24,
    padding: 22,
  },

  articleIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },

  categoryLabel: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.7,
    marginBottom: 8,
  },

  articleTitle: {
    fontSize: 27,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -0.7,
  },

  articleExcerpt: {
    fontSize: 13.5,
    lineHeight: 21,
    fontWeight: "500",
    marginTop: 12,
  },

  contentCard: {
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 22,
    marginTop: 14,
  },

  articleContent: {
    fontSize: 14,
    lineHeight: 23,
    fontWeight: "400",
  },

  contactCard: {
    borderRadius: 19,
    padding: 16,
    marginTop: 20,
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
    borderWidth: 1,
  },

  bottomSpace: {
    height: 30,
  },
});
