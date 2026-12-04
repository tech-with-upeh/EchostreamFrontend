import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";

/**
 * Sequential audio queue for live sessions. TTS clips and alert sounds must
 * never overlap, so everything is played one item at a time in arrival order.
 */

const MAX_QUEUE = 12;
const PLAY_TIMEOUT_MS = 60_000;
const CACHE_PREFIX = `${FileSystem.cacheDirectory ?? ""}live-tts/`;

type QueueItem = {
  source: string | Promise<string>;
  cleanup?: () => void | Promise<void>;
  /** 0..1, already normalised by the caller. */
  volume?: number;
};

const queue: QueueItem[] = [];
let currentPlayer: AudioPlayer | null = null;
let finishCurrent: (() => void) | null = null;
let isPumping = false;
let generation = 0;

function disposePlayer(player: AudioPlayer | null) {
  if (!player) return;
  try {
    player.pause();
    player.remove();
  } catch {
    // Player may already be disposed.
  }
}

async function deleteFile(uri: string) {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Cache cleanup is best-effort.
  }
}

async function ensureCacheDir() {
  if (!CACHE_PREFIX) return;
  const info = await FileSystem.getInfoAsync(CACHE_PREFIX);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(CACHE_PREFIX, {
      intermediates: true,
    });
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return globalThis.btoa(binary);
}

async function writeTtsFile(buffer: ArrayBuffer, id: string) {
  await ensureCacheDir();
  const safeId =
    id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || String(Date.now());
  const path = `${CACHE_PREFIX}${safeId}-${Date.now()}.mp3`;
  await FileSystem.writeAsStringAsync(path, arrayBufferToBase64(buffer), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return path;
}

async function playItem(item: QueueItem, myGeneration: number) {
  let source: string;
  try {
    source = await item.source;
  } catch {
    await item.cleanup?.();
    return;
  }

  // The session stopped while a file was still being prepared.
  if (myGeneration !== generation || !source) {
    await item.cleanup?.();
    return;
  }

  let player: AudioPlayer;
  try {
    player = createAudioPlayer(source);
  } catch {
    await item.cleanup?.();
    return;
  }
  currentPlayer = player;

  if (typeof item.volume === "number") {
    player.volume = Math.min(1, Math.max(0, item.volume));
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    let subscription: { remove: () => void } | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const settle = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        subscription?.remove();
      } catch {
        // Listener may already be gone.
      }
      if (finishCurrent === settle) finishCurrent = null;
      resolve();
    };

    finishCurrent = settle;
    timer = setTimeout(settle, PLAY_TIMEOUT_MS);

    try {
      subscription = player.addListener("playbackStatusUpdate", (status) => {
        if (status.didJustFinish) settle();
      });
      player.play();
    } catch {
      settle();
    }
  });

  if (currentPlayer === player) currentPlayer = null;
  disposePlayer(player);
  await item.cleanup?.();
}

function pump() {
  if (isPumping) return;

  isPumping = true;

  void (async () => {
    try {
      while (queue.length) {
        const item = queue.shift();
        if (!item) continue;
        // Read the generation per item: a stop may happen between items, and
        // a new session can enqueue before this loop exits.
        await playItem(item, generation);
      }
    } finally {
      isPumping = false;
      // An enqueue may have landed between the loop check and this reset.
      if (queue.length) pump();
    }
  })();
}

function enqueue(item: QueueItem) {
  if (queue.length >= MAX_QUEUE) {
    const dropped = queue.shift();
    void dropped?.cleanup?.();
  }
  queue.push(item);
  pump();
}

/** Queue a system sound / custom audio URL for playback. */
export function playLiveUrl(url: string | null | undefined, volume?: number) {
  if (!url) return;
  enqueue({ source: url, volume });
}

/** Queue a complete TTS MP3 buffer. It is written to cache first. */
export function playLiveBuffer(
  buffer: ArrayBuffer,
  id: string,
  volume?: number,
) {
  if (!buffer.byteLength) return;

  const source = writeTtsFile(buffer, id);

  enqueue({
    source,
    volume,
    cleanup: async () => {
      try {
        await deleteFile(await source);
      } catch {
        // The file may never have been written.
      }
    },
  });
}

/**
 * Drop alerts that queued up while the socket was down.
 *
 * After a reconnect the queue can hold a burst of minute-old gifts. Playing
 * them back late is worse than skipping them: the stream has moved on and the
 * user hears a stale backlog instead of what is happening now. The clip that
 * is already playing is left alone.
 */
export function dropPendingLiveAudio() {
  for (const item of queue.splice(0)) {
    void item.cleanup?.();
  }
}

/** Stop playback, clear the queue, and discard any pending TTS writes. */
export function stopLiveAudio() {
  generation += 1;

  for (const item of queue.splice(0)) {
    void item.cleanup?.();
  }

  finishCurrent?.();
  finishCurrent = null;

  disposePlayer(currentPlayer);
  currentPlayer = null;
}
