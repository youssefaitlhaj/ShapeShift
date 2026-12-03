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
import { type LocalRepo, type LocalSnapshot, NEVER } from "./localRepo.js";
import type {
  Drink,
  DrinkLog,
  Supplement,
  SupplementLog,
  Entry,
  FavoriteFood,
  Meal,
  Phase,
  Profile,
  SavedMeal,
  TrainingPlan,
  Workout,
} from "./types.js";

/**
 * Moving a device's copy and the server's copy back into agreement.
 *
 * The shape of a sync is deliberately state-based rather than an operation log:
 * both sides send what they *have*, and the merge works out the difference. A
 * log would need every operation to survive and arrive in order, which is a lot
 * of machinery to protect against a case -- a browser losing part of its own
 * localStorage -- that a snapshot comparison simply recovers from.
 *
 * After the first sync a device asks only for what changed since its last one,
 * so a sync costs what changed rather than the whole history. The server also
 * says how many records it holds; a device whose count then differs has lost
 * something the changes won't bring back, and runs one full sync to recover.
 */

/**
 * How far back past the last sync to ask from. A push stamps its records when
 * it writes them but may commit up to two minutes later (its transaction
 * timeout), after a sync that read in between; the overlap fetches those again.
 */
const SINCE_OVERLAP_MS = 5 * 60_000;

interface ServerRecord {
  updatedAt: string;
  deletedAt: string | null;
}

interface ServerSnapshot {
  /** Absent in a changes-only reply when the profile hasn't changed. */
  profile?: (Profile & { updatedAt: string }) | null;
  phases: (Phase & ServerRecord)[];
  entries: (Entry & ServerRecord)[];
  /*
   * Optional on the wire: a server deployed before training existed does not
   * send them, and a missing list has to read as empty rather than crash sync.
   */
  plans?: (TrainingPlan & ServerRecord)[];
  workouts?: (Workout & ServerRecord)[];
  // Optional for the same reason, on a server that predates nutrition.
  meals?: (Meal & ServerRecord)[];
  savedMeals?: (SavedMeal & ServerRecord)[];
  favoriteFoods?: (FavoriteFood & ServerRecord)[];
  // And on a server that predates drinks or supplements.
  drinks?: (Drink & ServerRecord)[];
  drinkLogs?: (DrinkLog & ServerRecord)[];
  supplements?: (Supplement & ServerRecord)[];
  supplementLogs?: (SupplementLog & ServerRecord)[];
  serverTime: string;
  /** Only records changed since the `since` asked for. */
  partial?: true;
  /** Records of each kind the server holds, deleted ones included. Sent with `partial`. */
  counts?: Partial<Record<CollectionName, number>>;
}

type CollectionName = Exclude<keyof LocalSnapshot, "profile">;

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

/** Serialises with object keys sorted at every depth; Postgres jsonb reorders them. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** A record as the app shows it: no sync stamp, keys in a fixed order. */
function shown(record: object): string {
  const { updatedAt: _u, ...rest } = record as Record<string, unknown>;
  return canonical(rest);
}

/**
 * The part of a snapshot any screen can see, as one comparable string.
 * Tombstones are left out and records sorted, so neither a server's ordering
 * nor its timestamps can make two identical views look different.
 */
function visible(snapshot: LocalSnapshot): string {
  const list = (records: Array<Tracked<{ id: string }>>) =>
    records
      .filter((r) => r.deleted !== true)
      .map(shown)
      .sort();
  return JSON.stringify({
    profile: snapshot.profile === null ? null : shown(snapshot.profile),
    phases: list(snapshot.phases),
    entries: list(snapshot.entries),
    plans: list(snapshot.plans),
    workouts: list(snapshot.workouts),
    meals: list(snapshot.meals),
    savedMeals: list(snapshot.savedMeals),
    favoriteFoods: list(snapshot.favoriteFoods),
    drinks: list(snapshot.drinks),
    drinkLogs: list(snapshot.drinkLogs),
    supplements: list(snapshot.supplements),
    supplementLogs: list(snapshot.supplementLogs),
  });
}

export interface SyncPlan {
  phases: MergePlan<Phase>;
  entries: MergePlan<Entry>;
  plans: MergePlan<TrainingPlan>;
  workouts: MergePlan<Workout>;
  meals: MergePlan<Meal>;
  savedMeals: MergePlan<SavedMeal>;
  favoriteFoods: MergePlan<FavoriteFood>;
  drinks: MergePlan<Drink>;
  drinkLogs: MergePlan<DrinkLog>;
  supplements: MergePlan<Supplement>;
  supplementLogs: MergePlan<SupplementLog>;
  /** Profile conflicts are folded in as a single pseudo-record. */
  profile: { local: Tracked<Profile> | null; server: Tracked<Profile> | null; conflict: boolean };
  server: ServerSnapshot;
  marks: Watermarks;
  /** Set when `server` holds only changes since this instant. */
  since?: string;
}

export type AnyConflict =
  | (Conflict<Entry> & { kind: "entry" })
  | (Conflict<Phase> & { kind: "phase" })
  | (Conflict<TrainingPlan> & { kind: "plan" })
  | (Conflict<Workout> & { kind: "workout" })
  | (Conflict<Meal> & { kind: "meal" })
  | (Conflict<SavedMeal> & { kind: "savedMeal" })
  | (Conflict<FavoriteFood> & { kind: "favoriteFood" })
  | (Conflict<Drink> & { kind: "drink" })
  | (Conflict<DrinkLog> & { kind: "drinkLog" })
  | (Conflict<Supplement> & { kind: "supplement" })
  | (Conflict<SupplementLog> & { kind: "supplementLog" });

export function conflictsOf(plan: SyncPlan): AnyConflict[] {
  return [
    ...plan.entries.conflicts.map((c) => ({ ...c, kind: "entry" as const })),
    ...plan.phases.conflicts.map((c) => ({ ...c, kind: "phase" as const })),
    ...plan.plans.conflicts.map((c) => ({ ...c, kind: "plan" as const })),
    ...plan.workouts.conflicts.map((c) => ({ ...c, kind: "workout" as const })),
    ...plan.meals.conflicts.map((c) => ({ ...c, kind: "meal" as const })),
    ...plan.savedMeals.conflicts.map((c) => ({ ...c, kind: "savedMeal" as const })),
    ...plan.favoriteFoods.conflicts.map((c) => ({ ...c, kind: "favoriteFood" as const })),
    ...plan.drinks.conflicts.map((c) => ({ ...c, kind: "drink" as const })),
    ...plan.drinkLogs.conflicts.map((c) => ({ ...c, kind: "drinkLog" as const })),
    ...plan.supplements.conflicts.map((c) => ({ ...c, kind: "supplement" as const })),
    ...plan.supplementLogs.conflicts.map((c) => ({ ...c, kind: "supplementLog" as const })),
  ];
}

/**
 * The confirmed server copy of one collection, with any still-unresolved local
 * versions laid back on top so declining a conflict loses nothing.
 */
function keepUnresolved<T extends { id: string }>(
  confirmed: Tracked<T>[],
  plan: MergePlan<T>,
  unresolved: ReadonlySet<string>,
): Tracked<T>[] {
  return confirmed.map((record) => {
    const mine = plan.conflicts.find((c) => c.id === record.id);
    return unresolved.has(record.id) && mine !== undefined ? mine.local : record;
  });
}

/**
 * A collection after a push: the server's whole list, or with a changes-only
 * reply this device's list with the changed records laid over it. A list the
 * server didn't send (one that predates the feature) leaves the device's own.
 */
function rebuild<T extends { id: string }>(
  local: Tracked<T>[],
  confirmed: (T & ServerRecord)[] | undefined,
  partial: boolean,
): Tracked<T>[] {
  if (!partial) return confirmed === undefined ? local : confirmed.map(toTracked);
  const byId = new Map(local.map((record) => [record.id, record]));
  for (const row of confirmed ?? []) byId.set(row.id, toTracked(row));
  return [...byId.values()];
}

/**
 * Fetches the server's copy and works out what would change. Applies nothing.
 * Asks only for changes since the last sync unless `full`, or never synced.
 */
export async function planSync(repo: LocalRepo, full = false): Promise<SyncPlan> {
  const marks = repo.marks();
  const since =
    full || marks.server === NEVER ? undefined : new Date(Date.parse(marks.server) - SINCE_OVERLAP_MS).toISOString();
  const server = await request<ServerSnapshot>(since === undefined ? "/sync" : `/sync?since=${encodeURIComponent(since)}`);
  // A server from before changes-only sync ignores `since` and sends everything.
  const partial = server.partial === true;
  const local = repo.read();

  const serverPhases = server.phases.map(toTracked);
  const serverEntries = server.entries.map(toTracked);
  const serverPlans = (server.plans ?? []).map(toTracked);
  const serverWorkouts = (server.workouts ?? []).map(toTracked);
  const serverMeals = (server.meals ?? []).map(toTracked);
  const serverSavedMeals = (server.savedMeals ?? []).map(toTracked);
  const serverFavoriteFoods = (server.favoriteFoods ?? []).map(toTracked);
  const serverDrinks = (server.drinks ?? []).map(toTracked);
  const serverDrinkLogs = (server.drinkLogs ?? []).map(toTracked);
  const serverSupplements = (server.supplements ?? []).map(toTracked);
  const serverSupplementLogs = (server.supplementLogs ?? []).map(toTracked);
  const serverProfile =
    server.profile === undefined || server.profile === null ? null : (stripNulls(server.profile) as Tracked<Profile>);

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
    phases: mergeRecords(local.phases, serverPhases, marks, partial),
    entries: mergeRecords(local.entries, serverEntries, marks, partial),
    plans: mergeRecords(local.plans, serverPlans, marks, partial),
    workouts: mergeRecords(local.workouts, serverWorkouts, marks, partial),
    meals: mergeRecords(local.meals, serverMeals, marks, partial),
    savedMeals: mergeRecords(local.savedMeals, serverSavedMeals, marks, partial),
    favoriteFoods: mergeRecords(local.favoriteFoods, serverFavoriteFoods, marks, partial),
    drinks: mergeRecords(local.drinks, serverDrinks, marks, partial),
    drinkLogs: mergeRecords(local.drinkLogs, serverDrinkLogs, marks, partial),
    supplements: mergeRecords(local.supplements, serverSupplements, marks, partial),
    supplementLogs: mergeRecords(local.supplementLogs, serverSupplementLogs, marks, partial),
    profile: { local: local.profile, server: serverProfile, conflict: profileConflict },
    server,
    marks,
    ...(partial && since !== undefined ? { since } : {}),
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
): Promise<{ resolved: boolean; changed: boolean; incomplete: boolean }> {
  const local = repo.read();
  const before = visible(local);
  const phases = applyResolutions(plan.phases, choices);
  const entries = applyResolutions(plan.entries, choices);
  const plans = applyResolutions(plan.plans, choices);
  const workouts = applyResolutions(plan.workouts, choices);
  const meals = applyResolutions(plan.meals, choices);
  const savedMeals = applyResolutions(plan.savedMeals, choices);
  const favoriteFoods = applyResolutions(plan.favoriteFoods, choices);
  const drinks = applyResolutions(plan.drinks, choices);
  const drinkLogs = applyResolutions(plan.drinkLogs, choices);
  const supplements = applyResolutions(plan.supplements, choices);
  const supplementLogs = applyResolutions(plan.supplementLogs, choices);

  const keepLocalProfile = plan.profile.conflict
    ? profileChoice === "local"
    : plan.profile.local !== null && plan.profile.local.updatedAt > plan.marks.local;

  const pushProfile = keepLocalProfile && plan.profile.local !== null;

  const confirmed = await request<ServerSnapshot>("/sync", {
    method: "POST",
    body: JSON.stringify({
      ...(plan.since === undefined ? {} : { since: plan.since }),
      ...(pushProfile && plan.profile.local !== null
        ? { profile: toWire(plan.profile.local) }
        : {}),
      phases: phases.toServer.map(toWire),
      entries: entries.toServer.map(toWire),
      plans: plans.toServer.map(toWire),
      workouts: workouts.toServer.map(toWire),
      meals: meals.toServer.map(toWire),
      savedMeals: savedMeals.toServer.map(toWire),
      favoriteFoods: favoriteFoods.toServer.map(toWire),
      drinks: drinks.toServer.map(toWire),
      drinkLogs: drinkLogs.toServer.map(toWire),
      supplements: supplements.toServer.map(toWire),
      supplementLogs: supplementLogs.toServer.map(toWire),
    }),
  });

  /*
   * Rebuild the device's copy from what the server confirmed, then lay the
   * still-unresolved local versions back on top. Adopting the server's own
   * timestamps here is what keeps the next merge quiet: a record we just
   * pushed comes back with the server's stamp and no longer looks changed.
   */
  const partial = confirmed.partial === true;
  const next: LocalSnapshot = {
    profile:
      confirmed.profile === undefined
        ? local.profile
        : confirmed.profile === null
          ? null
          : (stripNulls(confirmed.profile) as Tracked<Profile>),
    /*
     * A server that predates a feature neither stores nor returns its list.
     * Taking its silence as "empty" would wipe it on the device, so `rebuild`
     * keeps the local copy until a server that knows about it says otherwise.
     */
    phases: rebuild(local.phases, confirmed.phases, partial),
    entries: rebuild(local.entries, confirmed.entries, partial),
    plans: rebuild(local.plans, confirmed.plans, partial),
    workouts: rebuild(local.workouts, confirmed.workouts, partial),
    meals: rebuild(local.meals, confirmed.meals, partial),
    savedMeals: rebuild(local.savedMeals, confirmed.savedMeals, partial),
    favoriteFoods: rebuild(local.favoriteFoods, confirmed.favoriteFoods, partial),
    drinks: rebuild(local.drinks, confirmed.drinks, partial),
    drinkLogs: rebuild(local.drinkLogs, confirmed.drinkLogs, partial),
    supplements: rebuild(local.supplements, confirmed.supplements, partial),
    supplementLogs: rebuild(local.supplementLogs, confirmed.supplementLogs, partial),
  };


  const unresolvedIds = new Set([
    ...phases.conflicts.map((c) => c.id),
    ...entries.conflicts.map((c) => c.id),
    ...plans.conflicts.map((c) => c.id),
    ...workouts.conflicts.map((c) => c.id),
    ...meals.conflicts.map((c) => c.id),
    ...savedMeals.conflicts.map((c) => c.id),
    ...favoriteFoods.conflicts.map((c) => c.id),
    ...drinks.conflicts.map((c) => c.id),
    ...drinkLogs.conflicts.map((c) => c.id),
    ...supplements.conflicts.map((c) => c.id),
    ...supplementLogs.conflicts.map((c) => c.id),
  ]);
  next.phases = keepUnresolved(next.phases, plan.phases, unresolvedIds);
  next.entries = keepUnresolved(next.entries, plan.entries, unresolvedIds);
  next.plans = keepUnresolved(next.plans, plan.plans, unresolvedIds);
  next.workouts = keepUnresolved(next.workouts, plan.workouts, unresolvedIds);
  next.meals = keepUnresolved(next.meals, plan.meals, unresolvedIds);
  next.savedMeals = keepUnresolved(next.savedMeals, plan.savedMeals, unresolvedIds);
  next.favoriteFoods = keepUnresolved(next.favoriteFoods, plan.favoriteFoods, unresolvedIds);
  next.drinks = keepUnresolved(next.drinks, plan.drinks, unresolvedIds);
  next.drinkLogs = keepUnresolved(next.drinkLogs, plan.drinkLogs, unresolvedIds);
  next.supplements = keepUnresolved(next.supplements, plan.supplements, unresolvedIds);
  next.supplementLogs = keepUnresolved(next.supplementLogs, plan.supplementLogs, unresolvedIds);
  if (plan.profile.conflict && profileChoice === undefined && plan.profile.local !== null) {
    next.profile = plan.profile.local;
  }

  /*
   * Compare before writing, so callers can avoid remounting the app when a
   * sync confirmed that both sides already agreed -- which is what most syncs
   * do. Serialising the snapshot is cheap next to the request that just ran.
   *
   * Compared as the screens see it, not as stored. Pushing a change brings it
   * back with the server's timestamp, which alters the stored copy but nothing
   * on screen -- and remounting for that threw away whatever form was being
   * filled in, a second or two after every sync that uploaded anything.
   */
  const changed = visible(next) !== before;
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

  // Every push has landed by now, so the device should hold exactly what the server does.
  const counts = confirmed.counts;
  const incomplete =
    partial &&
    counts !== undefined &&
    (Object.keys(counts) as CollectionName[]).some((name) => next[name].length !== counts[name]);

  return { resolved: allResolved, changed, incomplete };
}
