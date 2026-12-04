import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "./Spinner.js";
import { readDrag } from "../lib/pullGesture.js";
import { useSync } from "../sync.js";

/**
 * Pull the page down to sync.
 *
 * Syncing is a deliberate act in this app, and this is the gesture people
 * already expect for "fetch it again". It only arms at the very top of the
 * page, so it can never fight a normal scroll.
 *
 * Resistance is applied to the drag: the indicator moves at a fraction of the
 * finger, which is what makes a pull feel like it is pulling against something
 * rather than sliding. The threshold is where that resistance is worth it.
 */

/** How far the finger must travel before a release will sync. */
const THRESHOLD = 72;
/** Beyond this the indicator stops following, so it cannot be dragged away. */
const MAX = 110;

export function PullToSync({ children }: { children: ReactNode }) {
  const { sync, state } = useSync();
  const [distance, setDistance] = useState(0);
  const [armed, setArmed] = useState(false);
  const start = useRef<{ x: number; y: number; pulling: boolean } | null>(null);
  const syncing = state === "syncing";

  const finish = useCallback(() => {
    start.current = null;
    setArmed(false);
    if (distance >= THRESHOLD && !syncing) void sync();
    setDistance(0);
  }, [distance, sync, syncing]);

  useEffect(() => {
    function onStart(event: TouchEvent) {
      // Only from a genuine resting position at the top. Mid-scroll, or with a
      // second finger down (a pinch), this is not a pull.
      if (window.scrollY > 0 || event.touches.length !== 1 || syncing) return;
      // Gym mode, dialogs and dropdown lists scroll on their own, over a page held at the top.
      if (event.target instanceof Element && event.target.closest(".gym, dialog, .select-list") !== null) return;
      const touch = event.touches[0];
      start.current = touch === undefined ? null : { x: touch.clientX, y: touch.clientY, pulling: false };
    }

    function onMove(event: TouchEvent) {
      if (start.current === null) return;
      const x = event.touches[0]?.clientX ?? 0;
      const y = event.touches[0]?.clientY ?? 0;
      const raw = y - start.current.y;

      // Nothing is claimed until the drag is known to be a pull: a sideways
      // swipe on the tab bar must stay a scroll of the tabs.
      if (!start.current.pulling) {
        const read = readDrag(x - start.current.x, raw);
        if (read === "undecided") return;
        if (read === "not-pull") {
          start.current = null;
          return;
        }
        start.current.pulling = true;
      }

      if (raw <= 0) {
        // Turned into an upward scroll: hand the gesture back to the page.
        start.current = null;
        setDistance(0);
        setArmed(false);
        return;
      }

      // Square-root resistance: generous at first, increasingly reluctant.
      const pulled = Math.min(MAX, Math.sqrt(raw) * 7);
      setDistance(pulled);
      setArmed(pulled >= THRESHOLD);

      // Claim the gesture so the page does not scroll underneath the indicator.
      if (event.cancelable) event.preventDefault();
    }

    // Not passive: this listener needs the right to preventDefault.
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", finish);
    window.addEventListener("touchcancel", finish);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", finish);
      window.removeEventListener("touchcancel", finish);
    };
  }, [finish, syncing]);

  const visible = distance > 0 || syncing;
  const offset = syncing ? THRESHOLD : distance;

  return (
    <>
      <div
        className="pull-indicator"
        data-visible={visible ? "" : undefined}
        data-armed={armed ? "" : undefined}
        style={{ transform: `translateY(${offset}px)` }}
        aria-hidden={visible ? undefined : true}
      >
        <Spinner
          size={24}
          {...(syncing ? {} : { progress: distance / THRESHOLD })}
          label={syncing ? "Syncing" : undefined}
        />
        <span className="pull-label">
          {syncing ? "Syncing…" : armed ? "Release to sync" : "Pull to sync"}
        </span>
      </div>
      {/* Follows the finger, so the page itself appears to be what is pulled. */}
      <div style={{ transform: `translateY(${offset}px)`, transition: dragTransition(distance, syncing) }}>
        {children}
      </div>
    </>
  );
}

/** No transition mid-drag (it would lag the finger); ease when letting go. */
function dragTransition(distance: number, syncing: boolean): string | undefined {
  return distance > 0 && !syncing ? undefined : "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)";
}
