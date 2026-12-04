import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth.js";
import { isDemo } from "../demo/mode.js";
import {
  type NowPlaying,
  SPOTIFY_CHANGED,
  accessToken,
  beginSpotifyLogin,
  disconnectSpotify,
  parsePlayer,
  pickDevice,
  playBody,
} from "./spotify.js";

const API = "https://api.spotify.com/v1";
const UNREACHABLE = "Spotify can't be reached. Check your connection.";

/** What a failed player call means, in words someone can act on. */
function explain(status: number): string {
  if (status === 404) return "No Spotify device is active. Open Spotify on your phone and play a song first.";
  if (status === 403) return "Spotify refused: playback control needs Premium, and this account must be added to the app's users.";
  return `Spotify didn't respond (${status}). Try again in a moment.`;
}

/**
 * The connection and the player, for one screen. `connected` is null until
 * the server has said. Polls the player while `watch` is on and the app is in
 * view: Spotify has no push for web apps, and the song changes on its own.
 */
export function useSpotify(watch: boolean) {
  const { user } = useAuth();
  const userId = user?.id ?? "anonymous";
  const available = !isDemo() && user !== null;
  const [connected, setConnected] = useState<boolean | null>(null);
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [error, setError] = useState<string | null>(null);

  const token = useCallback(async (): Promise<string | null> => {
    const value = await accessToken(userId);
    setConnected(value !== null);
    return value;
  }, [userId]);

  // Ask once on open, and again whenever this tab connects or disconnects.
  useEffect(() => {
    if (!available) return;
    // shortcut: drops the device-only login the first Spotify version kept; remove after March 2027.
    window.localStorage.removeItem(`shapeshift.spotify.${userId}`);
    const check = () => void token().catch(() => setError(UNREACHABLE));
    check();
    window.addEventListener(SPOTIFY_CHANGED, check);
    return () => window.removeEventListener(SPOTIFY_CHANGED, check);
  }, [available, token, userId]);

  const call = useCallback(
    async (method: string, path: string, body?: object): Promise<Response | null> => {
      const value = await token();
      if (value === null) return null;
      return fetch(`${API}${path}`, {
        method,
        headers: { Authorization: `Bearer ${value}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    },
    [token],
  );

  const refresh = useCallback(async () => {
    try {
      const response = await call("GET", "/me/player");
      if (response === null) return;
      if (response.status === 204) setNow(null);
      else if (response.ok) setNow(parsePlayer(await response.json()));
      else setError(explain(response.status));
    } catch {
      setError(UNREACHABLE);
    }
  }, [call]);

  // No polling while the app is in the background; back in view, it catches up at once.
  const [shown, setShown] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const onChange = () => setShown(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  useEffect(() => {
    if (!watch || !shown || connected !== true || !available) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [watch, shown, connected, available, refresh]);

  const command = useCallback(
    async (method: string, path: string, optimistic?: NowPlaying) => {
      setError(null);
      if (optimistic !== undefined) setNow(optimistic);
      try {
        const response = await call(method, path);
        if (response !== null && !response.ok) setError(explain(response.status));
      } catch {
        setError(UNREACHABLE);
      }
      // Spotify takes a moment to report the change.
      window.setTimeout(() => void refresh(), 600);
    },
    [call, refresh],
  );

  /**
   * Which device would play: "none" when Spotify isn't open anywhere, an
   * explanation when Spotify refused, else the device's id.
   */
  const device = useCallback(async (): Promise<{ id: string } | "none" | string> => {
    try {
      const response = await call("GET", "/me/player/devices");
      if (response === null) return "Spotify isn't connected.";
      if (!response.ok) return explain(response.status);
      const id = pickDevice(await response.json());
      return id === null ? "none" : { id };
    } catch {
      return UNREACHABLE;
    }
  }, [call]);

  /** Starts a song, album, artist or playlist: "ok", "none" (Spotify isn't open) or why it failed. */
  const play = useCallback(
    async (uri: string): Promise<"ok" | "none" | string> => {
      setError(null);
      const target = await device();
      if (typeof target === "string") return target;
      try {
        const response = await call("PUT", `/me/player/play?device_id=${encodeURIComponent(target.id)}`, playBody(uri));
        if (response === null) return "Spotify isn't connected.";
        if (response.status === 404) return "none";
        if (!response.ok) return explain(response.status);
      } catch {
        return UNREACHABLE;
      }
      window.setTimeout(() => void refresh(), 600);
      return "ok";
    },
    [call, device, refresh],
  );

  return {
    available,
    call,
    device,
    play,
    connected: available ? connected : false,
    now,
    error,
    connect: (returnTo: string) => void beginSpotifyLogin(userId, returnTo),
    disconnect: () => {
      setError(null);
      disconnectSpotify()
        .then(() => setNow(null))
        .catch(() => setError(UNREACHABLE));
    },
    toggle: () =>
      now?.playing === true
        ? command("PUT", "/me/player/pause", { ...now, playing: false })
        : command("PUT", "/me/player/play", now === null ? undefined : { ...now, playing: true }),
    next: () => command("POST", "/me/player/next"),
    previous: () => command("POST", "/me/player/previous"),
  };
}
