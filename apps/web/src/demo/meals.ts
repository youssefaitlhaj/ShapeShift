import type { Nutrients } from "@shapeshift/core";
import { DIET_DAYS, type DietDay, dietGoalFor, filterDays, mealFromScaled, scaleDay } from "../lib/diets.js";
import { PRESET_DRINKS, logFrom } from "../lib/drinks.js";
import type { Food } from "../lib/foods.js";
import { addDays, copyItems, favoriteFrom } from "../lib/nutrition.js";
import { phaseForDate } from "../lib/phases.js";
import { EVERY_DAY, isDue, withInterval } from "../lib/supplements.js";
import { nutritionTargets } from "../lib/targets.js";
import type {
  Drink,
  DrinkLog,
  Entry,
  FavoriteFood,
  Meal,
  Phase,
  PlanEntry,
  ReadyProfile,
  SavedMeal,
  Supplement,
  SupplementLog,
  Workout,
} from "../storage/types.js";
import type { StoryContext } from "./story.js";

/**
 * The demo's eating, drinking and supplements: the last eight weeks, logged.
 *
 * Every meal is one of the app's own sample days (lib/diets.ts), scaled to the
 * calorie target the equations give for that day -- so each number on the
 * nutrition screens comes from the BLS food table, as it would for a real
 * user, and nothing here is typed in.
 */

export const NUTRITION_DAYS = 56;

const firstDay = (today: string) => addDays(today, -(NUTRITION_DAYS - 1));

function days(today: string): string[] {
  const out: string[] = [];
  for (let d = firstDay(today); d <= today; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The last entry on or before a date: what the targets would have used that day. */
function latestOn(entries: Entry[], date: string): Entry | null {
  let found: Entry | null = null;
  for (const e of entries) if (e.recordedAt <= date) found = e;
  return found;
}

/** Someone who keeps a "usual breakfast" eats one, so time-restricted days are out. */
const hasBreakfast = (day: DietDay) => day.meals.some((m) => m.slot === "breakfast");

export function demoMeals(
  { today, random }: StoryContext,
  profile: ReadyProfile,
  phases: Phase[],
  entries: Entry[],
  foods: ReadonlyMap<string, Food>,
): Meal[] {
  const meals: Meal[] = [];
  for (const date of days(today)) {
    const phase = phaseForDate(phases, date);
    if (phase === null) continue;
    const target = nutritionTargets(profile, phase, latestOn(entries, date), date).derived?.calorieTargetKcal;
    const day = random.pick(filterDays(DIET_DAYS, dietGoalFor(phase.goal), []).filter(hasBreakfast));
    const scaled = scaleDay(day, foods, target);
    for (const m of scaled.meals) {
      // Today is half done: breakfast and lunch eaten, the rest still to come.
      if (date === today && m.slot !== "breakfast" && m.slot !== "lunch") continue;
      meals.push(mealFromScaled(m, date, random.uuid));
    }
  }
  return meals;
}

export function demoSavedMeals({ random }: StoryContext, meals: Meal[]): SavedMeal[] {
  const last = (slot: Meal["slot"]) => [...meals].reverse().find((m) => m.slot === slot);
  const breakfast = last("breakfast");
  const afterTraining = last("snack") ?? last("lunch");
  const saved: SavedMeal[] = [];
  if (breakfast !== undefined) {
    saved.push({ id: random.uuid(), name: "Usual breakfast", items: copyItems(breakfast.items, random.uuid) });
  }
  if (afterTraining !== undefined) {
    saved.push({ id: random.uuid(), name: "Post-workout", items: copyItems(afterTraining.items, random.uuid) });
  }
  return saved;
}

export function demoFavorites({ random }: StoryContext, meals: Meal[], foods: ReadonlyMap<string, Food>): FavoriteFood[] {
  const codes: string[] = [];
  for (const m of meals) {
    for (const i of m.items) {
      if (i.code !== undefined && !codes.includes(i.code)) codes.push(i.code);
      if (codes.length === 6) break;
    }
    if (codes.length === 6) break;
  }
  return codes.flatMap((code) => {
    const food = foods.get(code);
    return food === undefined ? [] : [favoriteFrom(food, random.uuid)];
  });
}

const preset = (id: string): Drink => {
  const drink = PRESET_DRINKS.find((d) => d.id === id);
  if (drink === undefined) throw new Error(`No preset drink "${id}".`);
  return drink;
};

const NUTRIENT_KEYS = ["kcal", "proteinG", "carbsG", "fatG", "fiberG"] as const;

/** Volume-weighted, as pouring one into the other does. Iron only if both state it. */
function mix(a: Nutrients, aMl: number, b: Nutrients, bMl: number): Nutrients {
  const total = aMl + bMl;
  const out = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 } as Nutrients;
  for (const k of NUTRIENT_KEYS) out[k] = (a[k] * aMl + b[k] * bMl) / total;
  if (a.ironMg !== undefined && b.ironMg !== undefined) out.ironMg = (a.ironMg * aMl + b.ironMg * bMl) / total;
  return out;
}

/** BLS 4.0: Haferdrink ungesüßt. */
const OAT_DRINK = "C660000";

export function demoDrinks({ random }: StoryContext, foods: ReadonlyMap<string, Food>): Drink[] {
  const espresso = preset("espresso");
  const oat = foods.get(OAT_DRINK);
  if (oat === undefined) throw new Error(`BLS food ${OAT_DRINK} is missing from the food table.`);
  return [
    {
      id: random.uuid(),
      name: "Oat flat white",
      servingMl: 200,
      per100ml: mix(espresso.per100ml, 30, oat.per100g, 170),
      caffeineMgPer100ml: ((espresso.caffeineMgPer100ml ?? 0) * 30) / 200,
    },
    {
      id: random.uuid(),
      name: "Water bottle",
      servingMl: 750,
      per100ml: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 },
    },
  ];
}

export function demoDrinkLogs({ today, random }: StoryContext, drinks: Drink[], workouts: Workout[]): DrinkLog[] {
  const flatWhite = drinks.find((d) => d.name === "Oat flat white")!;
  const water = drinks.find((d) => d.name === "Water bottle")!;
  const coffee = preset("coffee");
  const shake = preset("protein-shake");
  const trained = new Set(workouts.map((w) => w.performedAt));
  const logs: DrinkLog[] = [];
  const log = (drink: Drink, date: string) => logs.push(logFrom(drink, drink.servingMl, date, random.uuid));

  for (const date of days(today)) {
    if (date === today) {
      log(water, date);
      log(coffee, date);
      continue;
    }
    for (let i = random.int(2, 3); i > 0; i--) log(water, date);
    for (let i = random.int(1, 2); i > 0; i--) log(coffee, date);
    if (trained.has(date)) log(shake, date);
    if (random.chance(3 / 7)) log(flatWhite, date);
  }
  return logs;
}

export function demoSupplements({ today, random }: StoryContext): Supplement[] {
  const startedOn = firstDay(today);
  const entry = (time: string, meal: PlanEntry["meal"]): PlanEntry => ({
    id: random.uuid(),
    time,
    meal,
    days: [...EVERY_DAY],
  });
  return [
    { id: random.uuid(), name: "Creatine", dose: "5 g", startedOn, plan: [entry("08:00", "with")] },
    { id: random.uuid(), name: "Vitamin D3", dose: "1 capsule", startedOn, plan: [entry("08:00", "with")] },
    { id: random.uuid(), name: "Omega-3", dose: "2 capsules", startedOn, plan: [entry("19:00", "with")] },
    {
      id: random.uuid(),
      name: "Magnesium",
      dose: "1 capsule",
      startedOn,
      plan: [withInterval(entry("21:00", "any"), { everyDays: 2, startsOn: startedOn })],
    },
  ];
}

/** "HH:MM" moved by some minutes, kept inside the day. */
function shift(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number) as [number, number];
  const total = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + minutes));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function demoSupplementLogs(
  { today, random }: StoryContext,
  supplements: Supplement[],
  nowTime: string,
): SupplementLog[] {
  const logs: SupplementLog[] = [];
  for (const date of days(today)) {
    for (const s of supplements) {
      for (const e of s.plan) {
        if (!isDue(e, date)) continue;
        const taken = date === today ? e.time <= nowTime : random.chance(0.9);
        if (!taken) continue;
        logs.push({
          id: random.uuid(),
          takenOn: date,
          supplementId: s.id,
          entryId: e.id,
          name: s.name,
          takenAt: shift(e.time, random.int(-20, 20)),
        });
      }
    }
  }
  return logs;
}
