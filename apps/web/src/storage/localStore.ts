import type { Entry, Phase, Profile, Store } from "./types.js";
import { isLegacyProfile, migrateLegacyProfile } from "./migrate.js";
import { entriesInPhase } from "../lib/phases.js";

const LEGACY_PROFILE_KEY = "shapeshift.profile.v1";
const PROFILE_KEY = "shapeshift.profile.v2";
const PHASES_KEY = "shapeshift.phases.v1";
const ENTRIES_KEY = "shapeshift.entries.v1";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    // Corrupt or unreadable storage should degrade to "no data yet" rather than
    // taking the whole app down on load.
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  window.localStorage.setItem(key, JSON.stringify(value));
}

/** Entries are kept sorted oldest-first; every consumer relies on that order. */
function sortByDate(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
}

/**
 * Upgrades v1 storage in place, once.
 *
 * The old key is deliberately left where it is rather than deleted. It costs a
 * few hundred bytes and it is the only copy of the pre-migration state, so if
 * this ever goes wrong the original is still recoverable by hand.
 */
function ensureMigrated(): void {
  if (window.localStorage.getItem(PROFILE_KEY) !== null) return;

  const legacy = read<unknown>(LEGACY_PROFILE_KEY, null);
  if (!isLegacyProfile(legacy)) return;

  const { profile, phase } = migrateLegacyProfile(
    legacy,
    sortByDate(read<Entry[]>(ENTRIES_KEY, [])),
    new Date().toISOString().slice(0, 10),
    () => crypto.randomUUID(),
  );

  write(PROFILE_KEY, profile);
  // Never clobber a phase list that somehow already exists.
  if (window.localStorage.getItem(PHASES_KEY) === null) write(PHASES_KEY, [phase]);
}

/**
 * Browser-backed store. Data stays on this device and never leaves it. Phase 2
 * replaces this with an API-backed implementation of the same interface.
 */
export const localStore: Store = {
  async getProfile() {
    ensureMigrated();
    return read<Profile | null>(PROFILE_KEY, null);
  },

  async saveProfile(profile) {
    write(PROFILE_KEY, profile);
  },

  async listPhases() {
    ensureMigrated();
    return read<Phase[]>(PHASES_KEY, []);
  },

  async savePhase(phase) {
    const phases = read<Phase[]>(PHASES_KEY, []);
    const index = phases.findIndex((p) => p.id === phase.id);
    if (index >= 0) phases[index] = phase;
    else phases.push(phase);
    write(PHASES_KEY, phases);
  },

  async deletePhase(id) {
    const phases = read<Phase[]>(PHASES_KEY, []);
    const entries = sortByDate(read<Entry[]>(ENTRIES_KEY, []));

    // Guard here rather than only in the UI: deleting a phase that owns entries
    // would silently re-home them into a neighbouring phase and change what
    // every one of those entries means.
    if (entriesInPhase(phases, entries, id).length > 0) {
      throw new Error("That phase still has entries in it, so it can't be deleted.");
    }
    if (phases.length <= 1) {
      throw new Error("There has to be at least one phase.");
    }

    write(
      PHASES_KEY,
      phases.filter((p) => p.id !== id),
    );
  },

  async listEntries() {
    return sortByDate(read<Entry[]>(ENTRIES_KEY, []));
  },

  async saveEntry(entry) {
    const entries = read<Entry[]>(ENTRIES_KEY, []);
    const index = entries.findIndex((e) => e.id === entry.id);
    if (index >= 0) entries[index] = entry;
    else entries.push(entry);
    write(ENTRIES_KEY, sortByDate(entries));
  },

  async deleteEntry(id) {
    write(
      ENTRIES_KEY,
      read<Entry[]>(ENTRIES_KEY, []).filter((e) => e.id !== id),
    );
  },
};
