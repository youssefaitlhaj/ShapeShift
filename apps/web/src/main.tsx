import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App.js";
import { AuthProvider, useAuth } from "./auth.js";
import { DataProvider } from "./data.js";
import { ImportLocalDataDialog } from "./components/ImportLocalDataDialog.js";
import { SignIn } from "./screens/SignIn.js";
import { type LocalData, hasLocalData, readLocalData } from "./storage/localData.js";
import { apiStore } from "./storage/apiStore.js";
import { SyncProvider, useSync } from "./sync.js";
import { SyncConflictDialog } from "./components/SyncConflictDialog.js";
import { UpdatePrompt } from "./components/UpdatePrompt.js";
import { PullToSync } from "./components/PullToSync.js";
import { ThemeProvider } from "./theme.js";
import "./styles.css";

/**
 * What the app shows before it knows anything.
 *
 * The bare word "Loading" on an empty page reads as a site that has failed, not
 * one that is working. Showing the masthead means the brand is on screen within
 * the first paint even when the network is still out, so the wait looks like
 * the app starting rather than a black screen.
 */
function Booting() {
  return (
    <>
      <div className="shell">
        <header className="masthead">
          <div className="masthead-left">
            <img className="logo" src="/logo.png" alt="" />
            <h1 className="wordmark">
              Shape<span>shift</span>
            </h1>
          </div>
        </header>
      </div>
      <div className="tape" />
      <main className="shell">
        <p className="empty">Loading…</p>
      </main>
    </>
  );
}

/**
 * Decides between the sign-in screen and the app.
 *
 * DataProvider lives inside the signed-in branch and is keyed by user id. That
 * key matters: without it, signing out and into a second account on the same
 * device would reuse the existing provider and show the previous user's
 * measurements until the refetch landed. Keying forces a clean mount per user.
 */
function Root() {
  const { loading, user } = useAuth();
  const [pending, setPending] = useState<LocalData | null>(null);
  const [checked, setChecked] = useState(false);
  // Bumped after an import so DataProvider remounts and refetches what was
  // just uploaded, rather than showing the empty list it loaded a moment ago.
  const [reloadKey, setReloadKey] = useState(0);

  // Only look once signed in: the question is "what should happen to this data
  // *in your account*", which has no meaning before there is an account.
  useEffect(() => {
    if (user === null) {
      setChecked(false);
      setPending(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const local = hasLocalData() ? await readLocalData() : null;
      if (cancelled) return;
      setPending(local);
      setChecked(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const onResolved = useCallback(() => {
    setPending(null);
    setReloadKey((n) => n + 1);
  }, []);

  if (loading) {
    return <Booting />;
  }

  if (user === null) {
    return (
      <>
        <div className="shell">
          <header className="masthead">
            <div className="masthead-left">
              <img className="logo" src="/logo.png" alt="" />
              <h1 className="wordmark">
                Shape<span>shift</span>
              </h1>
            </div>
          </header>
        </div>
        <div className="tape" />
        <main className="shell">
          <header className="page-head" style={{ textAlign: "center" }}>
            <h1>Track what the scale can't see</h1>
            <p style={{ margin: "6px auto 0" }}>
              Weight alone can't tell muscle from fat. Log a few tape measurements and watch your
              composition change.
            </p>
          </header>
          <SignIn />
        </main>
      </>
    );
  }

  // Hold the app back until we know whether there is local data to ask about,
  // so the dialog never appears on top of a half-drawn dashboard.
  if (!checked) {
    return <Booting />;
  }

  return (
    <>
      {pending !== null && (
        <ImportLocalDataDialog data={pending} store={apiStore} onResolved={onResolved} />
      )}
      <SyncProvider userId={user.id}>
        <SignedIn reloadKey={reloadKey} userId={user.id} />
      </SyncProvider>
    </>
  );
}

/**
 * The app once there is an account, running on this device's own copy.
 *
 * DataProvider is keyed by the sync revision as well as the user, so data that
 * arrives from a sync -- or from another tab -- remounts it and is read back
 * out. Without that the merge would land in localStorage and the screen would
 * carry on showing what it loaded before.
 */
function SignedIn({ reloadKey, userId }: { reloadKey: number; userId: string }) {
  const { store, revision, conflicts, profileConflict, state, resolve, dismissConflicts } =
    useSync();

  return (
    <>
      {(conflicts.length > 0 || profileConflict) && (
        <SyncConflictDialog
          conflicts={conflicts}
          profileConflict={profileConflict}
          pending={state === "syncing"}
          onResolve={(choices, profileChoice) => void resolve(choices, profileChoice)}
          onDismiss={dismissConflicts}
        />
      )}
      <DataProvider key={`${userId}:${reloadKey}:${revision}`} store={store}>
        <BrowserRouter>
          <PullToSync>
            <App />
          </PullToSync>
        </BrowserRouter>
      </DataProvider>
    </>
  );
}

const container = document.getElementById("root");
if (container === null) throw new Error("Missing #root element");

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <UpdatePrompt />
        <Root />
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>,
);
