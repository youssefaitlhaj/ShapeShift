import { request } from "../api.js";
import {
  type Conflict,
  type MergePlan,
  type Resolution,
  type Tracked,
  type Watermarks,
  applyResolutions,
  mergeRecords,
} from "../lib/merge.js";
import type { LocalRepo, LocalSnapshot } from "./localRepo.js";
import type { Entry, Phase, Profile } from "./types.js";

/**
 * Moving a device's copy and the server's copy back into agreement.
 *
 * The shape of a sync is deliberately state-based rather than an operation log:
 * both sides send what they *have*, and the merge works out the difference. A
 * log would need every operation to survive and arrive in order, which is a lot
 * of machinery to protect against a case -- a browser losing part of its own
 * localStorage -- that a snapshot comparison simply recovers from.
 */

interface ServerRecord {
  updatedAt: string;
  deletedAt: string | null;
}

interface ServerSnapshot {
  profile: (Profile & { updatedAt: string }) | null;
  phases: (Phase & ServerRecord)[];
  entries: (Entry & ServerRecord)[];
  serverTime: string;
}

/** Postgres returns absent columns as null; the app's types mean absent. */
function stripNulls<T extends object>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value !== null) out[key] = value;
  }
  return out as T;
}

/** Server shape (`deletedAt: timestamp | null`) to local shape (`deleted?: true`). */
function toTracked<T extends object>(row: T & ServerRecord): Tracked<T> {
  const { deletedAt, ...rest } = row;
  const tracked = stripNulls(rest) as Tracked<T>;
  if (deletedAt !== null) tracked.deleted = true;
  return tracked;
}

/** Local shape back to the wire shape the push endpoint accepts. */
function toWire<T extends object>(record: Tracked<T>): T & { deleted?: boolean } {
  const { updatedAt: _updatedAt, deleted, ...rest } = record;
  return deleted === true
    ? ({ ...rest, deleted: true } as T & { deleted?: boolean })
    : (rest as T & { deleted?: boolean });
}

export interface SyncPlan {
  phases: MergePlan<Phase>;
  entries: MergePlan<Entry>;
  /** Profile conflicts are folded in as a single pseudo-record. */
  profile: { local: Tracked<Profile> | null; server: Tracked<Profile> | null; conflict: boolean };
  server: ServerSnapshot;
  marks: Watermarks;
}

export type AnyConflict = (Conflict<Entry> & { kind: "entry" }) | (Conflict<Phase> & { kind: "phase" });

export function conflictsOf(plan: SyncPlan): AnyConflict[] {
  return [
    ...plan.entries.conflicts.map((c) => ({ ...c, kind: "entry" as const })),
    ...plan.phases.conflicts.map((c) => ({ ...c, kind: "phase" as const })),
  ];
}

/** Fetches the server's copy and works out what would change. Applies nothing. */
export async function planSync(repo: LocalRepo): Promise<SyncPlan> {
  const server = await request<ServerSnapshot>("/sync");
  const local = repo.read();
  const marks = repo.marks();

  const serverPhases = server.phases.map(toTracked);
  const serverEntries = server.entries.map(toTracked);
  const serverProfile =
    server.profile === null ? null : (stripNulls(server.profile) as Tracked<Profile>);

  /*
   * The profile is one row that always exists, so "both changed" is the only
   * interesting case and there is nothing to union. It is treated separately
   * rather than forced through mergeRecords, which is built for collections.
   */
  const profileConflict =
    local.profile !== null &&
    serverProfile !== null &&
    local.profile.updatedAt > marks.local &&
    serverProfile.updatedAt > marks.server &&
    JSON.stringify(toWire(local.profile)) !== JSON.stringify(toWire(serverProfile));

  return {
    phases: mergeRecords(local.phases, serverPhases, marks),
    entries: mergeRecords(local.entries, serverEntries, marks),
    profile: { local: local.profile, server: serverProfile, conflict: profileConflict },
    server,
    marks,
  };
}

/**
 * Applies a plan: writes the pulled records locally and pushes the local ones.
 *
 * Order matters. The push happens first and the watermark is only advanced
 * after the server has confirmed it, so an interrupted sync leaves the device
 * still believing its changes are pending -- it retries. The opposite order
 * would mark work as done that never left the device.
 */
export async function applySync(
  repo: LocalRepo,
  plan: SyncPlan,
  choices: ReadonlyMap<string, Resolution>,
  profileChoice?: Resolution,
): Promise<{ resolved: boolean; changed: boolean }> {
  const before = JSON.stringify(repo.read());
  const phases = applyResolutions(plan.phases, choices);
  const entries = applyResolutions(plan.entries, choices);

  const keepLocalProfile = plan.profile.conflict
    ? profileChoice === "local"
    : plan.profile.local !== null && plan.profile.local.updatedAt > plan.marks.local;

  const pushProfile = keepLocalProfile && plan.profile.local !== null;

  const confirmed = await request<ServerSnapshot>("/sync", {
    method: "POST",
    body: JSON.stringify({
      ...(pushProfile && plan.profile.local !== null
        ? { profile: toWire(plan.profile.local) }
        : {}),
      phases: phases.toServer.map(toWire),
      entries: entries.toServer.map(toWire),
    }),
  });

  /*
   * Rebuild the device's copy from what the server confirmed, then lay the
   * still-unresolved local versions back on top. Adopting the server's own
   * timestamps here is what keeps the next merge quiet: a record we just
   * pushed comes back with the server's stamp and no longer looks changed.
   */
  const next: LocalSnapshot = {
    profile:
      confirmed.profile === null ? null : (stripNulls(confirmed.profile) as Tracked<Profile>),
    phases: confirmed.phases.map(toTracked),
    entries: confirmed.entries.map(toTracked),
  };

  const unresolvedIds = new Set([
    ...phases.conflicts.map((c) => c.id),
    ...entries.conflicts.map((c) => c.id),
  ]);
  next.phases = next.phases.map((p) => {
    const mine = plan.phases.conflicts.find((c) => c.id === p.id);
    return unresolvedIds.has(p.id) && mine !== undefined ? mine.local : p;
  });
  next.entries = next.entries.map((e) => {
    const mine = plan.entries.conflicts.find((c) => c.id === e.id);
    return unresolvedIds.has(e.id) && mine !== undefined ? mine.local : e;
  });
  if (plan.profile.conflict && profileChoice === undefined && plan.profile.local !== null) {
    next.profile = plan.profile.local;
  }

  /*
   * Compare before writing, so callers can avoid remounting the app when a
   * sync confirmed that both sides already agreed -- which is what most syncs
   * do. Serialising the snapshot is cheap next to the request that just ran.
   */
  const changed = JSON.stringify(next) !== before;
  repo.replace(next);

  const allResolved =
    unresolvedIds.size === 0 && !(plan.profile.conflict && profileChoice === undefined);

  /*
   * Only advance the watermarks once everything is settled. Leaving them where
   * they are while a conflict is outstanding means the record still reads as
   * "changed on both sides" next time, so declining the dialog postpones the
   * question rather than silently resolving it.
   */
  if (allResolved) {
    repo.setMarks({ local: new Date().toISOString(), server: confirmed.serverTime });
  }

  return { resolved: allResolved, changed };
}
