import { useCallback, useEffect, useState } from "react";
import { type MusicItem, parsePlaylists, parseRecent, parseSearch } from "../lib/spotify.js";
import type { useSpotify } from "../lib/useSpotify.js";
import { Modal } from "./Modal.js";

type Music = ReturnType<typeof useSpotify>;
type Tab = "playlists" | "search" | "recent";

const TABS: ReadonlyArray<[Tab, string]> = [
  ["playlists", "Playlists"],
  ["search", "Search"],
  ["recent", "Recent"],
];

/** What a list shows: loading, the items, Spotify asking for the newer permissions, or a failure. */
type List = { state: "loading" } | { state: "ready"; items: MusicItem[] } | { state: "reconnect" } | { state: "failed"; message: string };

/**
 * Choose what Spotify plays: your playlists, a search, or what you played
 * lately. Spotify does the playing, so it has to be open on some device; when
 * it isn't, this says how to fix that instead of failing on the first tap.
 */
export function MusicPicker({ music, returnTo, onClose }: { music: Music; returnTo: string; onClose: () => void }) {
  // "checking" until Spotify has listed its devices; "none" when it isn't open anywhere.
  const [device, setDevice] = useState<"checking" | "ready" | "none" | string>("checking");
  const [tab, setTab] = useState<Tab>("playlists");
  const [query, setQuery] = useState("");
  const [list, setList] = useState<List>({ state: "loading" });
  const [playing, setPlaying] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const checkDevice = useCallback(() => {
    setDevice("checking");
    void music.device().then((d) => setDevice(typeof d === "string" ? d : "ready"));
  }, [music.device]);

  useEffect(checkDevice, [checkDevice]);

  useEffect(() => {
    const path =
      tab === "playlists"
        ? "/me/playlists?limit=50"
        : tab === "recent"
          ? "/me/player/recently-played?limit=30"
          : query.trim() === ""
            ? null
            : `/search?type=track,artist,album,playlist&limit=5&q=${encodeURIComponent(query.trim())}`;
    if (path === null) {
      setList({ state: "ready", items: [] });
      return;
    }
    const parse = tab === "playlists" ? parsePlaylists : tab === "recent" ? parseRecent : parseSearch;
    let current = true;
    setList({ state: "loading" });
    // Typing waits a moment so each letter isn't its own search.
    const timer = window.setTimeout(
      async () => {
        try {
          const response = await music.call("GET", path);
          if (!current) return;
          if (response === null) setList({ state: "failed", message: "Spotify isn't connected." });
          // Connected before playlists and recent plays were part of the deal.
          else if (response.status === 401 || response.status === 403) setList({ state: "reconnect" });
          else if (!response.ok) setList({ state: "failed", message: `Spotify didn't respond (${response.status}). Try again.` });
          else {
            const items = parse(await response.json());
            if (current) setList({ state: "ready", items });
          }
        } catch {
          if (current) setList({ state: "failed", message: "Spotify can't be reached. Check your connection." });
        }
      },
      tab === "search" ? 350 : 0,
    );
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [tab, query, music.call]);

  async function choose(item: MusicItem) {
    setPlaying(item.uri);
    setFailure(null);
    const result = await music.play(item.uri);
    setPlaying(null);
    if (result === "ok") onClose();
    else if (result === "none") setDevice("none");
    else setFailure(result);
  }

  if (device === "none") {
    return (
      <Modal eyebrow="Music" title="Open Spotify first" onClose={onClose}>
        <p className="hint" style={{ margin: 0 }}>
          ShapeShift plays your music through the Spotify app, so it has to be open on this phone. Once it is, it keeps
          playing in the background and you choose and control everything from here.
        </p>
        <ol className="music-steps">
          <li>Open Spotify with the button below</li>
          <li>Play any song for a second</li>
          <li>Come back here and choose your music</li>
        </ol>
        <div className="stack" style={{ gap: 10 }}>
          <a className="btn" href="spotify:">
            Open Spotify
          </a>
          <button type="button" className="btn" data-variant="quiet" onClick={checkDevice}>
            It's open — try again
          </button>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          Choosing and controlling music needs Spotify Premium.
        </p>
      </Modal>
    );
  }

  return (
    <Modal eyebrow="Spotify" title="Music" onClose={onClose}>
      <p className="music-device" aria-live="polite">
        {device === "checking" ? "Looking for Spotify…" : device === "ready" ? "Spotify is open and ready" : device}
      </p>
      <div className="toggle" role="group" aria-label="Browse">
        {TABS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "search" && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Songs, artists, albums, playlists"
          aria-label="Search Spotify"
          autoFocus
        />
      )}
      {failure !== null && (
        <p className="hint" role="alert" style={{ margin: 0 }}>
          {failure}
        </p>
      )}

      {list.state === "loading" && <p className="hint">Loading…</p>}
      {list.state === "failed" && <p className="hint">{list.message}</p>}
      {list.state === "reconnect" && (
        <div className="stack" style={{ gap: 10 }}>
          <p className="hint" style={{ margin: 0 }}>
            To show your playlists and what you played lately, Spotify needs you to connect once more. Search works
            without it.
          </p>
          <button type="button" className="btn" onClick={() => music.connect(returnTo)}>
            Reconnect Spotify
          </button>
        </div>
      )}
      {list.state === "ready" && list.items.length === 0 && (
        <p className="hint">
          {tab === "search"
            ? query.trim() === ""
              ? "Type a song, an artist, an album or a playlist."
              : `Nothing found for "${query.trim()}".`
            : tab === "playlists"
              ? "No playlists yet."
              : "Nothing played lately."}
        </p>
      )}
      {list.state === "ready" && list.items.length > 0 && (
        <ul className="music-list">
          {list.items.map((item) => (
            <li key={item.uri}>
              <button
                type="button"
                className="music-row"
                disabled={playing !== null}
                aria-label={`Play ${item.title}, ${item.sub}`}
                onClick={() => void choose(item)}
              >
                {item.image === null ? (
                  <span className="music-cover" data-round={item.round || undefined} aria-hidden="true">
                    {item.title.slice(0, 1)}
                  </span>
                ) : (
                  <img className="music-cover" data-round={item.round || undefined} src={item.image} alt="" loading="lazy" />
                )}
                <span className="music-row-text">
                  <span className="music-row-title">{item.title}</span>
                  <span className="music-row-sub">{playing === item.uri ? "Starting…" : item.sub}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
