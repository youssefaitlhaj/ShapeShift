/**
 * Deciding what to keep when two copies of the data disagree.
 *
 * Pure functions over plain records: no storage, no network, no React. That is
 * deliberate and follows `packages/core` -- reconciliation is the part of
 * offline support most likely to lose someone's data, so it is the part that
 * has to be exhaustively testable without a browser or a server.
 */

/** What every synced record carries in addition to its own fields. */
export interface Meta {
  /** ISO instant this record last changed, on the clock of whoever changed it. */
  updatedAt: string;
  /** A tombstone. Deleted records are kept so the deletion can propagate. */
  deleted?: boolean;
}

export type Tracked<T> = T & Meta;

/**
 * How far each side had been reconciled at the end of the last sync.
 *
 * Two marks rather than one, because they are read by two different clocks.
 * `local` is this device's clock at the moment sync finished; `server` is the
 * newest server stamp seen in that same sync. Comparing a local edit against
 * the local mark and a server edit against the server mark means the two clocks
 * are never compared with each other -- which is what makes clock skew between
 * a phone and the server unable to turn into a wrong merge.
 */
export interface Watermarks {
  local: string;
  server: string;
}

/** The same record, changed in both places since the last sync. */
export interface Conflict<T> {
  id: string;
  local: Tracked<T>;
  server: Tracked<T>;
}

export interface MergePlan<T> {
  /** Records to write into local storage. */
  toLocal: Tracked<T>[];
  /** Records to push to the server. */
  toServer: Tracked<T>[];
  /** Records that need a human to choose. Nothing is applied for these. */
  conflicts: Conflict<T>[];
}

/** Fields that describe the record itself, rather than its sync state. */
function content<T extends object>(record: Tracked<T>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === "updatedAt" || key === "deleted") continue;
    // An absent optional and an explicit undefined are the same measurement.
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Deep equality for field values.
 *
 * Most fields are scalars, but a workout carries its exercises and sets as a
 * nested list. Reference equality called every such record changed, and Postgres
 * `jsonb` reorders object keys on the way back, so comparing serialisations
 * would disagree too. This compares structure, ignoring key order and treating
 * an absent key and an undefined one as the same, exactly as `content` does.
 */
export function equalValues(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => equalValues(item, b[i]));
  }
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ra), ...Object.keys(rb)]);
  for (const key of keys) {
    if (!equalValues(ra[key], rb[key])) return false;
  }
  return true;
}

/**
 * Do two versions say the same thing?
 *
 * Compared by content and tombstone state, never by timestamp. Two devices that
 * independently recorded an identical weight have not conflicted, and asking
 * someone to choose between two identical readings is a bug, not caution.
 */
export function sameContent<T extends object>(a: Tracked<T>, b: Tracked<T>): boolean {
  if ((a.deleted === true) !== (b.deleted === true)) return false;
  // Both tombstoned: the fields behind a deletion are irrelevant.
  if (a.deleted === true) return true;

  const ca = content(a);
  const cb = content(b);
  const keys = new Set([...Object.keys(ca), ...Object.keys(cb)]);
  for (const key of keys) {
    if (!equalValues(ca[key], cb[key])) return false;
  }
  return true;
}

function byId<T extends { id: string }>(records: Tracked<T>[]): Map<string, Tracked<T>> {
  return new Map(records.map((r) => [r.id, r]));
}

/**
 * Works out what to do with every record on either side.
 *
 * The rule in one line: a record that changed on only one side since the last
 * sync propagates in that direction, and only a record that changed on *both*
 * sides is a conflict. Without the watermarks every record that merely differed
 * would look like a conflict, and the first sync after going offline would ask
 * about the entire history.
 *
 * `partial` says `server` holds only what changed there since the last sync.
 * A record missing from it is then unchanged on the server, not unknown to it,
 * so it goes up only if it changed here.
 */
export function mergeRecords<T extends { id: string }>(
  local: Tracked<T>[],
  server: Tracked<T>[],
  marks: Watermarks,
  partial = false,
): MergePlan<T> {
  const plan: MergePlan<T> = { toLocal: [], toServer: [], conflicts: [] };
  const locals = byId(local);
  const servers = byId(server);

  for (const id of new Set([...locals.keys(), ...servers.keys()])) {
    const l = locals.get(id);
    const s = servers.get(id);

    if (l !== undefined && s === undefined) {
      // Unknown to the server. Tombstones are pushed too: another device may
      // have received this record before it was deleted, and the server is the
      // only place that can tell it the record is gone.
      if (!partial || l.updatedAt > marks.local) plan.toServer.push(l);
      continue;
    }
    if (l === undefined && s !== undefined) {
      plan.toLocal.push(s);
      continue;
    }
    if (l === undefined || s === undefined) continue;

    if (sameContent(l, s)) continue;

    const changedLocally = l.updatedAt > marks.local;
    const changedOnServer = s.updatedAt > marks.server;

    if (changedLocally && changedOnServer) plan.conflicts.push({ id, local: l, server: s });
    else if (changedLocally) plan.toServer.push(l);
    else if (changedOnServer) plan.toLocal.push(s);
    // Neither side reports a change yet they differ: a watermark was lost or
    // storage was edited by hand. Take the server's copy, which is the version
    // every other device already agrees on.
    else plan.toLocal.push(s);
  }

  return plan;
}

/** Which version the user picked for a conflicting record. */
export type Resolution = "local" | "server";

/**
 * Folds the user's choices back into the plan.
 *
 * A record kept from local is pushed; one kept from the server is written
 * locally. Anything still unresolved is left out of both lists rather than
 * guessed at, so dismissing the dialog changes nothing on either side.
 */
export function applyResolutions<T extends { id: string }>(
  plan: MergePlan<T>,
  choices: ReadonlyMap<string, Resolution>,
): MergePlan<T> {
  const resolved: MergePlan<T> = {
    toLocal: [...plan.toLocal],
    toServer: [...plan.toServer],
    conflicts: [],
  };

  for (const conflict of plan.conflicts) {
    const choice = choices.get(conflict.id);
    if (choice === "local") resolved.toServer.push(conflict.local);
    else if (choice === "server") resolved.toLocal.push(conflict.server);
    else resolved.conflicts.push(conflict);
  }

  return resolved;
}
