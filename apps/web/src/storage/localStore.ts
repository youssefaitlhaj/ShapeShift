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
  Store,
  TrainingPlan,
  Workout,
} from "./types.js";
import { isLegacyProfile, migrateLegacyProfile } from "./migrate.js";
import { entriesInPhase } from "../lib/phases.js";
import { todayIso } from "../lib/format.js";

const LEGACY_PROFILE_KEY = "shapeshift.profile.v1";
const PROFILE_KEY = "shapeshift.profile.v2";
const PHASES_KEY = "shapeshift.phases.v1";
const ENTRIES_KEY = "shapeshift.entries.v1";
const PLANS_KEY = "shapeshift.plans.v1";
const WORKOUTS_KEY = "shapeshift.workouts.v1";
const MEALS_KEY = "shapeshift.meals.v1";
const SAVED_MEALS_KEY = "shapeshift.savedMeals.v1";
const FAVORITE_FOODS_KEY = "shapeshift.favoriteFoods.v1";
const DRINKS_KEY = "shapeshift.drinks.v1";
const DRINK_LOGS_KEY = "shapeshift.drinkLogs.v1";
const SUPPLEMENTS_KEY = "shapeshift.supplements.v1";
const SUPPLEMENT_LOGS_KEY = "shapeshift.supplementLogs.v1";

function upsertById<T extends { id: string }>(list: T[], record: T): T[] {
  const index = list.findIndex((r) => r.id === record.id);
  if (index < 0) return [...list, record];
  const next = [...list];
  next[index] = record;
  return next;
}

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
    todayIso(),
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

  async listPlans() {
    return read<TrainingPlan[]>(PLANS_KEY, []);
  },

  async savePlan(plan) {
    write(PLANS_KEY, upsertById(read<TrainingPlan[]>(PLANS_KEY, []), plan));
  },

  async deletePlan(id) {
    write(PLANS_KEY, read<TrainingPlan[]>(PLANS_KEY, []).filter((p) => p.id !== id));
  },

  async listWorkouts() {
    return [...read<Workout[]>(WORKOUTS_KEY, [])].sort((a, b) =>
      a.performedAt.localeCompare(b.performedAt),
    );
  },

  async saveWorkout(workout) {
    write(WORKOUTS_KEY, upsertById(read<Workout[]>(WORKOUTS_KEY, []), workout));
  },

  async deleteWorkout(id) {
    write(WORKOUTS_KEY, read<Workout[]>(WORKOUTS_KEY, []).filter((w) => w.id !== id));
  },

  async listMeals() {
    return [...read<Meal[]>(MEALS_KEY, [])].sort((a, b) => a.eatenOn.localeCompare(b.eatenOn));
  },

  async saveMeal(meal) {
    write(MEALS_KEY, upsertById(read<Meal[]>(MEALS_KEY, []), meal));
  },

  async deleteMeal(id) {
    write(MEALS_KEY, read<Meal[]>(MEALS_KEY, []).filter((m) => m.id !== id));
  },

  async listSavedMeals() {
    return read<SavedMeal[]>(SAVED_MEALS_KEY, []);
  },

  async saveSavedMeal(meal) {
    write(SAVED_MEALS_KEY, upsertById(read<SavedMeal[]>(SAVED_MEALS_KEY, []), meal));
  },

  async deleteSavedMeal(id) {
    write(SAVED_MEALS_KEY, read<SavedMeal[]>(SAVED_MEALS_KEY, []).filter((m) => m.id !== id));
  },

  async listFavoriteFoods() {
    return read<FavoriteFood[]>(FAVORITE_FOODS_KEY, []);
  },

  async saveFavoriteFood(food) {
    write(FAVORITE_FOODS_KEY, upsertById(read<FavoriteFood[]>(FAVORITE_FOODS_KEY, []), food));
  },

  async deleteFavoriteFood(id) {
    write(FAVORITE_FOODS_KEY, read<FavoriteFood[]>(FAVORITE_FOODS_KEY, []).filter((f) => f.id !== id));
  },

  async listDrinks() {
    return read<Drink[]>(DRINKS_KEY, []);
  },

  async saveDrink(drink) {
    write(DRINKS_KEY, upsertById(read<Drink[]>(DRINKS_KEY, []), drink));
  },

  async deleteDrink(id) {
    write(DRINKS_KEY, read<Drink[]>(DRINKS_KEY, []).filter((d) => d.id !== id));
  },

  async listDrinkLogs() {
    return [...read<DrinkLog[]>(DRINK_LOGS_KEY, [])].sort((a, b) => a.drunkOn.localeCompare(b.drunkOn));
  },

  async saveDrinkLog(log) {
    write(DRINK_LOGS_KEY, upsertById(read<DrinkLog[]>(DRINK_LOGS_KEY, []), log));
  },

  async deleteDrinkLog(id) {
    write(DRINK_LOGS_KEY, read<DrinkLog[]>(DRINK_LOGS_KEY, []).filter((d) => d.id !== id));
  },

  async listSupplements() {
    return read<Supplement[]>(SUPPLEMENTS_KEY, []);
  },

  async saveSupplement(supplement) {
    write(SUPPLEMENTS_KEY, upsertById(read<Supplement[]>(SUPPLEMENTS_KEY, []), supplement));
  },

  async deleteSupplement(id) {
    write(SUPPLEMENTS_KEY, read<Supplement[]>(SUPPLEMENTS_KEY, []).filter((d) => d.id !== id));
  },

  async listSupplementLogs() {
    return [...read<SupplementLog[]>(SUPPLEMENT_LOGS_KEY, [])].sort((a, b) => a.takenOn.localeCompare(b.takenOn));
  },

  async saveSupplementLog(log) {
    write(SUPPLEMENT_LOGS_KEY, upsertById(read<SupplementLog[]>(SUPPLEMENT_LOGS_KEY, []), log));
  },

  async deleteSupplementLog(id) {
    write(SUPPLEMENT_LOGS_KEY, read<SupplementLog[]>(SUPPLEMENT_LOGS_KEY, []).filter((d) => d.id !== id));
  },
};
