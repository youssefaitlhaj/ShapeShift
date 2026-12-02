import { Spinner } from "./Spinner.js";
import { useSync } from "../sync.js";
import { isDemo } from "../demo/mode.js";

/**
 * A one-line account of whether this device and the server agree.
 *
 * Offline-first only earns trust if the state is visible. Someone who logs an
 * entry on a train needs to see that it is saved and waiting, not wonder
 * whether it went anywhere -- and the moment it does sync, that has to show too.
 */
export function SyncStatus() {
  const { state, online, pending, sync, error } = useSync();

  // The demo has nothing to sync with; "Synced" would claim otherwise.
  if (isDemo()) return null;

  if (!online || state === "offline") {
    // A button, not a caption: the app retries by itself, but someone who knows
    // the connection is back should not have to wait out the interval.
    return (
      <button
        className="sync-status"
        data-tone="offline"
        type="button"
        onClick={() => void sync()}
      >
        Offline{pending > 0 ? ` · ${pending} saved here` : ""}
        <span className="sync-cta"> · Retry</span>
      </button>
    );
  }

  if (state === "syncing") {
    return (
      <p className="sync-status" data-tone="busy" role="status">
        <Spinner size={13} />
        Syncing…
      </p>
    );
  }

  if (state === "error") {
    return (
      <button className="sync-status" data-tone="error" type="button" onClick={() => void sync()}>
        {error ?? "Sync failed"}
        <span className="sync-cta"> · Retry</span>
      </button>
    );
  }

  if (pending > 0) {
    return (
      <button className="sync-status" type="button" onClick={() => void sync()}>
        {pending} to upload
        <span className="sync-cta"> · Sync now</span>
      </button>
    );
  }

  return (
    <p className="sync-status" data-tone="ok" role="status">
      Synced
    </p>
  );
}
