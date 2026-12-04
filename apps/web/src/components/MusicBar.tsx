import { useState } from "react";
import { createPortal } from "react-dom";
import { useSpotify } from "../lib/useSpotify.js";
import { MusicPicker } from "./MusicPicker.js";

function Glyph({ d }: { d: string }) {
  return (
    <svg className="gym-glyph" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const NOTE = "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z";

/** Spotify in gym mode: the song, play/pause and skip, or the button to connect. */
export function MusicBar({ returnTo }: { returnTo: string }) {
  const music = useSpotify(true);
  const [picking, setPicking] = useState(false);
  // Hidden until the server says whether Spotify is connected, so it doesn't flash "Connect".
  if (!music.available || music.connected === null) return null;

  if (!music.connected) {
    return (
      <div className="music-bar">
        <span className="music-icon">
          <Glyph d={NOTE} />
        </span>
        <span className="music-text">
          <span className="music-title">Music</span>
          <span className="music-sub">Play and skip your Spotify here</span>
        </span>
        <button type="button" className="gym-btn" onClick={() => music.connect(returnTo)}>
          Connect Spotify
        </button>
      </div>
    );
  }

  const { now } = music;
  return (
    <div className="music-bar" aria-label="Music">
      {/* The song is the way in to choosing music: playlists, search, recent. */}
      <button type="button" className="music-open" aria-haspopup="dialog" onClick={() => setPicking(true)}>
        <span className="music-icon">
          <Glyph d={NOTE} />
        </span>
        <span className="music-text">
          <span className="music-title">{now?.title ?? "Nothing playing"}</span>
          <span className="music-sub" aria-live="polite">
            {music.error ?? (now === null ? "Tap to choose music" : `${now.artist} · Tap to choose music`)}
          </span>
        </span>
        <svg className="music-chevron" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M6 15l6-6 6 6" />
        </svg>
      </button>
      {/* Portalled: the bar sits in gym mode's footer, whose type the window shouldn't inherit. */}
      {picking &&
        createPortal(<MusicPicker music={music} returnTo={returnTo} onClose={() => setPicking(false)} />, document.body)}
      <button type="button" className="music-btn" aria-label="Previous track" onClick={() => void music.previous()}>
        <Glyph d="M6 5v14M19 5l-10 7 10 7z" />
      </button>
      <button
        type="button"
        className="music-btn"
        data-primary
        aria-label={now?.playing === true ? "Pause music" : "Play music"}
        onClick={() => void music.toggle()}
      >
        <Glyph d={now?.playing === true ? "M9 5v14M15 5v14" : "M7 4.5v15l12-7.5z"} />
      </button>
      <button type="button" className="music-btn" aria-label="Next track" onClick={() => void music.next()}>
        <Glyph d="M18 5v14M5 5l10 7-10 7z" />
      </button>
    </div>
  );
}
