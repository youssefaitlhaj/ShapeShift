import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.js";
import { finishSpotifyLogin } from "../lib/spotify.js";

/** Where Spotify sends you back after sign-in: finishes it, then returns you to where you started. */
export function SpotifyCallback() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  // The code works once; StrictMode's second effect run must not spend it again.
  const started = useRef(false);

  useEffect(() => {
    if (started.current || user === null) return;
    started.current = true;
    finishSpotifyLogin(user.id, new URLSearchParams(window.location.search))
      .then((to) => navigate(to, { replace: true }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Spotify couldn't be connected."));
  }, [user, navigate]);

  if (error === null) return <p className="empty">Connecting Spotify…</p>;
  return (
    <div className="stack">
      <p className="notice" data-tone="error" role="alert">
        {error}
      </p>
      <div className="row">
        <Link className="btn" to="/settings">
          Back to settings
        </Link>
      </div>
    </div>
  );
}
