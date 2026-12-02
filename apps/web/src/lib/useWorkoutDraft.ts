import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth.js";
import { draftKey } from "../storage/localRepo.js";
import type { Workout } from "../storage/types.js";

/**
 * The workout you are in the middle of.
 *
 * Kept in this device's storage on every change rather than in component
 * state. A sync remounts the whole app, a phone kills a backgrounded tab, a
 * thumb hits reload between sets -- and none of those may cost a session that
 * is still being lifted. Times are stored as instants, not counters, so the
 * clocks carry on correctly across all of that too.
 */
export interface WorkoutDraft {
  workout: Workout;
  /** ISO instant the session started. */
  startedAt: string;
  /** ISO instant the current rest ends, while one is running. */
  restUntil?: string;
  /** Length of that rest in seconds, for the progress bar. */
  restTotal?: number;
  /** ISO instant the workout was paused, while it is. Both clocks stand still. */
  pausedAt?: string;
  /** Milliseconds spent paused before the current pause, left out of the workout's time. */
  pausedMs?: number;
  /** Seconds of rest that were left when it was paused; picked up on resume. */
  restLeft?: number;
  /** The exercise gym mode is showing, so a reload opens on the same one. */
  focus?: number;
}

function read(key: string): WorkoutDraft | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as WorkoutDraft);
  } catch {
    return null;
  }
}

/** Same-tab notice; the `storage` event only reaches *other* tabs. */
const CHANGED = "shapeshift:workout-draft";

/** Writes, or removes when null. Exported for the moment a draft becomes a workout. */
export function writeDraft(userId: string, draft: WorkoutDraft | null): void {
  const key = draftKey(userId);
  if (draft === null) window.localStorage.removeItem(key);
  else window.localStorage.setItem(key, JSON.stringify(draft));
  window.dispatchEvent(new Event(CHANGED));
}

export function useWorkoutDraft(): {
  draft: WorkoutDraft | null;
  setDraft: (next: WorkoutDraft | null | ((prev: WorkoutDraft | null) => WorkoutDraft | null)) => void;
  userId: string;
} {
  const { user } = useAuth();
  // Only ever rendered signed in; the fallback keeps the hook total.
  const userId = user?.id ?? "anonymous";
  const key = draftKey(userId);
  const [draft, setState] = useState<WorkoutDraft | null>(() => read(key));

  // Every reader follows every write: the tabs in the training nav, the banner
  // on the overview, and another browser tab finishing the same workout.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) setState(read(key));
    };
    const onChanged = () => setState(read(key));
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGED, onChanged);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CHANGED, onChanged);
    };
  }, [key]);

  /*
   * Storage is the source of truth and is written synchronously, not from
   * inside a state updater. An updater only runs when React next renders this
   * component, and a save elsewhere can remount the app before that happens --
   * the change would simply never be written.
   */
  const setDraft = useCallback(
    (next: WorkoutDraft | null | ((prev: WorkoutDraft | null) => WorkoutDraft | null)) => {
      const value = typeof next === "function" ? next(read(key)) : next;
      writeDraft(userId, value);
      setState(value);
    },
    [key, userId],
  );

  return { draft, setDraft, userId };
}

/** Whole seconds since an instant, ticking once a second while mounted. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
