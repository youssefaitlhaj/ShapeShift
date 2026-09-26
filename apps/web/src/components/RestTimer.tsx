import { useEffect } from "react";
import { createPortal } from "react-dom";
import { startAlarm, unlockAlarm } from "../lib/alarm.js";
import { formatClock } from "../lib/training.js";

/**
 * The rest countdown, pinned to the bottom of the screen.
 *
 * Driven by an end instant rather than a counter, so it keeps true time while
 * the phone is locked or the tab is in the background -- which is exactly when
 * people rest. When it runs out it rings and vibrates, and keeps on until you
 * stop it: a single buzz is easy to miss mid-conversation across the gym.
 */
export function RestTimer({
  until,
  total,
  now,
  onAdjust,
  onSkip,
}: {
  until: string;
  total: number;
  now: number;
  onAdjust: (seconds: number) => void;
  onSkip: () => void;
}) {
  const remaining = Math.ceil((Date.parse(until) - now) / 1000);
  const over = remaining <= 0;

  // Rings for as long as the rest is over and this is on screen. Stopping,
  // starting the next rest, or leaving the workout all end it through cleanup.
  useEffect(() => {
    if (!over) return;
    return startAlarm();
  }, [over]);

  const progress = total > 0 ? Math.min(1, Math.max(0, 1 - remaining / total)) : 1;

  /*
   * Portalled to <body>. Pull-to-sync wraps the page in a translated layer, and
   * any transform on an ancestor turns position:fixed into position:absolute --
   * the timer would scroll away with the page instead of staying in reach.
   */
  return createPortal(
    <div className="rest-timer" role="timer" aria-live={over ? "assertive" : "off"} data-over={over || undefined}>
      <div className="rest-bar" style={{ transform: `scaleX(${progress})` }} />
      <div className="rest-body">
        <div>
          <span className="rest-label">{over ? "Rest over" : "Rest"}</span>
          <span className="rest-clock">{over ? "Go" : formatClock(remaining)}</span>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {!over && (
            <>
              <button
                type="button"
                className="btn"
                data-variant="quiet"
                onClick={() => {
                  unlockAlarm();
                  onAdjust(-15);
                }}
              >
                −15s
              </button>
              <button
                type="button"
                className="btn"
                data-variant="quiet"
                onClick={() => {
                  unlockAlarm();
                  onAdjust(15);
                }}
              >
                +15s
              </button>
            </>
          )}
          <button type="button" className="btn" onClick={onSkip}>
            {over ? "Stop" : "Skip"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
