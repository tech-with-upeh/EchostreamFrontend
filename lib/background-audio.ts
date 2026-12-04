import { createAudioPlayer, type AudioPlayer } from "expo-audio";

/**
 * Keeps the app alive in the background for the length of a live session.
 *
 * iOS only grants background execution to an app that is actively playing
 * audio. A live stream is mostly silence — between gifts and comments the
 * player would go idle, iOS would suspend the process, the WebSocket would
 * drop, and every alert until the user reopened the app would be lost.
 *
 * Looping an inaudible track keeps the audio session continuously active, so
 * the socket survives the quiet gaps and the user can switch to a game with
 * EchoStream still listening.
 *
 * `assets/sounds/silence.mp3` is a 2-second silent track (~8 KB).
 */

const SILENCE = require("@/assets/sounds/silence.mp3");

let player: AudioPlayer | null = null;

export function startBackgroundKeepAlive() {
  if (player) return;

  try {
    player = createAudioPlayer(SILENCE);
    player.loop = true;
    // Audible output must stay at zero; the point is the active audio session,
    // not sound. iOS does not suspend a player that is in the playing state.
    player.volume = 0;
    player.play();
  } catch {
    // If the silent track cannot start, the session still works in the
    // foreground. Failing loudly here would be worse than losing background
    // play, which the user cannot act on.
    player = null;
  }
}

export function stopBackgroundKeepAlive() {
  if (!player) return;

  try {
    player.pause();
    player.remove();
  } catch {
    // Already disposed.
  }
  player = null;
}

export function isBackgroundKeepAliveRunning() {
  return player !== null;
}
