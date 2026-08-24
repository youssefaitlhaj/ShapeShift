import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { localStore } from "./storage/localStore.js";
import type { Entry, Phase, Profile, Store } from "./storage/types.js";
import { activePhase as findActivePhase, phaseForEntry, sortPhases } from "./lib/phases.js";

interface DataContextValue {
  loading: boolean;
  profile: Profile | null;
  phases: Phase[];
  /** The phase you are in now -- the one still open. */
  activePhase: Phase | null;
  entries: Entry[];
  /** Most recent entry, or null when nothing is logged yet. */
  latest: Entry | null;
  /** The entry before `latest`, for "since last time" deltas. */
  previous: Entry | null;
  /** Which phase an entry falls in, resolved from its date. */
  phaseOf(entry: Entry): Phase | null;
  saveProfile(profile: Profile): Promise<void>;
  savePhase(phase: Phase): Promise<void>;
  /** Closes the open phase and opens this one. */
  startPhase(phase: Phase): Promise<void>;
  deletePhase(id: string): Promise<void>;
  saveEntry(entry: Entry): Promise<void>;
  deleteEntry(id: string): Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({
  children,
  store = localStore,
}: {
  children: ReactNode;
  /** Injectable so tests, and later the API-backed store, can swap it. */
  store?: Store;
}) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [p, ph, e] = await Promise.all([
        store.getProfile(),
        store.listPhases(),
        store.listEntries(),
      ]);
      if (cancelled) return;
      setProfile(p);
      setPhases(sortPhases(ph));
      setEntries(e);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  const refreshPhases = useCallback(async () => {
    setPhases(sortPhases(await store.listPhases()));
  }, [store]);

  const saveProfile = useCallback(
    async (next: Profile) => {
      await store.saveProfile(next);
      setProfile(next);
    },
    [store],
  );

  const savePhase = useCallback(
    async (phase: Phase) => {
      await store.savePhase(phase);
      await refreshPhases();
    },
    [store, refreshPhases],
  );

  const startPhase = useCallback(
    async (phase: Phase) => {
      // Close the phase you are leaving before opening the new one, so there is
      // never a moment with two open phases on disk.
      const current = findActivePhase(phases);
      if (current !== null && current.id !== phase.id) {
        await store.savePhase({ ...current, endedAt: phase.startedAt });
      }
      await store.savePhase(phase);
      await refreshPhases();
    },
    [store, phases, refreshPhases],
  );

  const deletePhase = useCallback(
    async (id: string) => {
      await store.deletePhase(id);
      await refreshPhases();
    },
    [store, refreshPhases],
  );

  const saveEntry = useCallback(
    async (entry: Entry) => {
      await store.saveEntry(entry);
      setEntries(await store.listEntries());
    },
    [store],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      await store.deleteEntry(id);
      setEntries(await store.listEntries());
    },
    [store],
  );

  const value = useMemo<DataContextValue>(
    () => ({
      loading,
      profile,
      phases,
      activePhase: findActivePhase(phases),
      entries,
      // Entries arrive oldest-first from the store.
      latest: entries.length > 0 ? entries[entries.length - 1]! : null,
      previous: entries.length > 1 ? entries[entries.length - 2]! : null,
      phaseOf: (entry: Entry) => phaseForEntry(phases, entry),
      saveProfile,
      savePhase,
      startPhase,
      deletePhase,
      saveEntry,
      deleteEntry,
    }),
    [
      loading,
      profile,
      phases,
      entries,
      saveProfile,
      savePhase,
      startPhase,
      deletePhase,
      saveEntry,
      deleteEntry,
    ],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (ctx === null) throw new Error("useData must be used inside a DataProvider");
  return ctx;
}
