import { useEffect, useState } from "react";
import { registerSW } from "virtual:pwa-register";

/**
 * Offers a new version rather than installing one mid-session.
 *
 * A service worker that swaps itself silently can replace the app's JavaScript
 * while a half-filled form is on screen. Since this app is specifically built to
 * be used with a bad connection, on a phone, in the middle of logging
 * measurements, that is exactly the wrong moment to reload without asking.
 */
export function UpdatePrompt() {
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [update, setUpdate] = useState<(() => void) | null>(null);

  useEffect(() => {
    const updateSW = registerSW({
      onNeedRefresh() {
        setNeedsRefresh(true);
        setUpdate(() => () => void updateSW(true));
      },
    });
  }, []);

  if (!needsRefresh) return null;

  return (
    <div className="update-prompt" role="status">
      <span>A new version of ShapeShift is ready.</span>
      <button className="btn" type="button" onClick={() => update?.()}>
        Reload
      </button>
      <button className="btn" data-variant="quiet" type="button" onClick={() => setNeedsRefresh(false)}>
        Later
      </button>
    </div>
  );
}
