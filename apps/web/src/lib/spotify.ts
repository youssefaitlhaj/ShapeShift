import { ApiError, request } from "../api.js";

/*
 * Spotify, as a remote for what you are already playing: the song, play/pause
 * and skip. Sign-in is Spotify's PKCE flow -- no client secret exists anywhere,
 * and the password is only ever typed on Spotify's own page.
 *
 * The connection belongs to the account, not the device: the server keeps it
 * and hands each device a short-lived access token (see apps/api/src/spotify.ts),
 * so connecting once works everywhere you are signed in.
 *
 * shortcut: the app is in Spotify's development mode, which allows 5 accounts,
 * each added by hand in the Spotify dashboard; going wider needs Spotify's
 * extended access, which they only grant to registered businesses.
 */

/** Public by design. Must match SPOTIFY_CLIENT_ID in apps/api/src/spotify.ts. */
export const SPOTIFY_CLIENT_ID = "9adf6233a2c34935a06a494b1d0c23cd";
const SCOPES = "user-read-playback-state user-modify-playback-state";
const ACCOUNTS = "https://accounts.spotify.com";
/** The sign-in in flight: survives the trip to Spotify and back, in this tab only. */
const PENDING = "shapeshift.spotify.pending";

/** Same-tab notice that the connection changed. */
export const SPOTIFY_CHANGED = "shapeshift:spotify";

interface AccessToken {
  accessToken: string;
  /** Epoch ms. */
  expiresAt: number;
}

/** This tab's access token. Memory only: the server is the source of truth. */
let cached: (AccessToken & { userId: string }) | null = null;
/** Per account, so a request still running at sign-out never answers the next person. */
const fetching = new Map<string, Promise<string | null>>();

function changed(): void {
  window.dispatchEvent(new Event(SPOTIFY_CHANGED));
}

/** Drops this tab's copy, for sign-out. The account stays connected. */
export function forgetSpotify(): void {
  cached = null;
  fetching.clear();
}

function redirectUri(): string {
  return `${window.location.origin}/spotify`;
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

/**
 * Completes the sign-in on the way back from Spotify and returns where to go
 * next. The state must match the one sent, and the same account must still be
 * signed in, or the code is not ours to use.
 */
export async function finishSpotifyLogin(userId: string, params: URLSearchParams): Promise<string> {
  const raw = window.sessionStorage.getItem(PENDING);
  window.sessionStorage.removeItem(PENDING);
  const pending =
    raw === null ? null : (JSON.parse(raw) as { userId?: string; verifier: string; state: string; returnTo: string });
  if (pending === null || params.get("state") !== pending.state || pending.userId !== userId) {
    throw new Error("This Spotify sign-in didn't start here. Try connecting again.");
  }
  if (params.get("error") !== null) throw new Error("Spotify access wasn't allowed.");
  const code = params.get("code");
  if (code === null) throw new Error("Spotify sent no sign-in code.");
  const token = await request<AccessToken>("/spotify/connect", {
    method: "POST",
    body: JSON.stringify({ code, verifier: pending.verifier, redirectUri: redirectUri() }),
  });
  cached = { ...token, userId };
  changed();
  return pending.returnTo;
}

/**
 * A working access token, or null when the account has no Spotify connected.
 * Asks the server only when this tab's copy is missing or about to expire.
 */
export async function accessToken(userId: string, now = Date.now()): Promise<string | null> {
  if (cached?.userId === userId && cached.expiresAt - 60_000 > now) return cached.accessToken;
  let pending = fetching.get(userId);
  if (pending === undefined) {
    pending = request<AccessToken>("/spotify/token")
      .then((token) => {
        cached = { ...token, userId };
        return token.accessToken;
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) {
          if (cached?.userId === userId) cached = null;
          return null;
        }
        throw error;
      })
      .finally(() => {
        if (fetching.get(userId) === pending) fetching.delete(userId);
      });
    fetching.set(userId, pending);
  }
  return pending;
}

/** Disconnects the account, on every device. */
export async function disconnectSpotify(): Promise<void> {
  await request("/spotify", { method: "DELETE" });
  cached = null;
  changed();
}

export interface NowPlaying {
  title: string;
  artist: string;
  playing: boolean;
}

/** Spotify's player state, down to what the bar shows. Null when nothing is loaded. */
export function parsePlayer(json: unknown): NowPlaying | null {
  const state = json as {
    is_playing?: boolean;
    item?: { name?: string; artists?: Array<{ name: string }>; show?: { name: string } } | null;
  };
  if (state?.item?.name === undefined) return null;
  return {
    title: state.item.name,
    artist: state.item.artists?.map((a) => a.name).join(", ") ?? state.item.show?.name ?? "",
    playing: state.is_playing === true,
  };
}
