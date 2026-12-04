import * as FileSystem from "expo-file-system/legacy";
import { previewTTS } from "./api";

const PREVIEW_TEXT =
  "Hey there! Welcome to EchoStream. I'm here to bring your words to life with a voice that sounds natural, clear, and expressive.";

const CACHE_DIR = `${FileSystem.cacheDirectory}voice-previews/`;

const inFlightRequests = new Map<string, Promise<string>>();

async function ensureCacheDirectory() {
  const info = await FileSystem.getInfoAsync(CACHE_DIR);

  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(CACHE_DIR, {
      intermediates: true,
    });
  }
}

function getCachePath(
  voiceId: string,
  provider: "edge" | "fish",
  variant = "preview",
) {
  return `${CACHE_DIR}${voiceId}-${provider}-${variant}.mp3`;
}

async function fileExists(path: string) {
  const info = await FileSystem.getInfoAsync(path);
  return info.exists;
}

async function arrayBufferToBase64(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);

  let binary = "";

  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);

    binary += String.fromCharCode(...chunk);
  }

  return globalThis.btoa(binary);
}

async function downloadAndCachePreview(
  voiceId: string,
  provider: "edge" | "fish" = "edge",
  text = PREVIEW_TEXT,
  variant = "preview",
): Promise<string> {
  await ensureCacheDirectory();

  const cachePath = getCachePath(voiceId, provider, variant);

  if (await fileExists(cachePath)) {
    return cachePath;
  }

  const audio = await previewTTS({
    text,
    voice: voiceId,
    provider,
  });

  const base64 = await arrayBufferToBase64(audio);

  await FileSystem.writeAsStringAsync(cachePath, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return cachePath;
}

/**
 * Resolve a cached mp3 for a voice, synthesising it on first use.
 *
 * ``text`` lets the onboarding "test alert" speak a real alert line instead of
 * the marketing sentence; the cache key includes the variant so the two never
 * collide.
 */
export async function getVoicePreview(
  voiceId: string,
  provider: "edge" | "fish" = "edge",
  text = PREVIEW_TEXT,
  variant = "preview",
): Promise<string> {
  const cachePath = getCachePath(voiceId, provider, variant);

  // Already cached.
  if (await fileExists(cachePath)) {
    return cachePath;
  }

  // Already being downloaded.
  const key = `${voiceId}-${provider}-${variant}`;
  const existingRequest = inFlightRequests.get(key);

  if (existingRequest) {
    return existingRequest;
  }

  const request = downloadAndCachePreview(voiceId, provider, text, variant);

  inFlightRequests.set(key, request);

  try {
    return await request;
  } finally {
    inFlightRequests.delete(key);
  }
}

export async function clearVoicePreviewCache() {
  await FileSystem.deleteAsync(CACHE_DIR, {
    idempotent: true,
  });
}
