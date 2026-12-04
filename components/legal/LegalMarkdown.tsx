import { useAppTheme } from "@/hooks/use-theme-color";
import React, { useMemo } from "react";
import {
  Linking,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from "react-native";

type Block =
  | { type: "h1" | "h2" | "h3"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "bullet"; text: string }
  | { type: "number"; marker: string; text: string }
  | { type: "rule" };

const INLINE_TOKEN = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;

function parseMarkdown(markdown: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };

  for (const rawLine of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      continue;
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      blocks.push({
        type: level === 1 ? "h1" : level === 2 ? "h2" : "h3",
        text: heading[2].replace(/\s+#+\s*$/, "").trim(),
      });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushParagraph();
      blocks.push({ type: "rule" });
      continue;
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    if (bullet) {
      flushParagraph();
      blocks.push({ type: "bullet", text: bullet[1].trim() });
      continue;
    }

    const numbered = /^(\d+)[.)]\s+(.*)$/.exec(line);
    if (numbered) {
      flushParagraph();
      blocks.push({
        type: "number",
        marker: numbered[1],
        text: numbered[2].trim(),
      });
      continue;
    }

    if (line.startsWith(">")) {
      flushParagraph();
      blocks.push({
        type: "paragraph",
        text: line.replace(/^>\s?/, ""),
      });
      continue;
    }

    paragraph.push(line);
  }

  flushParagraph();
  return blocks;
}

function InlineText({
  text,
  color,
  boldColor,
  accentColor,
  style,
}: {
  text: string;
  color: string;
  boldColor: string;
  accentColor: string;
  style?: StyleProp<TextStyle>;
}) {
  const parts = text.split(INLINE_TOKEN);

  return (
    <Text style={[style, { color }]}>
      {parts.map((part, index) => {
        if (!part) return null;

        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <Text key={index} style={{ color: boldColor, fontWeight: "700" }}>
              {part.slice(2, -2)}
            </Text>
          );
        }

        const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (link) {
          return (
            <Text
              key={index}
              accessibilityRole="link"
              style={{ color: accentColor, textDecorationLine: "underline" }}
              onPress={() => void Linking.openURL(link[2])}
            >
              {link[1]}
            </Text>
          );
        }

        return part;
      })}
    </Text>
  );
}

export default function LegalMarkdown({ markdown }: { markdown: string }) {
  const { theme } = useAppTheme();
  const blocks = useMemo(() => parseMarkdown(markdown), [markdown]);

  return (
    <View style={styles.container}>
      {blocks.map((block, index) => {
        switch (block.type) {
          case "h1":
            return (
              <Text
                key={index}
                style={[styles.h1, { color: theme.onSurface }]}
              >
                {block.text}
              </Text>
            );

          case "h2":
            return (
              <Text
                key={index}
                style={[styles.h2, { color: theme.onSurface }]}
              >
                {block.text}
              </Text>
            );

          case "h3":
            return (
              <Text
                key={index}
                style={[styles.h3, { color: theme.onSurface }]}
              >
                {block.text}
              </Text>
            );

          case "rule":
            return (
              <View
                key={index}
                style={[styles.rule, { backgroundColor: theme.outline }]}
              />
            );

          case "bullet":
            return (
              <View key={index} style={styles.listRow}>
                <View
                  style={[styles.bulletDot, { backgroundColor: theme.primary }]}
                />
                <InlineText
                  text={block.text}
                  color={theme.onSurfaceVariant}
                  boldColor={theme.onSurface}
                  accentColor={theme.primary}
                  style={styles.listText}
                />
              </View>
            );

          case "number":
            return (
              <View key={index} style={styles.listRow}>
                <Text
                  style={[styles.numberMarker, { color: theme.primary }]}
                >
                  {block.marker}.
                </Text>
                <InlineText
                  text={block.text}
                  color={theme.onSurfaceVariant}
                  boldColor={theme.onSurface}
                  accentColor={theme.primary}
                  style={styles.listText}
                />
              </View>
            );

          case "paragraph":
          default:
            return (
              <InlineText
                key={index}
                text={block.text}
                color={theme.onSurfaceVariant}
                boldColor={theme.onSurface}
                accentColor={theme.primary}
                style={styles.paragraph}
              />
            );
        }
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 8,
  },
  h1: {
    fontSize: 23,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  h2: {
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: -0.2,
    marginTop: 20,
    marginBottom: 8,
  },
  h3: {
    fontSize: 14,
    fontWeight: "700",
    marginTop: 14,
    marginBottom: 6,
  },
  paragraph: {
    fontSize: 13.5,
    lineHeight: 21,
    marginBottom: 10,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 6,
    paddingRight: 4,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginTop: 8,
    marginRight: 9,
  },
  numberMarker: {
    width: 22,
    fontSize: 13.5,
    lineHeight: 21,
    fontWeight: "700",
  },
  listText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 21,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 16,
  },
});
