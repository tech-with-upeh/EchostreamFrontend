/*
 * i18next's instance API (init/use/changeLanguage) lives on the default export;
 * the lint rule flags those names because the package also exports standalone
 * functions with the same names, which are not what we want here.
 */
/* eslint-disable import/no-named-as-default-member */
import * as SecureStore from "expo-secure-store";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import de from "@/locales/de";
import en from "@/locales/en";
import es from "@/locales/es";
import fr from "@/locales/fr";

export const LANGUAGE_KEY = "echostream.language";

export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English", flag: "🇬🇧" },
  { code: "fr", label: "Français", flag: "🇫🇷" },
  { code: "es", label: "Español", flag: "🇪🇸" },
  { code: "de", label: "Deutsch", flag: "🇩🇪" },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]["code"];

const CODES = SUPPORTED_LANGUAGES.map((language) => language.code as string);

/**
 * Device locale without pulling in expo-localization (a native module that
 * would force a dev-client rebuild). Hermes ships Intl, so this is enough.
 */
export function deviceLanguage(): LanguageCode {
  let locale = "en";
  try {
    locale = Intl.DateTimeFormat().resolvedOptions().locale ?? "en";
  } catch {
    // Hermes without Intl: fall through to English.
  }
  const base = locale.split(/[-_]/)[0].toLowerCase();
  return (CODES.includes(base) ? base : "en") as LanguageCode;
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    fr: { translation: fr },
    es: { translation: es },
    de: { translation: de },
  },
  lng: deviceLanguage(),
  fallbackLng: "en",
  // React re-renders on change; RN has no separate DOM escape hatch.
  interpolation: { escapeValue: false },
  returnNull: false,
});

/**
 * Apply the language the user picked last time, before the UI settles.
 * Resolves quickly; callers do not need to block the splash on it beyond the
 * usual session restore.
 */
export async function restoreLanguage(): Promise<void> {
  try {
    const stored = await SecureStore.getItemAsync(LANGUAGE_KEY);
    if (stored && CODES.includes(stored) && stored !== i18n.language) {
      await i18n.changeLanguage(stored);
    }
  } catch {
    // SecureStore unavailable (web preview): keep the device locale.
  }
}

export async function setLanguage(code: LanguageCode): Promise<void> {
  await i18n.changeLanguage(code);
  try {
    await SecureStore.setItemAsync(LANGUAGE_KEY, code);
  } catch {
    // Keeping the choice for this session is better than failing the tap.
  }
}

export function currentLanguage(): LanguageCode {
  const base = (i18n.language ?? "en").split(/[-_]/)[0];
  return (CODES.includes(base) ? base : "en") as LanguageCode;
}

export default i18n;
