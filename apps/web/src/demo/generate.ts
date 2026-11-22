import type { Food } from "../lib/foods.js";
import type { Tracked } from "../lib/merge.js";
import type { LocalSnapshot } from "../storage/localRepo.js";
import type { ReadyProfile } from "../storage/types.js";
import {
  demoDrinkLogs,
  demoDrinks,
  demoFavorites,
  demoMeals,
  demoSavedMeals,
  demoSupplementLogs,
  demoSupplements,
} from "./meals.js";
import { DEMO_SEED, createRandom } from "./random.js";
import { type StoryContext, demoEntries, demoPhases, demoPlans, demoProfile, demoWorkouts } from "./story.js";

/**
 * The whole demo account, as this device's copy of it.
 *
 * Deterministic: the same `today` always gives the same records, down to the
 * ids and timestamps, so a reset puts back exactly what the visitor first saw.
 * `nowTime` ("HH:MM") decides which of today's supplement doses are ticked.
 */
export function generateDemoData(today: string, foods: ReadonlyMap<string, Food>, nowTime = "13:00"): LocalSnapshot {
  const ctx: StoryContext = { today, random: createRandom(DEMO_SEED) };
  const updatedAt = `${today}T00:00:00.000Z`;
  const track = <T extends object>(record: T): Tracked<T> => ({ ...record, updatedAt });

  const profile = demoProfile(ctx) as ReadyProfile;
  const phases = demoPhases(ctx);
  const entries = demoEntries(ctx, phases);
  const plans = demoPlans(ctx);
  const workouts = demoWorkouts(ctx, plans, phases);
  const meals = demoMeals(ctx, profile, phases, entries, foods);
  const savedMeals = demoSavedMeals(ctx, meals);
  const favoriteFoods = demoFavorites(ctx, meals, foods);
  const drinks = demoDrinks(ctx, foods);
  const drinkLogs = demoDrinkLogs(ctx, drinks, workouts);
  const supplements = demoSupplements(ctx);
  const supplementLogs = demoSupplementLogs(ctx, supplements, nowTime);

  return {
    profile: track(profile),
    phases: phases.map(track),
    entries: entries.map(track),
    plans: plans.map(track),
    workouts: workouts.map(track),
    meals: meals.map(track),
    savedMeals: savedMeals.map(track),
    favoriteFoods: favoriteFoods.map(track),
    drinks: drinks.map(track),
    drinkLogs: drinkLogs.map(track),
    supplements: supplements.map(track),
    supplementLogs: supplementLogs.map(track),
  };
}
