import { useCallback, useEffect, useRef, useState } from "react";

/**
 * One pattern for "this button does something that takes time".
 *
 * Every action has the same three states -- idle, in flight, finished -- and
 * each screen was inventing its own. That drifted: some buttons went quiet, one
 * said "Working…" for two different actions, and the log form gave no sign at
 * all that a network request was underway. Sharing the mechanics means a new
 * button gets correct feedback by default rather than by remembering to add it.
 *
 * Deliberately not a spinner. The button's own label carries the state, so the
 * thing you pressed is the thing that answers, and the control stays disabled
 * while it is in flight so it cannot be double-submitted.
 */
export interface Action {
  /** True while the task is running. Bind to `disabled` and the label. */
  pending: boolean;
  /** Set when the task threw. Rendered by <ActionMessage>. */
  error: string | null;
  /** Set briefly after success. */
  done: string | null;
  /** Runs `task`, managing all three states. Resolves true if it succeeded. */
  run(task: () => Promise<void>, success?: string): Promise<boolean>;
  reset(): void;
}

/** How long a success message stays before fading out. */
const SUCCESS_MS = 4000;

export function useAction(): Action {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // A component can unmount while its request is still in flight -- the log
  // form navigates away on success. Writing state after that is a leak and a
  // React warning, so every update checks this first.
  const alive = useRef(true);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    // Set on the way IN as well as cleared on the way out. StrictMode runs
    // effects mount -> unmount -> mount in development, so a ref that is only
    // ever cleared stays false for the component's whole life -- and every
    // state update after an await gets silently skipped. The symptom is a
    // button that never leaves its pending state and a confirmation that
    // never appears.
    alive.current = true;
    return () => {
      alive.current = false;
      window.clearTimeout(timer.current);
    };
  }, []);

  const run = useCallback(async (task: () => Promise<void>, success?: string) => {
    setError(null);
    setDone(null);
    setPending(true);
    try {
      await task();
      if (!alive.current) return true;
      if (success !== undefined) {
        setDone(success);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          if (alive.current) setDone(null);
        }, SUCCESS_MS);
      }
      return true;
    } catch (e) {
      if (alive.current) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
      }
      return false;
    } finally {
      if (alive.current) setPending(false);
    }
  }, []);

  const reset = useCallback(() => {
    setError(null);
    setDone(null);
  }, []);

  return { pending, error, done, run, reset };
}

/**
 * Renders whichever of the two outcomes applies.
 *
 * `role="alert"` interrupts a screen reader because a failure needs attention
 * now; `role="status"` waits for a pause, because a confirmation does not.
 */
export function ActionMessage({ action }: { action: Action }) {
  if (action.error !== null) {
    return (
      <p className="notice" data-tone="error" role="alert">
        {action.error}
      </p>
    );
  }
  if (action.done !== null) {
    return (
      <p className="notice" data-tone="success" role="status">
        {action.done}
      </p>
    );
  }
  return null;
}
