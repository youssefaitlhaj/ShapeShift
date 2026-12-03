import type { PrismaClient } from "@prisma/client";

/*
 * The server's half of the Spotify connection.
 *
 * The refresh token lives only here. Spotify may replace it on every refresh,
 * so copies on several devices would invalidate each other; instead every
 * device asks for a short-lived access token, and this file is the one place
 * that refreshes.
 *
 * shortcut: the refresh token is stored as plain text, protected like the rest
 * of the database (owner-only access, RLS on). Encrypt it with a server-held
 * key if this ever holds more than the handful of accounts Spotify's
 * development mode allows.
 */

/** Public by design. Must match SPOTIFY_CLIENT_ID in apps/web/src/lib/spotify.ts. */
export const SPOTIFY_CLIENT_ID = "9adf6233a2c34935a06a494b1d0c23cd";
const TOKEN_URL = "https://accounts.spotify.com/api/token";

type Db = Pick<PrismaClient, "spotifyLink">;
type Fetch = typeof fetch;

export interface AccessToken {
  accessToken: string;
  /** Epoch ms. */
  expiresAt: number;
}

/** Spotify answered, and said no. */
export class SpotifyRefused extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Spotify refused (${status}).`);
    this.status = status;
  }
}

async function tokenRequest(
  fetchFn: Fetch,
  body: Record<string, string>,
): Promise<{ access_token: string; refresh_token?: string; expires_in: number }> {
  const response = await fetchFn(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...body }),
  });
  if (!response.ok) throw new SpotifyRefused(response.status);
  return (await response.json()) as { access_token: string; refresh_token?: string; expires_in: number };
}

/** Finishes a sign-in: trades the code for tokens and keeps them for this user. */
export async function connectSpotify(
  db: Db,
  fetchFn: Fetch,
  userId: string,
  sign: { code: string; verifier: string; redirectUri: string },
  now = Date.now(),
): Promise<AccessToken> {
  const json = await tokenRequest(fetchFn, {
    grant_type: "authorization_code",
    code: sign.code,
    redirect_uri: sign.redirectUri,
    code_verifier: sign.verifier,
  });
  if (json.refresh_token === undefined) throw new SpotifyRefused(502);
  const link = {
    refreshToken: json.refresh_token,
    accessToken: json.access_token,
    expiresAt: new Date(now + json.expires_in * 1000),
  };
  await db.spotifyLink.upsert({ where: { userId }, create: { userId, ...link }, update: link });
  return { accessToken: link.accessToken, expiresAt: link.expiresAt.getTime() };
}

const refreshing = new Map<string, Promise<AccessToken | null>>();

/**
 * A working access token for this user, or null when Spotify isn't connected.
 * Refreshed when it has less than a minute left; one refresh at a time here,
 * and a refresh another instance won is picked up rather than undone.
 */
export async function spotifyAccessToken(db: Db, fetchFn: Fetch, userId: string, now = Date.now()): Promise<AccessToken | null> {
  const link = await db.spotifyLink.findUnique({ where: { userId } });
  if (link === null) return null;
  if (link.expiresAt.getTime() - 60_000 > now) return { accessToken: link.accessToken, expiresAt: link.expiresAt.getTime() };

  let pending = refreshing.get(userId);
  if (pending === undefined) {
    pending = refresh(db, fetchFn, userId, link.refreshToken, now).finally(() => refreshing.delete(userId));
    refreshing.set(userId, pending);
  }
  return pending;
}

async function refresh(db: Db, fetchFn: Fetch, userId: string, refreshToken: string, now: number): Promise<AccessToken | null> {
  try {
    const json = await tokenRequest(fetchFn, { grant_type: "refresh_token", refresh_token: refreshToken });
    const expiresAt = new Date(now + json.expires_in * 1000);
    // Conditional on the token we used, so a newer one saved meanwhile is never overwritten.
    await db.spotifyLink.updateMany({
      where: { userId, refreshToken },
      data: { accessToken: json.access_token, expiresAt, refreshToken: json.refresh_token ?? refreshToken },
    });
    return { accessToken: json.access_token, expiresAt: expiresAt.getTime() };
  } catch (error) {
    if (!(error instanceof SpotifyRefused)) throw error;
    // Another instance may have refreshed first and spent the token we held.
    const again = await db.spotifyLink.findUnique({ where: { userId } });
    if (again !== null && again.refreshToken !== refreshToken) {
      return { accessToken: again.accessToken, expiresAt: again.expiresAt.getTime() };
    }
    // Revoked in Spotify, or expired: the connection is gone.
    if (error.status === 400) {
      await db.spotifyLink.deleteMany({ where: { userId, refreshToken } });
      return null;
    }
    throw error;
  }
}
