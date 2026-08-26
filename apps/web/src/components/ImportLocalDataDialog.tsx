import { useEffect, useRef, useState } from "react";
import { formatDate } from "../lib/format.js";
import {
  type LocalData,
  clearLocalData,
  dateRange,
  importLocalData,
} from "../storage/localData.js";
import type { Store } from "../storage/types.js";

/**
 * Asks what to do with measurements left in this browser from before accounts
 * existed.
 *
 * Built on the native <dialog> element rather than a div: `showModal()` brings
 * focus trapping, inertness of the page behind, and Escape handling from the
 * platform, all of which are easy to get subtly wrong by hand.
 */
export function ImportLocalDataDialog({
  data,
  store,
  onResolved,
}: {
  data: LocalData;
  store: Store;
  /** Called once the local data is dealt with, so the app can reload. */
  onResolved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [stage, setStage] = useState<"choose" | "confirm-delete">("choose");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // showModal() must be called imperatively; the `open` attribute alone gives
    // a non-modal dialog with none of the focus behaviour.
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const range = dateRange(data.entries);

  async function onImport() {
    setBusy(true);
    setError(null);
    try {
      await importLocalData(store, data);
      // Only clear once the upload has succeeded. Clearing first would destroy
      // the only copy if the request failed.
      clearLocalData();
      onResolved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
      setBusy(false);
    }
  }

  function onDelete() {
    clearLocalData();
    onResolved();
  }

  return (
    <dialog className="modal" ref={ref} aria-labelledby="import-title">
      {/* The tape rule, as everywhere else a section begins. */}
      <div className="tape" />
      <div className="modal-body stack" style={{ gap: 16 }}>
        {stage === "choose" ? (
          <>
            <div>
              <p className="eyebrow">Found on this device</p>
              <h2 id="import-title" className="chart-title">
                You have measurements saved here from before sign-in
              </h2>
              <p className="chart-note">
                They were stored in this browser. Move them into your account to keep them, or
                delete them for good.
              </p>
            </div>

            <ul className="import-summary">
              <li>
                <strong>{data.entries.length}</strong>{" "}
                {data.entries.length === 1 ? "entry" : "entries"}
                {range !== null && (
                  <span className="phase-dates">
                    {" "}
                    · {formatDate(range.from)} → {formatDate(range.to)}
                  </span>
                )}
              </li>
              <li>
                <strong>{data.phases.length}</strong>{" "}
                {data.phases.length === 1 ? "phase" : "phases"}
              </li>
              <li>
                {data.profile === null ? (
                  <>No saved profile</>
                ) : (
                  <>
                    Profile · <strong>{data.profile.heightCm} cm</strong>
                  </>
                )}
              </li>
            </ul>

            {error !== null && (
              <p className="notice" data-tone="error" role="alert">
                {error}
              </p>
            )}

            <div className="row spread">
              <button className="btn" type="button" onClick={() => void onImport()} disabled={busy}>
                {busy ? "Importing…" : "Import into my account"}
              </button>
              <button
                className="btn"
                data-variant="quiet"
                type="button"
                onClick={() => setStage("confirm-delete")}
                disabled={busy}
              >
                Delete it
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <p className="eyebrow">Delete local data</p>
              <h2 id="import-title" className="chart-title">
                Delete {data.entries.length}{" "}
                {data.entries.length === 1 ? "measurement" : "measurements"} permanently?
              </h2>
              {/* Deleting is the one irreversible option here, so it gets its own
                  step rather than sitting one stray click away. */}
              <p className="chart-note">
                This cannot be undone. Nothing is uploaded to your account, and this device's copy
                is erased.
              </p>
            </div>

            <div className="row spread">
              <button className="btn" type="button" onClick={onDelete}>
                Yes, delete it
              </button>
              <button
                className="btn"
                data-variant="quiet"
                type="button"
                onClick={() => setStage("choose")}
              >
                Go back
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
