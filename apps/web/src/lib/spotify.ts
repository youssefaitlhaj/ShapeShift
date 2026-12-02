/*
 * Spotify, as a remote for what you are already playing: the song, play/pause
 * and skip. Sign-in is Spotify's PKCE flow, which runs entirely in the browser
 * -- no client secret exists anywhere, and the password is only ever typed on
 * Spotify's own page.
 *
 * shortcut: the app is in Spotify's development mode, which allows 5 accounts,
 * each added by hand in the Spotify dashboard; going wider needs Spotify's
 * extended access, which they only grant to registered businesses.
 */

/** Public by design: it names the app to Spotify and grants nothing on its own. */
export const SPOTIFY_CLIENT_ID = "9adf6233a2c34935a06a494b1d0c23cd";
const SCOPES = "user-read-playback-state user-modify-playback-state";
const ACCOUNTS = "https://accounts.spotify.com";
/** The sign-in in flight: survives the trip to Spotify and back, in this tab only. */
const PENDING = "shapeshift.spotify.pending";

interface Tokens {
  access: string;
  refresh: string;
  /** Epoch ms the access token stops working. */
  expiresAt: number;
}

/** Per account, so one person's Spotify never plays for another on a shared browser. */
export function spotifyKey(userId: string): string {
  return `shapeshift.spotify.${userId}`;
}

function redirectUri(): string {
  return `${window.location.origin}/spotify`;
}

export function readTokens(userId: string): Tokens | null {
  try {
    const raw = window.localStorage.getItem(spotifyKey(userId));
    return raw === null ? null : (JSON.parse(raw) as Tokens);
  } catch {
    return null;
  }
}

/** Same-tab notice that the connection changed. */
export const SPOTIFY_CHANGED = "shapeshift:spotify";

function writeTokens(userId: string, tokens: Tokens | null): void {
  if (tokens === null) window.localStorage.removeItem(spotifyKey(userId));
  else window.localStorage.setItem(spotifyKey(userId), JSON.stringify(tokens));
  window.dispatchEvent(new Event(SPOTIFY_CHANGED));
}

export function forgetSpotify(userId: string): void {
  writeTokens(userId, null);
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** RFC 7636: the SHA-256 of the verifier, base64url-encoded. */
export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

function randomString(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(48)));
}

/** Sends the browser to Spotify's sign-in page. `returnTo` is where it lands afterwards. */
export async function beginSpotifyLogin(userId: string, returnTo: string): Promise<void> {
  const verifier = randomString();
  const state = randomString();
  window.sessionStorage.setItem(PENDING, JSON.stringify({ userId, verifier, state, returnTo }));
  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri(),
    scope: SCOPES,
    state,
    code_challenge_method: "S256",
    code_challenge: await challengeFor(verifier),
  });
  window.location.assign(`${ACCOUNTS}/authorize?${params}`);
}

async function requestTokens(body: Record<string, string>, previousRefresh?: string): Promise<Tokens> {
  const response = await fetch(`${ACCOUNTS}/api/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...body }),
  });
  if (!response.ok) throw new Error(`Spotify refused the sign-in (${response.status}).`);
  const json = (await response.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  const refresh = json.refresh_token ?? previousRefresh;
  if (refresh === undefined) throw new Error("Spotify sent no refresh token.");
  return { access: json.access_token, refresh, expiresAt: Date.now() + json.expires_in * 1000 };
}

/**
 * Completes the sign-in on the way back from Spotify and returns where to go
 * next. The state must match the one sent, or the code is not ours to use.
 */
export async function finishSpotifyLogin(userId: string, params: URLSearchParams): Promise<string> {
  const raw = window.sessionStorage.getItem(PENDING);
  window.sessionStorage.removeItem(PENDING);
  const pending =
    raw === null ? null : (JSON.parse(raw) as { userId?: string; verifier: string; state: string; returnTo: string });
  // Also refuses a sign-in started by someone who has since signed out of this tab.
  if (pending === null || params.get("state") !== pending.state || pending.userId !== userId) {
    throw new Error("This Spotify sign-in didn't start here. Try connecting again.");
  }
  if (params.get("error") !== null) throw new Error("Spotify access wasn't allowed.");
  const code = params.get("code");
  if (code === null) throw new Error("Spotify sent no sign-in code.");
  writeTokens(
    userId,
    await requestTokens({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
      code_verifier: pending.verifier,
    }),
  );
  return pending.returnTo;
}

/** A working access token, refreshed when it is within a minute of expiring. */
export async function accessToken(userId: string, now = Date.now()): Promise<string | null> {
  const tokens = readTokens(userId);
  if (tokens === null) return null;
  if (tokens.expiresAt - 60_000 > now) return tokens.access;
  // One refresh at a time: Spotify may replace the refresh token, so a second
  // request with the old one would fail and sign the user out.
  let pending = refreshing.get(userId);
  if (pending === undefined) {
    pending = requestTokens({ grant_type: "refresh_token", refresh_token: tokens.refresh }, tokens.refresh)
      .then((fresh) => {
        writeTokens(userId, fresh);
        return fresh.access;
      })
      .catch(() => {
        // Access revoked in Spotify, or the refresh token expired: start over.
        writeTokens(userId, null);
        return null;
      })
      .finally(() => refreshing.delete(userId));
    refreshing.set(userId, pending);
  }
  return pending;
}

const refreshing = new Map<string, Promise<string | null>>();

export interface NowPlaying {
  title: string;
  artist: string;
  playing: boolean;
}

/** Spotify's player state, down to what the bar shows. Null when nothing is loaded. */
export function parsePlayer(json: unknown): NowPlaying | null {
  const state = json as { is_playing?: boolean; item?: { name?: string; artists?: Array<{ name: string }>; show?: { name: string } } | null };
  if (state?.item?.name === undefined) return null;
  return {
    title: state.item.name,
    artist: state.item.artists?.map((a) => a.name).join(", ") ?? state.item.show?.name ?? "",
    playing: state.is_playing === true,
  };
}

