/**
 * “What’s New” content.
 *
 * Shown automatically once per OTA (or once per local build with
 * ``EXPO_PUBLIC_SHOW_RELEASE_NOTES=1``), and always available manually from
 * Settings → What’s New.
 *
 * Bump ``RELEASE_NOTES_ID`` whenever you change the list: it is the
 * de-duplication key for local Release builds, where expo-updates is disabled
 * and there is no update id to compare against.
 */
export const RELEASE_NOTES_ID = "2026-12-05-B";

export const RELEASE_NOTES = {
  eyebrow: "System Update Available",
  title: "Bug Fixes & Improvements",
  items: [
    "Start EchoStream before your TikTok LIVE — it now connects automatically when you go live.",
    "Join greetings now use the correct voice.",
    "Voice previews follow your speed and volume settings and always regenerate.",
    "More emoji names, including skin tones, family sequences and flags.",
    "Followers filtering fixed; All Users / Followers / Moderators.",
    "Configurable command prefix.",
    "Blocked Words now support full phrases like “uh yeah”.",
    "Your cloned voice now shows correctly on alert screens.",
    "Longer voice-cloning script.",
  ],
};
