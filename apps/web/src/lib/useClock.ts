import { useEffect, useState } from "react";
import { type Now, clockNow } from "./supplements.js";

const TICK_MS = 30_000;

/**
 * The local date and time, kept current.
 *
 * An installed app can sit in the background for days and come back still
 * rendering the day it was left on, so it re-reads the clock whenever it's
 * shown again: otherwise a tick the next morning would log to yesterday.
 */
export function useClock(): Now {
  const [now, setNow] = useState(clockNow);

  useEffect(() => {
    const read = () => {
      const next = clockNow();
      setNow((current) => (current.date === next.date && current.time === next.time ? current : next));
    };
    const timer = window.setInterval(read, TICK_MS);
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("focus", read);
    };
  }, []);

  return now;
}
