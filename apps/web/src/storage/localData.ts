import { localStore } from "./localStore.js";
import { activePhase, sortPhases } from "../lib/phases.js";
import type { Entry, Phase, Profile, Store } from "./types.js";

/**
 * Data left in the browser from before accounts existed.
 *
 * Anyone who used ShapeShift before sign-in was added has their measurements
 * sitting in localStorage. Ignoring it would strand real history, and silently
 * uploading it would be a decision that is not ours to make -- so we read it,
 * describe it, and ask.
 */

/**
 * Keys holding user data. `shapeshift.theme.v1` is deliberately absent: it is a
 * display preference, not measurements, so it is neither imported nor deleted.
 */
const DATA_KEYS = [
  "shapeshift.profile.v1",
  "shapeshift.profile.v2",
  "shapeshift.phases.v1",
  "shapeshift.entries.v1",
];

export interface LocalData {
  profile: Profile | null;
  phases: Phase[];
  entries: Entry[];
}

/** Cheap check, safe to call on every render. */
export function hasLocalData(): boolean {
  return DATA_KEYS.some((key) => window.localStorage.getItem(key) !== null);
}

/**
 * Reads local data through `localStore`, which upgrades the pre-phases format
 * on the way past. Data saved before phases existed therefore arrives already
 * shaped like everything else, and this file needs no legacy handling of its own.
 */
export async function readLocalData(): Promise<LocalData | null> {
  if (!hasLocalData()) return null;

  const [profile, phases, entries] = await Promise.all([
    localStore.getProfile(),
    localStore.listPhases(),
    localStore.listEntries(),
  ]);

  // Keys can exist while holding nothing worth keeping.
  if (profile === null && phases.length === 0 && entries.length === 0) return null;

  return { profile, phases, entries };
}

export function clearLocalData(): void {
  for (const key of DATA_KEYS) window.localStorage.removeItem(key);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Gives a row a fresh id if its current one is not a UUID.
 *
 * The server validates ids strictly, and local data can predate that rule --
 * early builds, hand-edited storage, anything imported from elsewhere. Without
 * this, one malformed id fails the whole import and leaves the user with delete
 * as their only option, which is precisely the data loss this feature exists to
 * prevent.
 *
 * Re-keying is safe here specifically because phase membership is derived from
 * dates rather than stored as a phaseId: no row points at another row, so there
 * are no references to repair.
 */
function withValidId<T extends { id: string }>(row: T): T {
  return UUID.test(row.id) ? row : { ...row, id: crypto.randomUUID() };
}

export interface ImportResult {
  entries: number;
  phases: number;
  profileTaken: boolean;
}

/**
 * Merges local data into the signed-in account.
 *
 * Two rules keep this safe to run against an account that is not empty -- which
 * happens the moment you sign in on a second device:
 *
 *  - The local profile is used ONLY if the account has none. Your height and
 *    birth date on the server are the real ones; an old browser copy must never
 *    overwrite them.
 *  - Phases and entries are added, never replaced. They carry their own ids, so
 *    re-running an import cannot duplicate a row it already wrote.
 *
 * Afterwards at most one phase is left open, since two open phases would make
 * "the phase you are in now" ambiguous.
 */
export async function importLocalData(store: Store, data: LocalData): Promise<ImportResult> {
  const [serverProfile, serverPhases] = await Promise.all([
    store.getProfile(),
    store.listPhases(),
  ]);

  let profileTaken = false;
  if (data.profile !== null && serverProfile === null) {
    await store.saveProfile(data.profile);
    profileTaken = true;
  }

  const phases = data.phases.map(withValidId);
  const entries = data.entries.map(withValidId);

  for (const phase of phases) await store.savePhase(phase);
  for (const entry of entries) await store.saveEntry(entry);

  // Close every open phase but the most recent, so the merged timeline still has
  // exactly one current phase.
  const merged = sortPhases([...serverPhases, ...phases]);
  const open = merged.filter((p) => p.endedAt === undefined);
  const current = activePhase(merged);
  for (const phase of open) {
    if (current !== null && phase.id !== current.id) {
      await store.savePhase({ ...phase, endedAt: current.startedAt });
    }
  }

  return { entries: data.entries.length, phases: data.phases.length, profileTaken };
}

/** Oldest and newest entry dates, for describing what is about to be imported. */
export function dateRange(entries: Entry[]): { from: string; to: string } | null {
  if (entries.length === 0) return null;
  const sorted = [...entries].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  return { from: sorted[0]!.recordedAt, to: sorted[sorted.length - 1]!.recordedAt };
}
