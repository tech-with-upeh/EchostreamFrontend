/**
 * Keeps raw TikTokLive errors out of the UI.
 *
 * The backend maps them now, but old Redis state, a future regression or a
 * socket close reason can still contain the library name, version or an
 * upstream body. Anything that looks internal is replaced with user copy.
 */

export const LIVE_ERROR_FALLBACK =
  "We couldn't start this TikTok LIVE. End the session and try again.";

const RAW_LIVE_ERROR =
  /tiktoklive|ttlive|traceback|stack trace|httpx|upstream|exception\b|v\d+\.\d+\.\d+/i;

export function friendlyLiveError(
  value: unknown,
  fallback: string = LIVE_ERROR_FALLBACK,
): string {
  let text = "";

  if (typeof value === "string") {
    text = value.trim();
  } else if (value instanceof Error && value.message) {
    text = value.message.trim();
  } else if (value && typeof value === "object" && "message" in value) {
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string") text = message.trim();
  }

  if (!text || text.length > 180 || RAW_LIVE_ERROR.test(text)) {
    return fallback;
  }

  return text;
}
