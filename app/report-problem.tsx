import ToggleRow from "@/components/common/ToggleRow";
import { useAppTheme } from "@/hooks/use-theme-color";
import { ApiError, submitSupportReport } from "@/lib/api";
import { collectDiagnostics, formatDiagnostics } from "@/lib/diagnostics";
import { reportError } from "@/store/error.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const SUPPORT_EMAIL = "support@echostreams.app";
const MIN_MESSAGE_LENGTH = 10;
const MAX_MESSAGE_LENGTH = 2000;

const CATEGORIES = [
  { value: "bug", label: "Bug", icon: "bug-outline" },
  { value: "live", label: "Live stream", icon: "radio-outline" },
  { value: "audio", label: "Audio / TTS", icon: "volume-high-outline" },
  { value: "payments", label: "Payments", icon: "card-outline" },
  { value: "account", label: "Account", icon: "person-outline" },
  { value: "other", label: "Other", icon: "ellipsis-horizontal" },
] as const;

type Category = (typeof CATEGORIES)[number]["value"];

export default function ReportProblemScreen() {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ from?: string }>();

  const [category, setCategory] = useState<Category>("bug");
  const [message, setMessage] = useState("");
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);

  const diagnostics = useMemo(
    () => collectDiagnostics(params.from),
    [params.from],
  );

  const trimmed = message.trim();
  const canSubmit =
    trimmed.length >= MIN_MESSAGE_LENGTH && !isSubmitting;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/settings");
  };

  const openEmailFallback = () => {
    const body = [
      "Hi EchoStream team,",
      "",
      `Category: ${category}`,
      "",
      trimmed || "(describe what happened)",
      "",
      "—",
      includeDiagnostics ? formatDiagnostics(diagnostics) : "(diagnostics not included)",
    ].join("\n");

    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      `EchoStream ${category} report`,
    )}&body=${encodeURIComponent(body)}`;

    Linking.openURL(url).catch(() => {
      Alert.alert(
        "Email unavailable",
        `No email app is configured on this device. You can reach us at ${SUPPORT_EMAIL}.`,
      );
    });
  };

  const submit = async () => {
    if (!canSubmit) return;

    setError(null);
    setIsSubmitting(true);

    try {
      const result = await submitSupportReport({
        category,
        message: trimmed,
        app_version: diagnostics.app_version,
        platform: diagnostics.platform,
        diagnostics: includeDiagnostics
          ? (diagnostics as unknown as Record<string, unknown>)
          : undefined,
      });
      setReference(result.reference);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : "Unable to send your report. Please try again.",
      );
      reportError(err, "Unable to send your report.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (reference) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
      >
        <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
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
        </View>

        <View style={styles.successWrap}>
          <View
            style={[
              styles.successIcon,
              { backgroundColor: `${theme.primary}18` },
            ]}
          >
            <Ionicons
              name="checkmark-circle"
              size={40}
              color={theme.primary}
            />
          </View>
          <Text style={[styles.successTitle, { color: theme.onSurface }]}>
            Report sent
          </Text>
          <Text style={[styles.successText, { color: theme.onSurfaceVariant }]}>
            Thanks for the detail — it helps us fix things faster. Our team will
            reply by email if we need more information.
          </Text>
          <View
            style={[
              styles.referencePill,
              { backgroundColor: theme.surface, borderColor: theme.outline },
            ]}
          >
            <Text
              style={[styles.referenceLabel, { color: theme.onSurfaceVariant }]}
            >
              Reference
            </Text>
            <Text style={[styles.referenceValue, { color: theme.onSurface }]}>
              {reference}
            </Text>
          </View>

          <Pressable
            onPress={goBack}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.primary,
                opacity: pressed ? 0.85 : 1,
                alignSelf: "stretch",
                marginTop: 24,
              },
            ]}
          >
            <Text
              style={[styles.primaryButtonText, { color: theme.buttonText }]}
            >
              Done
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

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
      </View>

      <View style={[styles.header, { borderBottomColor: theme.outline }]}>
        <Pressable onPress={goBack} style={styles.backButton} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={theme.onSurface} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.onSurface }]}>
          Report a problem
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant }]}>
            What&apos;s this about?
          </Text>
          <View style={styles.chips}>
            {CATEGORIES.map((item) => {
              const selected = category === item.value;
              return (
                <Pressable
                  key={item.value}
                  onPress={() => setCategory(item.value)}
                  style={({ pressed }) => [
                    styles.chip,
                    {
                      backgroundColor: selected ? theme.primary : theme.surface,
                      borderColor: selected ? theme.primary : theme.outline,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={15}
                    color={selected ? theme.buttonText : theme.onSurfaceVariant}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      {
                        color: selected ? theme.buttonText : theme.onSurface,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View
            style={[
              styles.messageWrap,
              { backgroundColor: theme.surface, borderColor: theme.outline },
            ]}
          >
            <TextInput
              value={message}
              onChangeText={(value) => setMessage(value.slice(0, MAX_MESSAGE_LENGTH))}
              placeholder="What happened? Include what you expected and the steps that led to it."
              placeholderTextColor={theme.onSurfaceVariant}
              multiline
              textAlignVertical="top"
              style={[styles.messageInput, { color: theme.onSurface }]}
            />
            <Text
              style={[styles.counter, { color: theme.onSurfaceVariant }]}
            >
              {trimmed.length}/{MAX_MESSAGE_LENGTH}
            </Text>
          </View>
          {trimmed.length > 0 && trimmed.length < MIN_MESSAGE_LENGTH ? (
            <Text style={[styles.hint, { color: theme.onSurfaceVariant }]}>
              Add a little more detail ({MIN_MESSAGE_LENGTH} characters
              minimum).
            </Text>
          ) : null}

          <View
            style={[
              styles.diagnosticsCard,
              { backgroundColor: theme.surface, borderColor: theme.outline },
            ]}
          >
            <ToggleRow
              icon={
                <Ionicons
                  name="analytics-outline"
                  size={18}
                  color={theme.onSurfaceVariant}
                />
              }
              label="Include diagnostics"
              subtitle="App version, device, plan and recent errors. No passwords, tokens or audio."
              value={includeDiagnostics}
              onValueChange={setIncludeDiagnostics}
            />

            <View style={styles.diagRows}>
              <DiagRow
                label="App"
                value={`${diagnostics.app_version}${
                  diagnostics.build ? ` (${diagnostics.build})` : ""
                }`}
                theme={theme}
              />
              <DiagRow
                label="Device"
                value={`${diagnostics.device} · ${diagnostics.os}`}
                theme={theme}
              />
              <DiagRow
                label="Environment"
                value={`${diagnostics.environment} · ${diagnostics.locale}`}
                theme={theme}
              />
              <DiagRow
                label="Recent errors"
                value={String(diagnostics.errors.length)}
                theme={theme}
              />
            </View>
          </View>

          {error ? (
            <View
              style={[
                styles.errorBanner,
                { backgroundColor: "#EF444412", borderColor: "#EF444430" },
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={17}
                color="#EF4444"
              />
              <Text style={[styles.errorText, { color: theme.onSurface }]}>
                {error}
              </Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => void submit()}
            disabled={!canSubmit}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.primary,
                opacity: !canSubmit ? 0.5 : pressed ? 0.85 : 1,
              },
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color={theme.buttonText} />
            ) : (
              <>
                <Ionicons
                  name="send-outline"
                  size={16}
                  color={theme.buttonText}
                />
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.buttonText },
                  ]}
                >
                  Send report
                </Text>
              </>
            )}
          </Pressable>

          <Pressable onPress={openEmailFallback} style={styles.textButton}>
            <Text
              style={[styles.textButtonText, { color: theme.onSurfaceVariant }]}
            >
              Prefer email? {SUPPORT_EMAIL}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function DiagRow({
  label,
  value,
  theme,
}: {
  label: string;
  value: string;
  theme: ReturnType<typeof useAppTheme>["theme"];
}) {
  return (
    <View style={styles.diagRow}>
      <Text style={[styles.diagLabel, { color: theme.onSurfaceVariant }]}>
        {label}
      </Text>
      <Text
        style={[styles.diagValue, { color: theme.onSurface }]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  topGlow: {
    position: "absolute",
    top: -80,
    alignSelf: "center",
    width: "130%",
    height: 380,
    borderRadius: 400,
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
  headerSpacer: { width: 42 },
  content: {
    padding: 18,
    paddingBottom: 44,
    gap: 14,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    marginLeft: 2,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontSize: 12.5, fontWeight: "600" },
  messageWrap: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    minHeight: 150,
  },
  messageInput: {
    flex: 1,
    minHeight: 110,
    fontSize: 13.5,
    lineHeight: 20,
    padding: 0,
  },
  counter: {
    alignSelf: "flex-end",
    fontSize: 10.5,
    marginTop: 6,
  },
  hint: { fontSize: 11, marginLeft: 4 },
  diagnosticsCard: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 14,
  },
  diagRows: { gap: 7, marginTop: 4 },
  diagRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
  },
  diagLabel: { fontSize: 11.5, fontWeight: "600" },
  diagValue: { flex: 1, fontSize: 11.5, textAlign: "right" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorText: { flex: 1, fontSize: 11.5, lineHeight: 16 },
  primaryButton: {
    minHeight: 52,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryButtonText: { fontSize: 14, fontWeight: "700" },
  textButton: {
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  textButtonText: { fontSize: 12, fontWeight: "600" },
  successWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  successIcon: {
    width: 78,
    height: 78,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  successTitle: { fontSize: 19, fontWeight: "700", textAlign: "center" },
  successText: {
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 8,
    maxWidth: 320,
  },
  referencePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 16,
  },
  referenceLabel: { fontSize: 11, fontWeight: "600" },
  referenceValue: { fontSize: 12.5, fontWeight: "700", letterSpacing: 0.4 },
});
