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
import { uploadPendingPhotos } from "./storage/photos.js";
import { type AnyConflict, type SyncPlan, applySync, conflictsOf, planSync } from "./storage/syncEngine.js";
import type { Store } from "./storage/types.js";

export type SyncState = "idle" | "syncing" | "offline" | "conflicts" | "error";

export interface SyncContextValue {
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

export const SyncContext = createContext<SyncContextValue | null>(null);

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
   * "The local copy changed, re-read it." Remounts DataProvider.
   *
   * A sync only bumps this when the merge actually wrote something. It used to
   * bump unconditionally while also being what triggered the next sync, which
   * was a sync every 1.2 seconds forever, each one remounting the whole app.
   */
  const [revision, setRevision] = useState(0);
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
      let changed = false;
      // Changes only, unless that left this device missing records: then once in full.
      for (const full of [false, true]) {
        const next = await planSync(repo, full);
        const outstanding = conflictsOf(next);
        if (outstanding.length > 0 || next.profile.conflict) {
          setPlan(next);
          setState("conflicts");
          return;
        }
        const result = await applySync(repo, next, new Map());
        changed ||= result.changed;
        if (!result.incomplete) break;
      }
      // Photos travel separately from records. A failed upload is retried on
      // the next sync and never holds the records back.
      await uploadPendingPhotos(userId).catch(() => undefined);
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
  }, [repo, refreshCounters, userId]);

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

  /*
   * The only automatic sync: once, when the session starts.
   *
   * Everything after that is asked for -- pull the page down, or tap the status
   * in the masthead. Syncing on a timer, after every edit, and again whenever
   * the connection flickered meant the app talked to the server constantly
   * without anyone asking it to, and made every write feel like it needed a
   * network. Local storage is the working copy; uploading is a deliberate act.
   *
   * The trade-off is real and worth stating: edits made offline now wait for
   * you to pull down. The masthead says how many are waiting so that is never
   * a surprise.
   */
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (window.navigator.onLine) void sync();
    else setState("offline");
  }, [sync]);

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
