import { Skeleton } from "@/components/common/Skeleton";
import FilterVoicesModal, {
  DEFAULT_FILTERS,
  VoiceFilters,
} from "@/components/voices/FilterVoicesModal";
import SearchBar from "@/components/voices/SearchBar";
import VoiceCard, { Voice } from "@/components/voices/VoiceCard";
import { useAppTheme } from "@/hooks/use-theme-color";
import { updatePreferences } from "@/lib/api";
import { deriveVoiceInfo } from "@/lib/helpers";
import type { EdgeVoice, FishVoice } from "@/lib/schema";
import { reportError } from "@/store/error.store";
import { usePreferencesStore } from "@/store/preference.store";
import { useUserStore } from "@/store/user.store";
import { useVoicesStore } from "@/store/voice.store";
import { useVoicePreviewStore } from "@/store/voicepreview.store";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import ISO6391 from "iso-639-1";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Provider = "edge" | "fish";
type ProviderFilter = "all" | Provider;
type SortKey = "default" | "name" | "language";

const SORT_ORDER: SortKey[] = ["default", "name", "language"];
const SORT_LABELS: Record<SortKey, string> = {
  default: "Default",
  name: "A–Z",
  language: "Language",
};

const PROVIDER_FILTERS: { key: ProviderFilter; label: string }[] = [
  { key: "all", label: "All" },
  // Labels describe access tier, never the TTS provider: "fish" voices unlock
  // at Essential and above, so "Pro" would wrongly imply the Pro plan.
  { key: "edge", label: "Free" },
  { key: "fish", label: "Premium" },
];

/**
 * A voice normalised for the grid: the VoiceCard payload plus the fields the
 * screen needs for search, filtering and sorting across both providers.
 */
type DisplayVoice = {
  key: string;
  playId: string; // id passed to the preview store
  provider: Provider;
  voice: Voice; // VoiceCard prop shape
  raw: EdgeVoice | FishVoice;
  name: string; // display name, also used for search/sort
  language: string; // normalised label used by the filter modal
  languages: string[]; // all normalised language labels
  gender: Voice["gender"];
  age: string; // normalised label ("" when the provider has no age data)
  searchText: string;
};

// Fish Audio reports language codes/names; the filter modal uses labels such
// as "Mandarin Chinese". Normalise both sides to the same vocabulary.
const LANGUAGE_ALIASES: Record<string, string> = {
  zh: "Mandarin Chinese",
  cn: "Mandarin Chinese",
  cmn: "Mandarin Chinese",
  chinese: "Mandarin Chinese",
  "mandarin chinese": "Mandarin Chinese",
};

const AGE_ALIASES: Record<string, string> = {
  young: "Young",
  "young adult": "Young",
  youth: "Young",
  teen: "Young",
  "middle-aged": "Middle-Aged",
  "middle aged": "Middle-Aged",
  middle_aged: "Middle-Aged",
  middleaged: "Middle-Aged",
  adult: "Middle-Aged",
  mature: "Middle-Aged",
  old: "Old",
  senior: "Old",
  elderly: "Old",
  kid: "Kid",
  child: "Kid",
  children: "Kid",
};

function normalizeLanguage(raw?: string | null): string {
  if (!raw) return "";

  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const code = lower.split(/[-_]/)[0];

  // The backend uses "unknown" for Fish voices without language metadata.
  if (lower === "unknown" || lower === "und") return "";

  return (
    LANGUAGE_ALIASES[lower] ??
    LANGUAGE_ALIASES[code] ??
    (ISO6391.getName(code) || trimmed)
  );
}

function normalizeGender(raw?: string | null): Voice["gender"] {
  const value = (raw ?? "").trim().toLowerCase();
  if (value.startsWith("m")) return "Male";
  if (value.startsWith("f")) return "Female";
  return "Non-binary";
}

function normalizeAge(raw?: string | null): string {
  if (!raw) return "";
  return AGE_ALIASES[raw.trim().toLowerCase()] ?? "";
}

function buildFishAvatarUrl(coverimage: string) {
  return `https://public-platform.r2.fish.audio/cdn-cgi/image/width=128,format=webp/${coverimage}`;
}

function fishToDisplayVoice(fv: FishVoice): DisplayVoice {
  const locale = fv.locale ?? "";
  const countryCode = locale.includes("-") ? locale.split("-")[1] : "";

  const languages = (fv.languages?.length ? fv.languages : [locale])
    .map(normalizeLanguage)
    .filter(Boolean);

  const language = languages[0] ?? "";
  const gender = normalizeGender(fv.gender);
  const age = normalizeAge(fv.age);
  const name = fv.name?.trim() || "Untitled voice";

  return {
    key: `fish-${fv.id}`,
    playId: fv.id,
    provider: "fish",
    raw: fv,
    name,
    language,
    languages,
    gender,
    age,
    searchText: [
      name,
      fv.description,
      ...languages,
      locale,
      age,
      gender,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase(),
    voice: {
      id: fv.id,
      name: fv.name,
      gender,
      short_name: fv.id,
      provider: "fish",
      description: fv.description,
      languageLabel: language || "Unknown",
      countryCode,
      avatarUri: fv.coverimage ? buildFishAvatarUrl(fv.coverimage) : undefined,
      avatarTint: "rgba(255, 185, 97, 0.16)",
    },
  };
}

function edgeToDisplayVoice(ev: EdgeVoice): DisplayVoice {
  const locale = ev.locale ?? "";
  const info = deriveVoiceInfo(ev.short_name);
  const derivedName = info.name ?? "";
  const name = derivedName.endsWith("Neural")
    ? derivedName.slice(0, -6)
    : derivedName || ev.name;

  const language = normalizeLanguage(locale);
  const countryCode = locale.includes("-") ? locale.split("-")[1] : "";
  const gender = normalizeGender(ev.gender);

  return {
    key: `edge-${ev.short_name}`,
    playId: ev.short_name,
    provider: "edge",
    raw: ev,
    name,
    language,
    languages: language ? [language] : [],
    gender,
    age: "", // the edge catalog does not expose age metadata
    searchText: [name, ev.name, language, locale, countryCode, ev.short_name]
      .filter(Boolean)
      .join(" ")
      .toLowerCase(),
    voice: {
      id: ev.id,
      name,
      gender,
      short_name: ev.short_name,
      // Use the card's "direct fields" mode instead of its edge derivation:
      // the edge catalog is large, and the edge path would fire an AI avatar
      // generation request for every card that scrolls into view.
      provider: "fish",
      description: "Neural",
      languageLabel: language || "Unknown",
      countryCode,
      avatarUri: `https://i.pravatar.cc/150?u=${encodeURIComponent(ev.short_name)}`,
      avatarTint: "rgba(0, 238, 252, 0.14)",
    },
  };
}

function compareByName(a: DisplayVoice, b: DisplayVoice) {
  return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
}

function compareVoices(a: DisplayVoice, b: DisplayVoice, sort: SortKey) {
  if (sort === "name") {
    const byName = compareByName(a, b);
    if (byName !== 0) return byName;
  } else if (sort === "language") {
    const byLanguage = (a.language || "~")
      .toLowerCase()
      .localeCompare((b.language || "~").toLowerCase());
    if (byLanguage !== 0) return byLanguage;

    const byName = compareByName(a, b);
    if (byName !== 0) return byName;
  } else {
    // Mirror the dashboard: Fish voices first, then Edge voices by locale.
    if (a.provider !== b.provider) return a.provider === "fish" ? -1 : 1;

    if (a.provider === "edge") {
      const aLocale = (a.raw as EdgeVoice).locale ?? "";
      const bLocale = (b.raw as EdgeVoice).locale ?? "";
      const byLocale = aLocale.localeCompare(bLocale);
      if (byLocale !== 0) return byLocale;
    }

    const byName = compareByName(a, b);
    if (byName !== 0) return byName;
  }

  return a.key.localeCompare(b.key);
}

export default function VoiceSelectScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();

  const isPhone = width < 600;
  const isTablet = width >= 600 && width < 900;

  const horizontalPadding = isPhone ? 16 : isTablet ? 28 : 40;
  const gridGap = isPhone ? 10 : isTablet ? 14 : 16;

  // Pick a column count that keeps cards close to their natural size instead
  // of stretching them (VoiceCard caps itself at 180pt wide).
  const minColumns = width < 360 ? 1 : isPhone ? 2 : 3;
  const fitColumns = Math.floor(
    (width - horizontalPadding * 2 + gridGap) / (170 + gridGap),
  );
  const numColumns = Math.max(minColumns, Math.min(8, fitColumns));

  const cardWidth = Math.min(
    (width - horizontalPadding * 2 - gridGap * (numColumns - 1)) /
      numColumns,
    180,
  );

  const voices = useVoicesStore((state) => state.voices);
  const loadingVoices = useVoicesStore((state) => state.isLoading);
  const fetchVoices = useVoicesStore((state) => state.fetchVoices);

  const user = useUserStore((state) => state.user);
  const canUseFish = user?.plan === "essential" || user?.plan === "pro";

  const setPreferences = usePreferencesStore((state) => state.setPreferences);
  const preferences = usePreferencesStore((state) => state.preferences);

  const { playingVoiceId, loadingVoiceId, playPreview, stopPreview } =
    useVoicePreviewStore();

  // Leaving the screen (back, push, unmount) must not leave a preview playing.
  useFocusEffect(
    useCallback(() => () => stopPreview(), [stopPreview]),
  );

  const [query, setQuery] = useState("");
  const [favorited, setFavorited] = useState<Record<string, boolean>>({});
  const [filters, setFilters] = useState<VoiceFilters>(DEFAULT_FILTERS);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("default");

  useEffect(() => {
    fetchVoices().catch((error) =>
      reportError(error, "Failed to load voices.", "voice-select"),
    );
  }, [fetchVoices]);

  const displayVoices = useMemo<DisplayVoice[]>(() => {
    if (!voices) return [];

    return [
      ...(voices.fish ?? []).map(fishToDisplayVoice),
      ...(voices.edge ?? []).map(edgeToDisplayVoice),
    ];
  }, [voices]);

  const ageFilterActive =
    !!filters.ageGroup && filters.ageGroup !== "All Age Groups";

  const activeFilterCount = [
    filters.language,
    filters.gender,
    ageFilterActive ? filters.ageGroup : null,
  ].filter(Boolean).length;

  const filteredVoices = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return displayVoices
      .filter((voice) => {
        if (providerFilter !== "all" && voice.provider !== providerFilter) {
          return false;
        }

        if (needle && !voice.searchText.includes(needle)) return false;

        if (
          filters.language &&
          !voice.languages.includes(filters.language)
        ) {
          return false;
        }

        if (filters.gender && voice.gender !== filters.gender) return false;

        if (ageFilterActive) {
          // Edge voices carry no age metadata, so a specific age group can
          // only ever match Fish voices.
          if (voice.provider !== "fish") return false;
          if (voice.age !== filters.ageGroup) return false;
        }

        return true;
      })
      .sort((a, b) => compareVoices(a, b, sortKey));
  }, [
    displayVoices,
    query,
    providerFilter,
    filters.language,
    filters.gender,
    filters.ageGroup,
    ageFilterActive,
    sortKey,
  ]);

  const cycleSort = () => {
    setSortKey(
      (current) =>
        SORT_ORDER[(SORT_ORDER.indexOf(current) + 1) % SORT_ORDER.length],
    );
  };

  const toggleFavorite = (id: string) => {
    setFavorited((current) => ({ ...current, [id]: !current[id] }));
  };

  const togglePlay = (dv: DisplayVoice) => {
    if (playingVoiceId === dv.playId) {
      stopPreview();
      return;
    }

    playPreview(dv.playId, dv.provider, {
      speed: (preferences?.speed ?? 100) / 100,
      volume: (preferences?.volume ?? 100) / 100,
    }).catch((error) =>
      reportError(
        error,
        "Unable to play this voice preview.",
        "voice-select.preview",
      ),
    );
  };

  const handleSelect = async (dv: DisplayVoice) => {
    const payload =
      dv.provider === "fish"
        ? {
            tts_provider: "fish" as const,
            fish_voice_id: (dv.raw as FishVoice).id,
            fish_model: "s2-pro" as const,
            voice: dv.voice.name,
          }
        : {
            tts_provider: "edge" as const,
            voice: (dv.raw as EdgeVoice).short_name,
          };

    try {
      const updated = await updatePreferences(payload);
      setPreferences(updated);

      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace("/(dashboard)");
      }
    } catch (error) {
      reportError(error, "Failed to update your voice.", "voice-select.select");
    }
  };

  const showSkeletons = loadingVoices && displayVoices.length === 0;
  const hasActiveSearch =
    !!query.trim() || activeFilterCount > 0 || providerFilter !== "all";

  const countLabel =
    showSkeletons
      ? "Loading voices…"
      : `${filteredVoices.length} voice${filteredVoices.length === 1 ? "" : "s"}`;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
      edges={["top", "left", "right"]}
    >
      {/* Background */}
      <View style={StyleSheet.absoluteFillObject}>
        <LinearGradient
          colors={theme.bgGradient}
          style={StyleSheet.absoluteFillObject}
        />
      </View>

      {/* ================= HEADER ================= */}
      <View
        style={[
          styles.header,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: isPhone ? 6 : 10,
            paddingBottom: isPhone ? 12 : 16,
          },
        ]}
      >
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace("/(dashboard)")
          }
          style={[styles.headerButton, { backgroundColor: theme.surfaceVariant }]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={theme.onSurface} />
        </Pressable>

        <Text
          numberOfLines={1}
          style={[
            styles.headerTitle,
            {
              color: theme.onSurface,
              fontSize: isPhone ? 17 : 19,
            },
          ]}
        >
          Explore AI Voices
        </Text>

        <Pressable
          onPress={() => setFilterModalVisible(true)}
          style={[styles.headerButton, { backgroundColor: theme.surfaceVariant }]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Filter voices"
        >
          <Ionicons name="options-outline" size={20} color={theme.onSurface} />

          {activeFilterCount > 0 && (
            <View
              style={[
                styles.filterBadge,
                {
                  backgroundColor: theme.primary,
                  borderColor: theme.background,
                },
              ]}
            >
              <Text
                style={[styles.filterBadgeText, { color: theme.buttonText }]}
              >
                {activeFilterCount}
              </Text>
            </View>
          )}
        </Pressable>
      </View>

      {/* ================= SEARCH ================= */}
      <View
        style={[
          styles.searchWrapper,
          {
            paddingHorizontal: horizontalPadding,
            marginBottom: isPhone ? 10 : 14,
          },
        ]}
      >
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search voices, languages…"
        />
      </View>

      {/* ================= TOOLBAR ================= */}
      <View
        style={[
          styles.toolbar,
          {
            paddingHorizontal: horizontalPadding,
            marginBottom: 10,
          },
        ]}
      >
        <View style={styles.providerChips}>
          {PROVIDER_FILTERS.map((option) => {
            const selected = providerFilter === option.key;

            return (
              <Pressable
                key={option.key}
                onPress={() => setProviderFilter(option.key)}
                style={[
                  styles.providerChip,
                  {
                    backgroundColor: selected
                      ? theme.primary
                      : theme.surfaceVariant,
                  },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[
                    styles.providerChipText,
                    {
                      color: selected
                        ? theme.buttonText
                        : theme.onSurfaceVariant,
                    },
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={cycleSort}
          style={[styles.sortButton, { backgroundColor: theme.surfaceVariant }]}
          accessibilityRole="button"
          accessibilityLabel={`Sort: ${SORT_LABELS[sortKey]}. Tap to change.`}
        >
          <Ionicons
            name="swap-vertical"
            size={13}
            color={theme.onSurfaceVariant}
          />
          <Text
            style={[styles.sortText, { color: theme.onSurfaceVariant }]}
            numberOfLines={1}
          >
            {SORT_LABELS[sortKey]}
          </Text>
        </Pressable>
      </View>

      <View
        style={[styles.metaRow, { paddingHorizontal: horizontalPadding }]}
      >
        <Text style={[styles.metaText, { color: theme.onSurfaceVariant }]}>
          {countLabel}
        </Text>

        {ageFilterActive && (
          <Text
            style={[styles.metaHint, { color: theme.onSurfaceVariant }]}
            numberOfLines={1}
          >
            Age applies to Premium voices
          </Text>
        )}
      </View>

      {/* ================= VOICE GRID ================= */}
      <FlatList
        key={`grid-${numColumns}`}
        data={filteredVoices}
        keyExtractor={(item) => item.key}
        numColumns={numColumns}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.gridContent,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: isPhone ? 30 : 50,
            gap: gridGap,
          },
        ]}
        columnWrapperStyle={{
          gap: gridGap,
          justifyContent: "center",
        }}
        renderItem={({ item }) => (
          <View style={{ width: cardWidth, alignItems: "center" }}>
            <VoiceCard
              voice={item.voice}
              favorited={!!favorited[item.playId]}
              isPlaying={playingVoiceId === item.playId}
              isPlayingPreviewLoading={loadingVoiceId === item.playId}
              onToggleFavorite={() => toggleFavorite(item.playId)}
              onTogglePlay={() => togglePlay(item)}
              onSelect={() => handleSelect(item)}
              locked={item.provider === "fish" && !canUseFish}
              onUpgradePress={() => router.push("/pricing")}
              theme={theme}
            />
          </View>
        )}
        ListEmptyComponent={
          showSkeletons ? (
            <View style={[styles.skeletonGrid, { gap: gridGap }]}>
              {Array.from({ length: numColumns * 2 }).map((_, index) => (
                <View
                  key={`skeleton-${index}`}
                  style={[
                    styles.skeletonCard,
                    {
                      width: cardWidth,
                      backgroundColor: theme.surfaceVariant,
                    },
                  ]}
                >
                  <Skeleton height={68} width={68} borderRadius={34} />
                  <Skeleton height={20} width={100} borderRadius={6} />
                  <Skeleton height={20} width={100} borderRadius={6} />
                  <View style={styles.skeletonFooter}>
                    <Skeleton height={25} width={25} borderRadius={30} />
                    <Skeleton height={30} width={70} borderRadius={6} />
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyState}>
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: theme.surfaceVariant },
                ]}
              >
                <Ionicons
                  name="search"
                  size={26}
                  color={theme.onSurfaceVariant}
                />
              </View>

              <Text style={[styles.emptyTitle, { color: theme.onSurface }]}>
                No voices found
              </Text>

              <Text
                style={[styles.emptyText, { color: theme.onSurfaceVariant }]}
              >
                {query.trim()
                  ? `No voices match “${query.trim()}”.`
                  : hasActiveSearch
                    ? "No voices match your filters."
                    : "No voices are available right now."}
              </Text>
            </View>
          )
        }
      />

      {/* ================= FILTER MODAL ================= */}
      <FilterVoicesModal
        visible={filterModalVisible}
        initialFilters={filters}
        onClose={() => setFilterModalVisible(false)}
        onApply={setFilters}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontWeight: "700",
    letterSpacing: -0.3,
    marginHorizontal: 12,
  },

  filterBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },

  filterBadgeText: {
    fontSize: 9,
    fontWeight: "800",
  },

  searchWrapper: {
    width: "100%",
  },

  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },

  providerChips: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },

  providerChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
  },

  providerChipText: {
    fontSize: 12,
    fontWeight: "700",
  },

  sortButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9999,
  },

  sortText: {
    fontSize: 12,
    fontWeight: "700",
  },

  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },

  metaText: {
    fontSize: 12,
    fontWeight: "600",
  },

  metaHint: {
    flexShrink: 1,
    fontSize: 11,
    textAlign: "right",
  },

  gridContent: {
    alignItems: "stretch",
  },

  skeletonGrid: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
  },

  skeletonCard: {
    height: 180,
    borderRadius: 18,
    padding: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },

  skeletonFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },

  emptyState: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 70,
  },

  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },

  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 5,
  },

  emptyText: {
    fontSize: 13,
    textAlign: "center",
  },
});
