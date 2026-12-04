import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import CountryFlag from "react-native-country-flag";
import Animated, {
  Easing,
  FadeInDown,
  FadeInUp,
  LinearTransition,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { useAppTheme } from "@/hooks/use-theme-color";
import {
  ApiError,
  completeOnboarding,
  getPreferences,
  getVoices,
  updatePreferences,
} from "@/lib/api";
import type { EdgeVoice, FishVoice } from "@/lib/schema";
import {
  connectTikTokProfile,
  lookupTikTokProfile,
  type TikTokLookupResult,
} from "@/lib/tiktok";
import { reportError } from "@/store/error.store";
import { useUserStore } from "@/store/user.store";
import { usePreferencesStore } from "@/store/preference.store";
import { useVoicePreviewStore } from "@/store/voicepreview.store";
import TikTokConfirmDialog from "@/components/dashboard/ttconfirm";

const TOTAL_STEPS = 3;

type VoiceRow = {
  key: string;
  name: string;
  meta: string;
  /** Edge short_name or Fish model id — what previews and preferences use. */
  id: string;
  provider: "edge" | "fish";
  /** ISO country for the flag next to the gender. */
  country: string;
  /** Premium voices preview but cannot be chosen on a free plan. */
  locked: boolean;
};

/** Fish voices only carry a language, so map it to a representative country. */
const LANGUAGE_COUNTRY: Record<string, string> = {
  en: "US",
  es: "ES",
  fr: "FR",
  de: "DE",
  pt: "PT",
  it: "IT",
  ru: "RU",
  ja: "JP",
  ko: "KR",
  zh: "CN",
};

/**
 * The catalogue's ``name`` is the raw Edge display name
 * ("Microsoft Server Speech Text to Speech Voice (en-AU, WilliamMultilingualNeural)").
 * ``short_name`` carries the useful part: en-AU-WilliamMultilingualNeural.
 */
function capitalize(value: string | null | undefined) {
  const text = (value ?? "").trim();
  if (!text) return "Voice";
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

function voiceLabel(voice: EdgeVoice): string {
  const raw = voice.short_name.split("-")[2] ?? voice.name;
  const cleaned = raw
    .replace(/MultilingualNeural$/, "")
    .replace(/Neural$/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
  return cleaned || voice.name;
}
/** Enough choice without an endless list on a phone screen. */
const FREE_VOICE_LIMIT = 4;
const PRO_VOICE_LIMIT = 3;

/**
 * Curated free voices. The catalogue is alphabetical, so the first few English
 * entries are en-AU/en-CA — a strange first impression. These are the ones
 * most people expect to hear.
 */
const FEATURED_FREE_VOICES = [
  "en-US-GuyNeural",
  "en-US-AriaNeural",
  "en-GB-SoniaNeural",
  "en-US-JennyNeural",
];

/**
 * First-run wizard: connect TikTok, pick a voice, hear a test alert.
 *
 * Every step is skippable. Skipping stores ``onboarding_skipped_at`` on the
 * server, which keeps a "Finish setup" card on the dashboard instead of
 * pretending the account is configured.
 */
export default function OnboardingScreen() {
  const { theme } = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const fetchUser = useUserStore((state) => state.fetchUser);

  const [step, setStep] = useState(0);
  const [tiktok, setTiktok] = useState("");
  const [voices, setVoices] = useState<EdgeVoice[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(true);
  const [voiceId, setVoiceId] = useState<string | null>(null);
  /** Locked, preview-only entries shown under "Premium voices". */
  const [proVoices, setProVoices] = useState<FishVoice[]>([]);
  /** The voice already on the account, so an unchanged step is not re-saved. */
  const [savedVoice, setSavedVoice] = useState<string | null>(null);
  /** What the server already has, so an unchanged step is not re-saved. */
  const [savedTiktok, setSavedTiktok] = useState<string | null>(null);
  /** Result of the read-only handle lookup that the confirm dialog shows. */
  const [lookup, setLookup] = useState<TikTokLookupResult | null>(null);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Shared with the rest of the app, so a preview started here stops when the
  // wizard closes and the audio mode is set the same way everywhere.
  const { playingVoiceId, loadingVoiceId, playPreview, stopPreview } =
    useVoicePreviewStore();

  useEffect(() => stopPreview, [stopPreview]);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const [preferences, catalogue] = await Promise.all([
          getPreferences().catch(() => null),
          getVoices(),
        ]);
        if (!active) return;

        if (preferences?.tiktok_username) {
          setTiktok(preferences.tiktok_username);
          setSavedTiktok(preferences.tiktok_username.toLowerCase());
        }
        if (preferences?.voice) {
          setVoiceId(preferences.voice);
          setSavedVoice(preferences.voice);
        }

        const all = catalogue.edge ?? [];
        const byShortName = new Map(all.map((voice) => [voice.short_name, voice]));

        let shortlist = FEATURED_FREE_VOICES.map((id) => byShortName.get(id)).filter(
          (voice): voice is EdgeVoice => Boolean(voice),
        );

        // Catalogue drift: top the list up from the English pool.
        if (shortlist.length < FREE_VOICE_LIMIT) {
          const english = all.filter((voice) =>
            voice.locale?.toLowerCase().startsWith("en"),
          );
          for (const voice of english) {
            if (shortlist.length >= FREE_VOICE_LIMIT) break;
            if (!shortlist.some((entry) => entry.short_name === voice.short_name)) {
              shortlist.push(voice);
            }
          }
        }

        // Keep the voice already on the account visible, or the step opens
        // with nothing selected and the test alert has nothing to say.
        const saved = preferences?.voice;
        if (saved && !shortlist.some((voice) => voice.short_name === saved)) {
          const match = byShortName.get(saved);
          if (match) {
            shortlist = [match, ...shortlist].slice(0, FREE_VOICE_LIMIT + 1);
          }
        }

        setVoices(shortlist);
        const fish = catalogue.fish ?? [];
        const englishFish = fish.filter((voice) =>
          (voice.languages ?? []).some((code) =>
            code.toLowerCase().startsWith("en"),
          ),
        );
        // Catalogue names include fan-made oddities ("ALEX_CHIKNA", 40-char
        // game titles). Keep the list looking like a product, not a dump.
        const presentable = englishFish.filter(
          (voice) =>
            voice.name &&
            !voice.name.includes("_") &&
            voice.name.length <= 28,
        );
        setProVoices(
          (presentable.length >= PRO_VOICE_LIMIT
            ? presentable
            : englishFish.length
              ? englishFish
              : fish
          ).slice(0, PRO_VOICE_LIMIT),
        );
      } catch (error) {
        if (active) reportError(error, t("onboarding.errors.save"), "onboarding.load");
      } finally {
        if (active) setLoadingVoices(false);
      }
    })();

    return () => {
      active = false;
    };
    // Intentionally once: this is the wizard's initial load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const normalizedTiktok = useMemo(
    () => tiktok.trim().replace(/^@+/, "").toLowerCase(),
    [tiktok],
  );

  const stepValid = useMemo(() => {
    if (step === 0) return normalizedTiktok.length >= 2;
    if (step === 1) return Boolean(voiceId);
    return true;
  }, [step, normalizedTiktok, voiceId]);

  /**
   * Resolve the handle to a real profile (avatar + display name) and ask the
   * user to confirm it. Same flow as the dashboard card: nothing is saved
   * until they say yes.
   */
  async function runLookup(handle: string) {
    setBusy(true);
    setConnectError(null);
    try {
      const result = await lookupTikTokProfile(handle);
      setLookup(result);
      setConfirmVisible(true);
    } catch (error) {
      reportError(error, t("onboarding.errors.lookup"), "onboarding.lookup");
      setLookup({
        ok: false,
        message: t("onboarding.errors.lookup"),
      });
      setConfirmVisible(true);
    } finally {
      setBusy(false);
    }
  }

  async function confirmTikTok() {
    if (!lookup?.ok || confirming) return;

    setConfirming(true);
    setConnectError(null);
    try {
      const connection = await connectTikTokProfile(lookup.profile.username);

      // The background image sync may lag, so apply the avatar we already
      // resolved — the dashboard avatar updates immediately after this.
      const currentImage = useUserStore.getState().user?.tt_image;
      if (!currentImage || currentImage === connection.tt_image) {
        useUserStore.getState().applyTikTokImage(
          connection.profile.avatar_url ?? null,
        );
      }
      void usePreferencesStore.getState().fetchPreferences(true).catch(() => {});

      setTiktok(connection.tiktok_username);
      setSavedTiktok(connection.tiktok_username.toLowerCase());
      setLookup(null);
      setConfirmVisible(false);
      setStep(1);
    } catch (error) {
      const message =
        error instanceof ApiError && error.detail
          ? error.detail
          : t("onboarding.errors.save");
      setConnectError(message);
    } finally {
      setConfirming(false);
    }
  }

  function dismissLookup() {
    if (confirming) return;
    setConnectError(null);
    setConfirmVisible(false);
  }

  /**
   * Tap again while it is playing or loading to stop, exactly like the voice
   * cards. The test alert reuses the same pipeline with a different line.
   */
  function togglePreview(
    id: string,
    provider: "edge" | "fish",
    variant: "preview" | "test" = "preview",
  ) {
    if (playingVoiceId === id || loadingVoiceId === id) {
      stopPreview();
      return;
    }

    void playPreview(
      id,
      provider,
      variant === "test"
        ? { text: t("onboarding.testLine"), variant: "test" }
        : undefined,
    ).catch((error) =>
      reportError(error, t("onboarding.errors.save"), "onboarding.preview"),
    );
  }

  async function finish(skipped: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await completeOnboarding(skipped);
      await fetchUser(true);
      router.replace("/(dashboard)");
    } catch (error) {
      reportError(error, t("onboarding.errors.save"), "onboarding.finish");
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (busy) return;

    if (step === 0) {
      if (!stepValid) {
        reportError(t("onboarding.errors.tiktok"), undefined, "onboarding.tiktok");
        return;
      }
      // Changing an existing username is rate-limited to once every 7 days, so
      // only run the lookup when the handle actually changed.
      if (normalizedTiktok === savedTiktok) {
        setStep(1);
        return;
      }

      await runLookup(normalizedTiktok);
      return;
    }

    if (step === 1) {
      if (!stepValid) {
        reportError(t("onboarding.errors.voice"), undefined, "onboarding.voice");
        return;
      }
      // Saving would switch a Pro user from Fish to Edge for no reason.
      if (voiceId === savedVoice) {
        setStep(2);
        return;
      }
      setBusy(true);
      try {
        await updatePreferences({ voice: voiceId, tts_provider: "edge" });
        setStep(2);
      } catch (error) {
        reportError(error, t("onboarding.errors.save"), "onboarding.voice");
      } finally {
        setBusy(false);
      }
      return;
    }

    await finish(false);
  }

  const selectedVoice =
    voices.find((voice) => voice.short_name === voiceId) ?? null;

  /*
   * Free and premium voices in one list, alternating, so the paid ones read as
   * "more of the same catalogue" rather than a separate, gated shelf. Premium
   * rows can be previewed; only their *selection* is locked.
   */
  const voiceRows = useMemo<VoiceRow[]>(() => {
    const free: VoiceRow[] = voices.map((voice) => ({
      key: `edge-${voice.short_name}`,
      name: voiceLabel(voice),
      meta: capitalize(voice.gender),
      id: voice.short_name,
      provider: "edge",
      country: voice.locale?.split("-")[1] ?? "US",
      locked: false,
    }));

    const premium: VoiceRow[] = proVoices.map((voice) => ({
      key: `fish-${voice.id}`,
      name: voice.name,
      meta: capitalize(voice.gender),
      id: voice.id,
      provider: "fish",
      country:
        LANGUAGE_COUNTRY[(voice.languages?.[0] ?? "en").slice(0, 2).toLowerCase()] ??
        "US",
      locked: true,
    }));

    const merged: VoiceRow[] = [];
    for (let index = 0; index < Math.max(free.length, premium.length); index += 1) {
      if (free[index]) merged.push(free[index]);
      if (premium[index]) merged.push(premium[index]);
    }
    return merged;
  }, [voices, proVoices]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <LinearGradient
        colors={[theme.topGlow, "transparent"]}
        style={styles.ambientGlow}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 120 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <Text style={[styles.progress, { color: theme.onSurfaceVariant }]}>
            {t("onboarding.progress", {
              current: step + 1,
              total: TOTAL_STEPS,
            })}
          </Text>
          <Pressable
            onPress={() => void finish(true)}
            hitSlop={12}
            disabled={busy}
          >
            <Text style={[styles.skip, { color: theme.primaryDim }]}>
              {t("common.skip")}
            </Text>
          </Pressable>
        </View>

        <View style={styles.dots}>
          {Array.from({ length: TOTAL_STEPS }).map((_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                {
                  backgroundColor:
                    index <= step ? theme.primary : theme.surfaceVariant,
                  width: index === step ? 26 : 8,
                },
              ]}
            />
          ))}
        </View>

        {step === 0 && (
          <Animated.View entering={FadeInDown.duration(420)}>
            <StepHeader
              icon="logo-tiktok"
              title={t("onboarding.tiktokTitle")}
              body={t("onboarding.tiktokBody")}
              theme={theme}
            />
            <View
              style={[
                styles.inputRow,
                { borderColor: theme.outline, backgroundColor: theme.surfaceVariant },
              ]}
            >
              <Text style={[styles.at, { color: theme.onSurfaceVariant }]}>@</Text>
              <TextInput
                value={tiktok.replace(/^@+/, "")}
                onChangeText={setTiktok}
                placeholder={t("onboarding.tiktokPlaceholder").replace(/^@/, "")}
                placeholderTextColor={theme.onSurfaceVariant}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, { color: theme.onSurface }]}
              />
            </View>
            <View style={styles.noteRow}>
              <Ionicons name="lock-closed-outline" size={14} color={theme.onSurfaceVariant} />
              <Text style={[styles.note, { color: theme.onSurfaceVariant }]}>
                {t("onboarding.tiktokNote")}
              </Text>
            </View>
          </Animated.View>
        )}

        {step === 1 && (
          <Animated.View entering={FadeInDown.duration(420)}>
            <StepHeader
              icon="mic-outline"
              title={t("onboarding.voiceTitle")}
              body={t("onboarding.voiceBody")}
              theme={theme}
            />
            {loadingVoices ? (
              <ActivityIndicator style={styles.loader} color={theme.primary} />
            ) : (
              voiceRows.map((row) => (
                <VoiceRowItem
                  key={row.key}
                  row={row}
                  selected={!row.locked && row.id === voiceId}
                  playing={playingVoiceId === row.id}
                  loading={loadingVoiceId === row.id}
                  theme={theme}
                  onSelect={() => {
                    if (!row.locked) setVoiceId(row.id);
                  }}
                  onPreview={() => togglePreview(row.id, row.provider)}
                />
              ))
            )}
          </Animated.View>
        )}

        {step === 2 && (
          <Animated.View entering={FadeInDown.duration(420)}>
            <StepHeader
              icon="volume-high-outline"
              title={t("onboarding.testTitle")}
              body={t("onboarding.testBody")}
              theme={theme}
            />
            <Pressable
              onPress={() =>
                selectedVoice &&
                togglePreview(selectedVoice.short_name, "edge", "test")
              }
              disabled={!selectedVoice}
              style={[
                styles.testCard,
                { borderColor: theme.primary, backgroundColor: theme.surfaceVariant },
              ]}
            >
              {selectedVoice &&
              loadingVoiceId === selectedVoice.short_name ? (
                <ActivityIndicator size="large" color={theme.primary} />
              ) : selectedVoice &&
                playingVoiceId === selectedVoice.short_name ? (
                <View style={styles.testPlaying}>
                  <Ionicons name="pause" size={30} color={theme.primary} />
                  <MiniWave color={theme.primary} />
                </View>
              ) : (
                <Ionicons
                  name="play-circle"
                  size={44}
                  color={theme.primary}
                />
              )}
              <Text style={[styles.testLabel, { color: theme.onSurface }]}>
                {t("onboarding.playSample")}
              </Text>
              {selectedVoice ? (
                <Text style={[styles.voiceMeta, { color: theme.onSurfaceVariant }]}>
                  {voiceLabel(selectedVoice)}
                </Text>
              ) : null}
            </Pressable>
          </Animated.View>
        )}
      </ScrollView>

      <Animated.View
        entering={FadeInUp.duration(420)}
        style={[
          styles.footer,
          {
            paddingBottom: insets.bottom + 16,
            backgroundColor: theme.background,
            borderTopColor: theme.outline,
          },
        ]}
      >
        <Pressable
          onPress={() => void next()}
          disabled={busy || (step === 2 && !selectedVoice)}
          style={({ pressed }) => [
            styles.cta,
            {
              backgroundColor: theme.primary,
              opacity: pressed || busy ? 0.7 : 1,
            },
          ]}
        >
          {busy ? (
            <ActivityIndicator color={theme.buttonText} />
          ) : (
            <Text style={[styles.ctaText, { color: theme.buttonText }]}>
              {step === 2 ? t("onboarding.finish") : t("common.continue")}
            </Text>
          )}
        </Pressable>
      </Animated.View>

      <TikTokConfirmDialog
        visible={confirmVisible}
        result={lookup}
        confirming={confirming}
        error={connectError}
        onConfirm={() => void confirmTikTok()}
        onDismiss={dismissLookup}
        onRetry={() => void runLookup(normalizedTiktok)}
      />
    </View>
  );
}

/** Three bars bouncing out of phase while a preview plays. */
function MiniWave({ color }: { color: string }) {
  return (
    <View style={styles.miniWaveRow}>
      {[0, 1, 2].map((index) => (
        <MiniWaveBar key={index} index={index} color={color} />
      ))}
    </View>
  );
}

function MiniWaveBar({ index, color }: { index: number; color: string }) {
  const height = useSharedValue(4);

  useEffect(() => {
    const duration = 300 + index * 60;
    height.value = withRepeat(
      withSequence(
        withTiming(4 + Math.random() * 10, {
          duration,
          easing: Easing.inOut(Easing.ease),
        }),
        withTiming(3, { duration, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
    return () => cancelAnimation(height);
    // height/index are stable for the life of this bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const barStyle = useAnimatedStyle(() => ({ height: height.value }));

  return (
    <Animated.View
      style={[styles.miniWaveBar, { backgroundColor: color }, barStyle]}
    />
  );
}


/**
 * One row in the picker.
 *
 * Hierarchy is carried by scale + background: the selected row is full size and
 * white with a glow, everything else sits slightly smaller on the page colour so
 * only one thing competes for attention.
 */
function VoiceRowItem({
  row,
  selected,
  playing,
  loading,
  theme,
  onSelect,
  onPreview,
}: {
  row: VoiceRow;
  selected: boolean;
  playing: boolean;
  loading: boolean;
  theme: ReturnType<typeof useAppTheme>["theme"];
  onSelect: () => void;
  onPreview: () => void;
}) {
  const scale = useSharedValue(selected ? 1 : 0.96);

  useEffect(() => {
    scale.value = withTiming(selected ? 1 : 0.96, {
      duration: 220,
      easing: Easing.out(Easing.quad),
    });
    // `scale` is a stable shared value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={scaleStyle}>
      <Pressable
        onPress={onSelect}
        style={[
          styles.voiceRow,
          {
            backgroundColor: selected ? theme.surface : theme.background,
            borderWidth: selected ? 0 : StyleSheet.hairlineWidth,
            borderColor: theme.outline,
          },
          selected && {
            boxShadow: `0px 10px 26px ${theme.primary}4d`,
          },
        ]}
      >
        <View style={styles.voiceInfo}>
          <Text
            style={[styles.voiceName, { color: theme.onSurface }]}
            numberOfLines={1}
          >
            {row.name}
          </Text>
          <View style={styles.voiceMetaRow}>
            <Text
              style={[
                styles.voiceMeta,
                {
                  color: selected
                    ? theme.onSurfaceVariant
                    : `${theme.onSurfaceVariant}cc`,
                },
              ]}
            >
              {row.meta}
            </Text>
            <Text style={[styles.voiceMetaDot, { color: theme.outline }]}>·</Text>
            <CountryFlag
              isoCode={row.country}
              size={11}
              style={styles.voiceFlag}
            />
          </View>
        </View>

        <Animated.View
          layout={LinearTransition.duration(220)}
          style={styles.previewSlot}
        >
          {loading ? (
            <View style={[styles.playPill, { backgroundColor: theme.primary }]}>
              <ActivityIndicator size="small" color={theme.buttonText} />
            </View>
          ) : playing ? (
            <Pressable
              onPress={onPreview}
              hitSlop={10}
              style={[styles.playPill, { backgroundColor: theme.primary }]}
            >
              <Ionicons name="pause" size={13} color={theme.buttonText} />
              <MiniWave color={theme.buttonText} />
            </Pressable>
          ) : (
            <Pressable
              onPress={onPreview}
              hitSlop={10}
              style={[styles.playPill, { backgroundColor: theme.primary }]}
            >
              <Ionicons name="play" size={14} color={theme.buttonText} />
            </Pressable>
          )}
        </Animated.View>

        {row.locked ? (
          <View style={[styles.proPill, { borderColor: theme.primary }]}>
            <Ionicons name="lock-closed" size={9} color={theme.primary} />
            <Text style={[styles.proPillText, { color: theme.primary }]}>
              PRO
            </Text>
          </View>
        ) : (
          <Ionicons
            name={selected ? "checkmark-circle" : "ellipse-outline"}
            size={22}
            color={selected ? theme.primary : theme.onSurfaceVariant}
          />
        )}
      </Pressable>
    </Animated.View>
  );
}

function StepHeader({
  icon,
  title,
  body,
  theme,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  theme: ReturnType<typeof useAppTheme>["theme"];
}) {
  return (
    <View style={styles.header}>
      <View style={[styles.iconWrap]}>
        <Ionicons name={icon} size={26} color={theme.primary} />
      </View>
      <Text style={[styles.title, { color: theme.onSurface }]}>{title}</Text>
      <Text style={[styles.body, { color: theme.onSurfaceVariant }]}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  ambientGlow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 320,
  },
  content: { paddingHorizontal: 22 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  progress: { fontSize: 13, fontWeight: "600" },
  skip: { fontSize: 14, fontWeight: "700" },
  dots: { flexDirection: "row", gap: 6, marginTop: 14, marginBottom: 26 },
  dot: { height: 8, borderRadius: 4 },
  header: { marginBottom: 24 },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: { fontSize: 26, fontWeight: "800", letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 22, marginTop: 8 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 58,
    gap: 6,
  },
  at: { fontSize: 17, fontWeight: "700" },
  input: { flex: 1, fontSize: 16, height: "100%" },
  noteRow: { flexDirection: "row", gap: 8, marginTop: 14, alignItems: "flex-start" },
  note: { flex: 1, fontSize: 12, lineHeight: 17 },
  loader: { marginTop: 20 },
  voiceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  previewSlot: { alignItems: "center", justifyContent: "center" },
  proPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  proPillText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
  playPill: {
    height: 34,
    minWidth: 34,
    borderRadius: 17,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 10,
  },
  miniWaveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    height: 14,
  },
  miniWaveBar: { width: 2.5, borderRadius: 2 },
  voiceInfo: { flex: 1 },
  voiceName: { fontSize: 15, fontWeight: "700" },
  voiceMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 3,
  },
  voiceMeta: { fontSize: 12 },
  voiceMetaDot: { fontSize: 12 },
  voiceFlag: { borderRadius: 2 },

  testCard: {
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 32,
    alignItems: "center",
    gap: 8,
  },
  testLabel: { fontSize: 15, fontWeight: "700" },
  testPlaying: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 44,
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 22,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cta: {
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { fontSize: 16, fontWeight: "800" },
});
