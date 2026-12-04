import { ApiError, lookupTikTokAccount, connectTikTokAccount } from "@/lib/api";

/**
 * TikTok connection helpers.
 *
 * The lookup is read-only: it resolves a handle to a profile so the confirm
 * dialog can show the real avatar and display name. Nothing is persisted until
 * the user confirms and `connectTikTokProfile` runs.
 */

export type TikTokProfile = {
  /** Handle without the leading "@". */
  username: string;
  /** Display name, when the backend knows it. */
  displayName?: string | null;
  /** Profile picture URL, when the backend knows it. */
  avatarUrl?: string | null;
};

export type TikTokLookupResult =
  | { ok: true; profile: TikTokProfile }
  | { ok: false; message: string };

function messageForLookupError(error: unknown, handle: string) {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return `We couldn't find a TikTok account called @${handle}. Check the spelling and try again.`;
    }
    if (error.status === 422) {
      return error.detail;
    }
    if (error.status === 502) {
      return "TikTok isn't responding right now. Please try again in a moment.";
    }
    if (error.detail) {
      return error.detail;
    }
  }

  return "Something went wrong while checking that account. Please try again.";
}

export async function lookupTikTokProfile(
  username: string,
): Promise<TikTokLookupResult> {
  const handle = username.trim().replace(/^@/, "");

  try {
    const response = await lookupTikTokAccount(handle);
    return {
      ok: true,
      profile: {
        username: response.profile.username,
        displayName: response.profile.display_name,
        avatarUrl: response.profile.avatar_url,
      },
    };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, message: messageForLookupError(error, handle) };
    }
    throw error;
  }
}

/** Persist the confirmed handle. Throws an `ApiError` with a friendly detail. */
export function connectTikTokProfile(username: string) {
  return connectTikTokAccount(username.trim().replace(/^@/, ""));
}
