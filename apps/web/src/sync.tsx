import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ApiError } from "./api.js";
import type { Resolution } from "./lib/merge.js";
import { useOnline } from "./lib/useOnline.js";
import { createLocalRepo } from "./storage/localRepo.js";
import { createOfflineStore } from "./storage/offlineStore.js";
import { type AnyConflict, type SyncPlan, applySync, conflictsOf, planSync } from "./storage/syncEngine.js";
import type { Store } from "./storage/types.js";

export type SyncState = "idle" | "syncing" | "offline" | "conflicts" | "error";

interface SyncContextValue {
  store: Store;
  state: SyncState;
  online: boolean;
  /** Records changed on this device that the server has not confirmed. */
  pending: number;
  lastSyncedAt: string | null;
  error: string | null;
  conflicts: AnyConflict[];
  profileConflict: boolean;
  /** Bumped whenever local data changed underneath the app. */
  revision: number;
  sync(): Promise<void>;
  resolve(choices: Map<string, Resolution>, profileChoice?: Resolution): Promise<void>;
  dismissConflicts(): void;
}

const SyncContext = createContext<SyncContextValue | null>(null);

/**
 * Owns this device's copy of the data and keeps it in step with the server.
 *
 * Everything above it talks to `store` and never learns whether a connection
 * exists. That is the point of the design: offline is not a mode the screens
 * have to handle, it is simply the case where the sync has not happened yet.
 */
export function SyncProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const online = useOnline();
  const [state, setState] = useState<SyncState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<SyncPlan | null>(null);
  /*
   * Two counters, deliberately.
   *
   * `revision` says "the local copy changed, re-read it" and remounts
   * DataProvider. `dirty` says "this device made an edit that needs pushing"
   * and is the only thing that may trigger a sync.
   *
   * They were one counter, and a successful sync bumped it -- which retriggered
   * the auto-sync effect, which synced, which bumped it again. That is a sync
   * every 1.2 seconds forever, each one remounting the whole app.
   */
  const [revision, setRevision] = useState(0);
  const [dirty, setDirty] = useState(0);
  const [pending, setPending] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const repo = useMemo(() => createLocalRepo(userId), [userId]);

  const refreshCounters = useCallback(() => {
    setPending(repo.pending());
    const { local } = repo.marks();
    setLastSyncedAt(local === "1970-01-01T00:00:00.000Z" ? null : local);
  }, [repo]);

  // A local write both invalidates the screens and marks us as needing a push.
  const store = useMemo(
    () =>
      createOfflineStore(repo, () => {
        refreshCounters();
        setRevision((n) => n + 1);
        setDirty((n) => n + 1);
      }),
    [repo, refreshCounters],
  );

  // One sync at a time. Two overlapping runs would each fetch a snapshot, and
  // the slower one would write back a view of the world that predates the other.
  const running = useRef(false);

  const sync = useCallback(async () => {
    if (running.current) return;
    if (!window.navigator.onLine) {
      setState("offline");
      return;
    }
    running.current = true;
    setState("syncing");
    setError(null);
    try {
      const next = await planSync(repo);
      const outstanding = conflictsOf(next);
      if (outstanding.length > 0 || next.profile.conflict) {
        setPlan(next);
        setState("conflicts");
        return;
      }
      const { changed } = await applySync(repo, next, new Map());
      setPlan(null);
      setState("idle");
      // Only when the merge actually wrote something. Bumping unconditionally
      // remounted the app on every poll, even when both sides already agreed.
      if (changed) setRevision((n) => n + 1);
    } catch (e) {
      // A request that never reached the server means offline, whatever
      // navigator.onLine claims; anything else is a real failure worth showing.
      // Nothing local is touched either way, so both are safe to retry.
      const unreachable = e instanceof ApiError && e.status === 0;
      setState(unreachable ? "offline" : "error");
      setError(e instanceof Error ? e.message : "Sync failed.");
    } finally {
      running.current = false;
      refreshCounters();
    }
  }, [repo, refreshCounters]);

  const resolve = useCallback(
    async (choices: Map<string, Resolution>, profileChoice?: Resolution) => {
      if (plan === null) return;
      setState("syncing");
      try {
        await applySync(repo, plan, choices, profileChoice);
        setPlan(null);
        setState("idle");
        // A resolution always changes something the screens show.
        setRevision((n) => n + 1);
      } catch (e) {
        setState("error");
        setError(e instanceof Error ? e.message : "Sync failed.");
      } finally {
        refreshCounters();
      }
    },
    [plan, repo, refreshCounters],
  );

  const dismissConflicts = useCallback(() => {
    // Watermarks were never advanced, so the same question comes back next sync
    // rather than resolving itself by default.
    setPlan(null);
    setState("idle");
  }, []);

  // Sync on arrival, and again whenever the connection comes back.
  useEffect(() => {
    if (online) void sync();
    else setState("offline");
  }, [online, sync]);

  /*
   * Keep trying while we believe we are offline.
   *
   * The browser's `online` event is not enough on its own: an unreachable API
   * on an otherwise working network never fires it, so a device that failed to
   * sync would sit there until someone reloaded. Polling slowly is the only way
   * to notice that a server came back.
   */
  useEffect(() => {
    if (state !== "offline" && state !== "error") return;
    const timer = window.setInterval(() => void sync(), 20_000);
    return () => window.clearInterval(timer);
  }, [state, sync]);

  /*
   * Push shortly after a local change, rather than waiting for a reload.
   *
   * Debounced because saving an entry writes several records in quick
   * succession, and a sync per write would upload the same snapshot repeatedly.
   * The delay is short enough that the status settles to "Synced" while the
   * confirmation message is still on screen.
   */
  useEffect(() => {
    if (!online || dirty === 0) return;
    const timer = window.setTimeout(() => void sync(), 1200);
    return () => window.clearTimeout(timer);
  }, [dirty, online, sync]);

  useEffect(refreshCounters, [refreshCounters, revision]);

  const value = useMemo<SyncContextValue>(
    () => ({
      store,
      state,
      online,
      pending,
      lastSyncedAt,
      error,
      conflicts: plan === null ? [] : conflictsOf(plan),
      profileConflict: plan?.profile.conflict ?? false,
      revision,
      sync,
      resolve,
      dismissConflicts,
    }),
    [store, state, online, pending, lastSyncedAt, error, plan, revision, sync, resolve, dismissConflicts],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (ctx === null) throw new Error("useSync must be used inside a SyncProvider");
  return ctx;
}
