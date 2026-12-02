import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth.js";
import { isDemo } from "../demo/mode.js";
import { type NowPlaying, SPOTIFY_CHANGED, accessToken, beginSpotifyLogin, forgetSpotify, parsePlayer, readTokens } from "./spotify.js";

const API = "https://api.spotify.com/v1";

/** What a failed player call means, in words someone can act on. */
function explain(status: number): string {
  if (status === 404) return "No Spotify device is active. Open Spotify on your phone and play a song first.";
  if (status === 403) return "Spotify refused: playback control needs Premium, and this account must be added to the app's users.";
  return `Spotify didn't respond (${status}). Try again in a moment.`;
}

/**
 * The connection and the player, for one screen. Polls while `watch` is on:
 * Spotify has no push for web apps, and the song changes on its own.
 */
export function useSpotify(watch: boolean) {
  const { user } = useAuth();
  const userId = user?.id ?? "anonymous";
  const available = !isDemo() && user !== null;
  const [connected, setConnected] = useState(() => readTokens(userId) !== null);
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setConnected(readTokens(userId) !== null);
    sync();
    window.addEventListener(SPOTIFY_CHANGED, sync);
    return () => window.removeEventListener(SPOTIFY_CHANGED, sync);
  }, [userId]);

  const call = useCallback(
    async (method: string, path: string): Promise<Response | null> => {
      const token = await accessToken(userId);
      if (token === null) return null;
      return fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
    },
    [userId],
  );

  const refresh = useCallback(async () => {
    try {
      const response = await call("GET", "/me/player");
      if (response === null) return;
      if (response.status === 204) setNow(null);
      else if (response.ok) setNow(parsePlayer(await response.json()));
      else setError(explain(response.status));
    } catch {
      setError("Spotify can't be reached. Check your connection.");
    }
  }, [call]);

  useEffect(() => {
    if (!watch || !connected || !available) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [watch, connected, available, refresh]);

  const command = useCallback(
    async (method: string, path: string, optimistic?: NowPlaying) => {
      setError(null);
      if (optimistic !== undefined) setNow(optimistic);
      try {
        const response = await call(method, path);
        if (response !== null && !response.ok) setError(explain(response.status));
      } catch {
        setError("Spotify can't be reached. Check your connection.");
      }
      // Spotify takes a moment to report the change.
      window.setTimeout(() => void refresh(), 600);
    },
    [call, refresh],
  );

  return {
    available,
    connected: available && connected,
    now,
    error,
    connect: (returnTo: string) => void beginSpotifyLogin(userId, returnTo),
    disconnect: () => {
      forgetSpotify(userId);
      setNow(null);
    },
    toggle: () =>
      now?.playing === true
        ? command("PUT", "/me/player/pause", { ...now, playing: false })
        : command("PUT", "/me/player/play", now === null ? undefined : { ...now, playing: true }),
    next: () => command("POST", "/me/player/next"),
    previous: () => command("POST", "/me/player/previous"),
  };
}
