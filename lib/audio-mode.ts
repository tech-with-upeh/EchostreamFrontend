import { setAudioModeAsync } from "expo-audio";

// The live session sets the audio mode when it starts, but previews (system
// sounds, custom uploads, voice samples) play outside a session. Without this
// the OS keeps its default mode, which silences playback on iOS while the
// ringer switch is on silent — the classic "preview does nothing" symptom.
let applied = false;

export async function ensurePreviewAudioMode() {
  if (applied) return;

  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "mixWithOthers",
    });

    applied = true;
  } catch {
    // Best effort: playback still works with the platform default.
  }
}
