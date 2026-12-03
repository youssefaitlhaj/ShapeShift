import type { Meta, Tracked, Watermarks } from "../lib/merge.js";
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
 * The device's own copy of one account's data.
 *
 * This sits below `Store`: it deals in tracked records, tombstones and
 * watermarks, none of which any screen should ever see. `offlineStore` presents
 * the clean `Store` view on top, and the sync engine reads this directly
 * because reconciling is precisely the job that needs the metadata.
 *
 * Keys are namespaced per account. The pre-account keys (`shapeshift.entries.v1`
 * and friends) are deliberately untouched -- the import-or-erase flow still owns
 * those, and sharing a key between "data from before you had an account" and
 * "account data cached on this device" would let one overwrite the other.
 */

export interface LocalSnapshot {
  profile: Tracked<Profile> | null;
  phases: Tracked<Phase>[];
  entries: Tracked<Entry>[];
  plans: Tracked<TrainingPlan>[];
  workouts: Tracked<Workout>[];
  meals: Tracked<Meal>[];
  savedMeals: Tracked<SavedMeal>[];
  favoriteFoods: Tracked<FavoriteFood>[];
  drinks: Tracked<Drink>[];
  drinkLogs: Tracked<DrinkLog>[];
  supplements: Tracked<Supplement>[];
  supplementLogs: Tracked<SupplementLog>[];
}

/** Before any sync has happened, everything local counts as new. */
export const NEVER = "1970-01-01T00:00:00.000Z";

function keys(userId: string) {
  const base = `shapeshift.u.${userId}`;
  return {
    profile: `${base}.profile`,
    phases: `${base}.phases`,
    entries: `${base}.entries`,
    plans: `${base}.plans`,
    workouts: `${base}.workouts`,
    meals: `${base}.meals`,
    savedMeals: `${base}.savedMeals`,
    favoriteFoods: `${base}.favoriteFoods`,
    drinks: `${base}.drinks`,
    drinkLogs: `${base}.drinkLogs`,
    supplements: `${base}.supplements`,
    supplementLogs: `${base}.supplementLogs`,
    marks: `${base}.marks`,
    draft: `${base}.workoutDraft`,
  };
}

/**
 * Where the workout you are in the middle of lives.
 *
 * Deliberately outside the snapshot: a half-finished session is not a record
 * yet, so it never syncs and never counts as a pending change. It lives on this
 * device until you finish it, and only then becomes a Workout.
 */
export function draftKey(userId: string): string {
  return keys(userId).draft;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    // Corrupt storage degrades to "nothing cached yet". The server copy is
    // still there, so this costs a refetch rather than the data.
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    // Quota exceeded, or Safari private mode. Surfaced rather than swallowed:
    // silently failing to save an entry the user just typed is the worst
    // possible outcome for an app whose whole point is not losing measurements.
    throw new Error(
      "This device is out of storage space, so the entry could not be saved offline.",
      { cause: error },
    );
  }
}

export function stamp<T extends object>(record: T, deleted = false): Tracked<T> {
  const meta: Meta = { updatedAt: new Date().toISOString() };
  if (deleted) meta.deleted = true;
  return { ...record, ...meta };
}

function upsert<T extends { id: string }>(list: Tracked<T>[], record: Tracked<T>): Tracked<T>[] {
  const index = list.findIndex((r) => r.id === record.id);
  if (index < 0) return [...list, record];
  const next = [...list];
  next[index] = record;
  return next;
}

export interface LocalRepo {
  read(): LocalSnapshot;
  saveProfile(profile: Tracked<Profile>): void;
  savePhase(phase: Tracked<Phase>): void;
  saveEntry(entry: Tracked<Entry>): void;
  savePlan(plan: Tracked<TrainingPlan>): void;
  saveWorkout(workout: Tracked<Workout>): void;
  saveMeal(meal: Tracked<Meal>): void;
  saveSavedMeal(meal: Tracked<SavedMeal>): void;
  saveFavoriteFood(food: Tracked<FavoriteFood>): void;
  saveDrink(drink: Tracked<Drink>): void;
  saveDrinkLog(log: Tracked<DrinkLog>): void;
  saveSupplement(supplement: Tracked<Supplement>): void;
  saveSupplementLog(log: Tracked<SupplementLog>): void;
  /** Overwrites everything -- used to apply a merge result in one step. */
  replace(snapshot: LocalSnapshot): void;
  marks(): Watermarks;
  setMarks(marks: Watermarks): void;
  /** How many records have changed since the last successful sync. */
  pending(): number;
  clear(): void;
}

export function createLocalRepo(userId: string): LocalRepo {
  const k = keys(userId);

  const repo: LocalRepo = {
    read() {
      return {
        profile: read<Tracked<Profile> | null>(k.profile, null),
        phases: read<Tracked<Phase>[]>(k.phases, []),
        entries: read<Tracked<Entry>[]>(k.entries, []),
        // Absent on devices that cached data before training existed; an empty
        // list is exactly right for them.
        plans: read<Tracked<TrainingPlan>[]>(k.plans, []),
        workouts: read<Tracked<Workout>[]>(k.workouts, []),
        // Likewise for nutrition, on devices that cached data before it existed.
        meals: read<Tracked<Meal>[]>(k.meals, []),
        savedMeals: read<Tracked<SavedMeal>[]>(k.savedMeals, []),
        favoriteFoods: read<Tracked<FavoriteFood>[]>(k.favoriteFoods, []),
        // And for drinks and supplements.
        drinks: read<Tracked<Drink>[]>(k.drinks, []),
        drinkLogs: read<Tracked<DrinkLog>[]>(k.drinkLogs, []),
        supplements: read<Tracked<Supplement>[]>(k.supplements, []),
        supplementLogs: read<Tracked<SupplementLog>[]>(k.supplementLogs, []),
      };
    },

    saveProfile(profile) {
      write(k.profile, profile);
    },

    savePhase(phase) {
      write(k.phases, upsert(read<Tracked<Phase>[]>(k.phases, []), phase));
    },

    saveEntry(entry) {
      write(k.entries, upsert(read<Tracked<Entry>[]>(k.entries, []), entry));
    },

    savePlan(plan) {
      write(k.plans, upsert(read<Tracked<TrainingPlan>[]>(k.plans, []), plan));
    },

    saveWorkout(workout) {
      write(k.workouts, upsert(read<Tracked<Workout>[]>(k.workouts, []), workout));
    },

    saveMeal(meal) {
      write(k.meals, upsert(read<Tracked<Meal>[]>(k.meals, []), meal));
    },

    saveSavedMeal(meal) {
      write(k.savedMeals, upsert(read<Tracked<SavedMeal>[]>(k.savedMeals, []), meal));
    },

    saveFavoriteFood(food) {
      write(k.favoriteFoods, upsert(read<Tracked<FavoriteFood>[]>(k.favoriteFoods, []), food));
    },

    saveDrink(drink) {
      write(k.drinks, upsert(read<Tracked<Drink>[]>(k.drinks, []), drink));
    },

    saveDrinkLog(log) {
      write(k.drinkLogs, upsert(read<Tracked<DrinkLog>[]>(k.drinkLogs, []), log));
    },

    saveSupplement(supplement) {
      write(k.supplements, upsert(read<Tracked<Supplement>[]>(k.supplements, []), supplement));
    },

    saveSupplementLog(log) {
      write(k.supplementLogs, upsert(read<Tracked<SupplementLog>[]>(k.supplementLogs, []), log));
    },

    replace(snapshot) {
      write(k.profile, snapshot.profile);
      write(k.phases, snapshot.phases);
      write(k.entries, snapshot.entries);
      write(k.plans, snapshot.plans);
      write(k.workouts, snapshot.workouts);
      write(k.meals, snapshot.meals);
      write(k.savedMeals, snapshot.savedMeals);
      write(k.favoriteFoods, snapshot.favoriteFoods);
      write(k.drinks, snapshot.drinks);
      write(k.drinkLogs, snapshot.drinkLogs);
      write(k.supplements, snapshot.supplements);
      write(k.supplementLogs, snapshot.supplementLogs);
    },

    marks() {
      return read<Watermarks>(k.marks, { local: NEVER, server: NEVER });
    },

    setMarks(marks) {
      write(k.marks, marks);
    },

    pending() {
      const { local } = repo.marks();
      const snapshot = repo.read();
      const changed = [
        ...snapshot.phases,
        ...snapshot.entries,
        ...snapshot.plans,
        ...snapshot.workouts,
        ...snapshot.meals,
        ...snapshot.savedMeals,
        ...snapshot.favoriteFoods,
        ...snapshot.drinks,
        ...snapshot.drinkLogs,
        ...snapshot.supplements,
        ...snapshot.supplementLogs,
      ].filter(
        (r) => r.updatedAt > local,
      ).length;
      const profileChanged =
        snapshot.profile !== null && snapshot.profile.updatedAt > local ? 1 : 0;
      return changed + profileChanged;
    },

    clear() {
      for (const key of Object.values(k)) window.localStorage.removeItem(key);
    },
  };

  return repo;
}
