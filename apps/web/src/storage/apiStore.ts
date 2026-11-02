import { request } from "../api.js";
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

/**
 * Drops null-valued keys from an API response.
 *
 * Postgres has no notion of "absent" -- an unset column comes back as null,
 * whereas the `Store` interface declares optional fields as `?: T`, meaning
 * absent. The distinction is not academic: every consumer tests for `undefined`,
 * so a null sails straight through those guards. An unmeasured neck would look
 * measured and reach the body-fat equation as `null`, and a phase with no end
 * date would never be recognised as the open one.
 *
 * Normalising here keeps that entirely inside the storage layer, so no screen
 * has to know which store it is talking to.
 */
function stripNulls<T extends object>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value !== null) out[key] = value;
  }
  return out as T;
}

/**
 * Server-backed store.
 *
 * Implements exactly the same `Store` interface the browser-backed one did, so
 * swapping to accounts changed this file and not a single screen -- which is
 * what the async-from-day-one interface was for.
 */
export const apiStore: Store = {
  async getProfile() {
    const profile = await request<Profile | null>("/profile");
    return profile === null ? null : stripNulls(profile);
  },

  async saveProfile(profile) {
    await request("/profile", { method: "PUT", body: JSON.stringify(profile) });
  },

  async listPhases() {
    return (await request<Phase[]>("/phases")).map(stripNulls);
  },

  async savePhase(phase) {
    await request(`/phases/${phase.id}`, { method: "PUT", body: JSON.stringify(phase) });
  },

  async deletePhase(id) {
    await request(`/phases/${id}`, { method: "DELETE" });
  },

  async listEntries() {
    return (await request<Entry[]>("/entries")).map(stripNulls);
  },

  async saveEntry(entry) {
    await request(`/entries/${entry.id}`, { method: "PUT", body: JSON.stringify(entry) });
  },

  async deleteEntry(id) {
    await request(`/entries/${id}`, { method: "DELETE" });
  },

  async listPlans() {
    return (await request<TrainingPlan[]>("/plans")).map(stripNulls);
  },

  async savePlan(plan) {
    await request(`/plans/${plan.id}`, { method: "PUT", body: JSON.stringify(plan) });
  },

  async deletePlan(id) {
    await request(`/plans/${id}`, { method: "DELETE" });
  },

  async listWorkouts() {
    return (await request<Workout[]>("/workouts")).map(stripNulls);
  },

  async saveWorkout(workout) {
    await request(`/workouts/${workout.id}`, { method: "PUT", body: JSON.stringify(workout) });
  },

  async deleteWorkout(id) {
    await request(`/workouts/${id}`, { method: "DELETE" });
  },

  async listMeals() {
    return (await request<Meal[]>("/meals")).map(stripNulls);
  },

  async saveMeal(meal) {
    await request(`/meals/${meal.id}`, { method: "PUT", body: JSON.stringify(meal) });
  },

  async deleteMeal(id) {
    await request(`/meals/${id}`, { method: "DELETE" });
  },

  async listSavedMeals() {
    return (await request<SavedMeal[]>("/saved-meals")).map(stripNulls);
  },

  async saveSavedMeal(meal) {
    await request(`/saved-meals/${meal.id}`, { method: "PUT", body: JSON.stringify(meal) });
  },

  async deleteSavedMeal(id) {
    await request(`/saved-meals/${id}`, { method: "DELETE" });
  },

  async listFavoriteFoods() {
    return (await request<FavoriteFood[]>("/favorite-foods")).map(stripNulls);
  },

  async saveFavoriteFood(food) {
    await request(`/favorite-foods/${food.id}`, { method: "PUT", body: JSON.stringify(food) });
  },

  async deleteFavoriteFood(id) {
    await request(`/favorite-foods/${id}`, { method: "DELETE" });
  },

  async listDrinks() {
    return (await request<Drink[]>("/drinks")).map(stripNulls);
  },

  async saveDrink(drink) {
    await request(`/drinks/${drink.id}`, { method: "PUT", body: JSON.stringify(drink) });
  },

  async deleteDrink(id) {
    await request(`/drinks/${id}`, { method: "DELETE" });
  },

  async listDrinkLogs() {
    return (await request<DrinkLog[]>("/drink-logs")).map(stripNulls);
  },

  async saveDrinkLog(log) {
    await request(`/drink-logs/${log.id}`, { method: "PUT", body: JSON.stringify(log) });
  },

  async deleteDrinkLog(id) {
    await request(`/drink-logs/${id}`, { method: "DELETE" });
  },

  async listSupplements() {
    return (await request<Supplement[]>("/supplements")).map(stripNulls);
  },

  async saveSupplement(supplement) {
    await request(`/supplements/${supplement.id}`, { method: "PUT", body: JSON.stringify(supplement) });
  },

  async deleteSupplement(id) {
    await request(`/supplements/${id}`, { method: "DELETE" });
  },

  async listSupplementLogs() {
    return (await request<SupplementLog[]>("/supplement-logs")).map(stripNulls);
  },

  async saveSupplementLog(log) {
    await request(`/supplement-logs/${log.id}`, { method: "PUT", body: JSON.stringify(log) });
  },

  async deleteSupplementLog(id) {
    await request(`/supplement-logs/${id}`, { method: "DELETE" });
  },
};
