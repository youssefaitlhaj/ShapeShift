import { entriesInPhase } from "../lib/phases.js";
import type { Tracked } from "../lib/merge.js";
import { type LocalRepo, stamp } from "./localRepo.js";
import type { DrinkLog, Entry, Meal, Store, SupplementLog, Workout } from "./types.js";

/**
 * The store the app actually runs on once you are signed in.
 *
 * Reads and writes go to this device, always. Nothing here touches the network:
 * that is the whole point, and it is also why every screen got faster -- a
 * dashboard no longer waits on a round trip to draw. Pushing to the server is
 * the sync engine's job, triggered separately when a connection exists.
 *
 * Tombstones and timestamps are applied here rather than by callers, so no
 * screen has to know that anything is being synced at all.
 */

function live<T extends object>(records: Tracked<T>[]): Tracked<T>[] {
  return records.filter((r) => r.deleted !== true);
}

/** Entries are kept oldest-first; every consumer relies on that order. */
function sortByDate(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
}

/** Oldest first, matching entries. */
function sortWorkouts(workouts: Workout[]): Workout[] {
  return [...workouts].sort((a, b) => a.performedAt.localeCompare(b.performedAt));
}

/** Oldest first; meals on the same day keep the order they were logged in. */
function sortMeals(meals: Meal[]): Meal[] {
  return [...meals].sort((a, b) => a.eatenOn.localeCompare(b.eatenOn));
}

/** Oldest first, like meals. */
function sortDrinkLogs(logs: DrinkLog[]): DrinkLog[] {
  return [...logs].sort((a, b) => a.drunkOn.localeCompare(b.drunkOn));
}

/** Oldest first, like meals. */
function sortSupplementLogs(logs: SupplementLog[]): SupplementLog[] {
  return [...logs].sort((a, b) => a.takenOn.localeCompare(b.takenOn));
}

/** Strips sync bookkeeping before anything above the storage layer sees it. */
function plain<T extends object>(record: Tracked<T>): T {
  const { updatedAt: _updatedAt, deleted: _deleted, ...rest } = record;
  return rest as unknown as T;
}

export function createOfflineStore(repo: LocalRepo, onChange?: () => void): Store {
  const changed = () => onChange?.();

  return {
    async getProfile() {
      const profile = repo.read().profile;
      return profile === null ? null : plain(profile);
    },

    async saveProfile(profile) {
      repo.saveProfile(stamp(profile));
      changed();
    },

    async listPhases() {
      return live(repo.read().phases).map(plain);
    },

    async savePhase(phase) {
      repo.savePhase(stamp(phase));
      changed();
    },

    async deletePhase(id) {
      const snapshot = repo.read();
      const phases = live(snapshot.phases).map(plain);
      const entries = sortByDate(live(snapshot.entries).map(plain));

      // The same two guards the other stores enforce. Checked here as well
      // because offline is exactly when there is no server to fall back on:
      // removing a phase that owns entries would silently re-home them into a
      // neighbouring phase and change what every one of those entries means.
      if (entriesInPhase(phases, entries, id).length > 0) {
        throw new Error("That phase still has entries in it, so it can't be deleted.");
      }
      if (phases.length <= 1) {
        throw new Error("There has to be at least one phase.");
      }

      const target = snapshot.phases.find((p) => p.id === id);
      if (target === undefined) return;
      repo.savePhase(stamp(plain(target), true));
      changed();
    },

    async listEntries() {
      return sortByDate(live(repo.read().entries).map(plain));
    },

    async saveEntry(entry) {
      repo.saveEntry(stamp(entry));
      changed();
    },

    async deleteEntry(id) {
      const target = repo.read().entries.find((e) => e.id === id);
      if (target === undefined) return;
      // A tombstone rather than a removal: a device that was offline when this
      // happened has to be told the record is gone, or it pushes its copy back.
      repo.saveEntry(stamp(plain(target), true));
      changed();
    },

    async listPlans() {
      return live(repo.read().plans).map(plain);
    },

    async savePlan(plan) {
      repo.savePlan(stamp(plan));
      changed();
    },

    async deletePlan(id) {
      const target = repo.read().plans.find((p) => p.id === id);
      if (target === undefined) return;
      // Workouts started from this plan keep their own copy of every exercise,
      // so deleting the template costs no history.
      repo.savePlan(stamp(plain(target), true));
      changed();
    },

    async listWorkouts() {
      return sortWorkouts(live(repo.read().workouts).map(plain));
    },

    async saveWorkout(workout) {
      repo.saveWorkout(stamp(workout));
      changed();
    },

    async deleteWorkout(id) {
      const target = repo.read().workouts.find((w) => w.id === id);
      if (target === undefined) return;
      repo.saveWorkout(stamp(plain(target), true));
      changed();
    },

    async listMeals() {
      return sortMeals(live(repo.read().meals).map(plain));
    },

    async saveMeal(meal) {
      repo.saveMeal(stamp(meal));
      changed();
    },

    async deleteMeal(id) {
      const target = repo.read().meals.find((m) => m.id === id);
      if (target === undefined) return;
      repo.saveMeal(stamp(plain(target), true));
      changed();
    },

    async listSavedMeals() {
      return live(repo.read().savedMeals).map(plain);
    },

    async saveSavedMeal(meal) {
      repo.saveSavedMeal(stamp(meal));
      changed();
    },

    async deleteSavedMeal(id) {
      const target = repo.read().savedMeals.find((m) => m.id === id);
      if (target === undefined) return;
      repo.saveSavedMeal(stamp(plain(target), true));
      changed();
    },

    async listFavoriteFoods() {
      return live(repo.read().favoriteFoods).map(plain);
    },

    async saveFavoriteFood(food) {
      repo.saveFavoriteFood(stamp(food));
      changed();
    },

    async deleteFavoriteFood(id) {
      const target = repo.read().favoriteFoods.find((f) => f.id === id);
      if (target === undefined) return;
      repo.saveFavoriteFood(stamp(plain(target), true));
      changed();
    },

    async listDrinks() {
      return live(repo.read().drinks).map(plain);
    },

    async saveDrink(drink) {
      repo.saveDrink(stamp(drink));
      changed();
    },

    async deleteDrink(id) {
      const target = repo.read().drinks.find((d) => d.id === id);
      if (target === undefined) return;
      // Logged drinks carry their own copy of the composition, so none is lost.
      repo.saveDrink(stamp(plain(target), true));
      changed();
    },

    async listDrinkLogs() {
      return sortDrinkLogs(live(repo.read().drinkLogs).map(plain));
    },

    async saveDrinkLog(log) {
      repo.saveDrinkLog(stamp(log));
      changed();
    },

    async deleteDrinkLog(id) {
      const target = repo.read().drinkLogs.find((d) => d.id === id);
      if (target === undefined) return;
      repo.saveDrinkLog(stamp(plain(target), true));
      changed();
    },

    async listSupplements() {
      return live(repo.read().supplements).map(plain);
    },

    async saveSupplement(supplement) {
      repo.saveSupplement(stamp(supplement));
      changed();
    },

    async deleteSupplement(id) {
      const target = repo.read().supplements.find((d) => d.id === id);
      if (target === undefined) return;
      // Logs carry their own copy of the name, so the history stays.
      repo.saveSupplement(stamp(plain(target), true));
      changed();
    },

    async listSupplementLogs() {
      return sortSupplementLogs(live(repo.read().supplementLogs).map(plain));
    },

    async saveSupplementLog(log) {
      repo.saveSupplementLog(stamp(log));
      changed();
    },

    async deleteSupplementLog(id) {
      const target = repo.read().supplementLogs.find((d) => d.id === id);
      if (target === undefined) return;
      repo.saveSupplementLog(stamp(plain(target), true));
      changed();
    },
  };
}
