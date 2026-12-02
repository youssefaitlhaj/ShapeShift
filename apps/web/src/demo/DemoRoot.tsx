import { useEffect, useMemo, useState } from "react";
import { BrowserRouter } from "react-router-dom";
import { App } from "../App.js";
import { AuthContext, type AuthContextValue } from "../auth.js";
import { Booting } from "../components/Booting.js";
import { DataProvider } from "../data.js";
import { loadBls } from "../lib/foods.js";
import { localToday } from "../lib/nutrition.js";
import { clockNow } from "../lib/supplements.js";
import type { LocalRepo } from "../storage/localRepo.js";
import { createOfflineStore } from "../storage/offlineStore.js";
import { SyncContext, type SyncContextValue } from "../sync.js";
import { DemoBanner } from "./DemoBanner.js";
import { DEMO_USER, leaveDemo } from "./mode.js";
import { ensureDemoData } from "./seed.js";

const notInDemo = () => Promise.reject(new Error("Not in the demo."));

/** Signed in as nobody, with nowhere to sign in to. */
const DEMO_AUTH: AuthContextValue = {
  loading: false,
  user: DEMO_USER,
  signIn: notInDemo,
  register: notInDemo,
  async signOut() {
    leaveDemo();
    window.location.assign("/");
  },
  async refresh() {},
};

/**
 * The app on sample data, with no account and no server.
 *
 * It stands in for AuthProvider and SyncProvider rather than changing the
 * screens beneath them: they read the same contexts they always do, and get a
 * demo user and a store that lives only in this browser. Nothing here can call
 * the API -- `request` refuses outright in the demo -- so the stand-ins only
 * have to be quiet, not careful.
 */
export function DemoRoot() {
  const [repo, setRepo] = useState<LocalRepo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  /* Bumped on every write, remounting DataProvider to read it back, as SignedIn does. */
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    ensureDemoData(localToday(), loadBls, clockNow().time).then(
      (r) => {
        if (!cancelled) setRepo(r);
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "The demo couldn't start.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const store = useMemo(
    () => (repo === null ? null : createOfflineStore(repo, () => setRevision((n) => n + 1))),
    [repo],
  );

  const sync = useMemo<SyncContextValue | null>(
    () =>
      store === null
        ? null
        : {
            store,
            state: "idle",
            online: true,
            pending: 0,
            lastSyncedAt: null,
            error: null,
            conflicts: [],
            profileConflict: false,
            revision,
            async sync() {},
            async resolve() {},
            dismissConflicts() {},
          },
    [store, revision],
  );

  if (error !== null) {
    return (
      <Booting>
        <div className="stack" style={{ maxWidth: 460, margin: "32px auto", gap: 12 }}>
          <p className="notice" data-tone="error" role="alert">
            {error}
          </p>
          <div className="row">
            <button className="btn" type="button" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
            <button className="btn" data-variant="quiet" type="button" onClick={() => void DEMO_AUTH.signOut()}>
              Leave demo
            </button>
          </div>
        </div>
      </Booting>
    );
  }

  if (sync === null) return <Booting />;

  return (
    <AuthContext.Provider value={DEMO_AUTH}>
      <SyncContext.Provider value={sync}>
        <DataProvider key={revision} store={sync.store}>
          <BrowserRouter>
            <DemoBanner />
            <App />
          </BrowserRouter>
        </DataProvider>
      </SyncContext.Provider>
    </AuthContext.Provider>
  );
}
