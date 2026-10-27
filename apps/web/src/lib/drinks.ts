import { type Nutrients, portionNutrients, sumNutrients } from "@shapeshift/core";
import { type Food, fold } from "./foods.js";
import { addDays } from "./nutrition.js";
import type { Drink, DrinkLog, Profile } from "../storage/types.js";

/**
 * The arithmetic of drinking: volumes, caffeine and the statistics, as pure
 * functions over logs, the way `nutrition.ts` is over meals.
 */

const n = (kcal: number, proteinG: number, carbsG: number, fatG: number, fiberG = 0): Nutrients => ({
  kcal,
  proteinG,
  carbsG,
  fatG,
  fiberG,
});

/**
 * Drinks offered to everyone, with typical values for a plain version.
 *
 * Caffeine follows the examples in EFSA's caffeine opinion: 90 mg in 200 ml of
 * filter coffee, 80 mg in a 60 ml espresso, 50 mg in 220 ml of tea, 40 mg in a
 * 355 ml can of cola and 80 mg in 250 ml of energy drink.
 * https://doi.org/10.2903/j.efsa.2015.4102
 *
 * Ids are short keys rather than uuids, so a log can point at a preset without
 * the preset being stored anywhere.
 */
export const PRESET_DRINKS: readonly Drink[] = [
  { id: "water", name: "Water", servingMl: 250, per100ml: n(0, 0, 0, 0) },
  { id: "coffee", name: "Coffee", servingMl: 200, per100ml: n(1, 0.1, 0, 0), caffeineMgPer100ml: 45 },
  { id: "espresso", name: "Espresso", servingMl: 60, per100ml: n(9, 0.1, 1.7, 0.2), caffeineMgPer100ml: 133 },
  { id: "tea", name: "Tea", servingMl: 220, per100ml: n(1, 0, 0.3, 0), caffeineMgPer100ml: 23 },
  // One 30 g scoop of whey in 300 ml of water.
  { id: "protein-shake", name: "Protein shake", servingMl: 330, per100ml: n(36, 7.3, 0.6, 0.6) },
  { id: "milk", name: "Milk, 1.5% fat", servingMl: 250, per100ml: n(47, 3.4, 4.8, 1.5) },
  { id: "orange-juice", name: "Orange juice", servingMl: 200, per100ml: n(45, 0.7, 10.4, 0.2, 0.2) },
  { id: "cola", name: "Cola", servingMl: 330, per100ml: n(42, 0, 10.6, 0), caffeineMgPer100ml: 11 },
  { id: "diet-cola", name: "Diet cola", servingMl: 330, per100ml: n(0, 0, 0, 0), caffeineMgPer100ml: 11 },
  { id: "energy-drink", name: "Energy drink", servingMl: 250, per100ml: n(45, 0, 11, 0), caffeineMgPer100ml: 32 },
];

export function isPreset(drink: Pick<Drink, "id">): boolean {
  return PRESET_DRINKS.some((p) => p.id === drink.id);
}

/**
 * A drink from a product's label, ready to check and save.
 *
 * OFF keeps a liquid's values per 100 ml in its per-100 g fields, so they carry
 * straight over. Without a serving in ml, a weighed serving stands in for one --
 * a drink weighs about what it measures -- and failing that, a glass.
 */
export function drinkFromProduct(food: Food, newId: () => string): Drink {
  const serving = food.servingMl ?? food.servingGrams;
  const drink: Drink = {
    id: newId(),
    name: food.name.slice(0, 80),
    code: food.code,
    servingMl: serving !== undefined && serving > 0 && serving <= 5000 ? serving : 250,
    per100ml: { ...food.per100g },
  };
  if (food.brand !== undefined) drink.brand = food.brand;
  if (food.caffeineMgPer100 !== undefined && food.caffeineMgPer100 > 0) drink.caffeineMgPer100ml = food.caffeineMgPer100;
  return drink;
}

/** A saved drink with this barcode, so scanning a can twice doesn't save it twice. */
export function drinkWithCode(drinks: Drink[], code: string): Drink | undefined {
  return drinks.find((d) => d.code === code);
}

/** Saved and preset drinks whose name or brand has every word typed. */
export function findDrinks(drinks: readonly Drink[], query: string): Drink[] {
  const terms = fold(query).split(/[^a-z0-9]+/).filter(Boolean);
  if (terms.length === 0) return [];
  return drinks.filter((d) => {
    const words = fold(`${d.name} ${d.brand ?? ""}`).split(/[^a-z0-9]+/);
    return terms.every((t) => words.some((w) => w.startsWith(t)));
  });
}

/** A log of this drink, its composition copied in. */
export function logFrom(drink: Drink, ml: number, drunkOn: string, newId: () => string): DrinkLog {
  const log: DrinkLog = { id: newId(), drunkOn, drinkId: drink.id, name: drink.name, ml, per100ml: { ...drink.per100ml } };
  if (drink.caffeineMgPer100ml !== undefined) log.caffeineMgPer100ml = drink.caffeineMgPer100ml;
  return log;
}

export function logNutrients(log: Pick<DrinkLog, "ml" | "per100ml">): Nutrients {
  // Labels state liquids per 100 ml, so scaling by millilitres is exact.
  return portionNutrients(log.per100ml, log.ml);
}

export function logCaffeine(log: Pick<DrinkLog, "ml" | "caffeineMgPer100ml">): number {
  return ((log.caffeineMgPer100ml ?? 0) * log.ml) / 100;
}

export function dayDrinks(logs: DrinkLog[], date: string): DrinkLog[] {
  return logs.filter((l) => l.drunkOn === date);
}

/** What a day's drinks added to its eating -- a protein shake's protein included. */
export function dayDrinkNutrients(logs: DrinkLog[], date: string): Nutrients {
  return sumNutrients(dayDrinks(logs, date).map(logNutrients));
}

export interface DrinkDay {
  date: string;
  ml: number;
  kcal: number;
  caffeineMg: number;
  /** How many drinks were logged, so an empty day can be told from an unlogged one. */
  count: number;
}

export function drinkDay(logs: DrinkLog[], date: string): DrinkDay {
  const day: DrinkDay = { date, ml: 0, kcal: 0, caffeineMg: 0, count: 0 };
  for (const log of dayDrinks(logs, date)) {
    day.ml += log.ml;
    day.kcal += logNutrients(log).kcal;
    day.caffeineMg += logCaffeine(log);
    day.count += 1;
  }
  return day;
}

/** The last `days` days up to and including `end`, oldest first. */
export function drinkDays(logs: DrinkLog[], end: string, days: number): DrinkDay[] {
  const out: DrinkDay[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(drinkDay(logs, addDays(end, -i)));
  return out;
}

export interface DrinkSummary {
  /** Days with anything logged. Averages are over these alone. */
  loggedDays: number;
  avgMl: number;
  avgKcal: number;
  avgCaffeineMg: number;
  daysAtGoal: number;
  /** Days at goal in a row, ending today -- or yesterday, while today is still going. */
  streak: number;
}

/**
 * Averages over the days something was logged, not every day in the range: a
 * week someone started logging on Friday would otherwise read as five days of
 * drinking nothing.
 */
export function summarise(days: DrinkDay[], goalMl: number): DrinkSummary {
  const logged = days.filter((d) => d.count > 0);
  const avg = (pick: (d: DrinkDay) => number) =>
    logged.length === 0 ? 0 : logged.reduce((sum, d) => sum + pick(d), 0) / logged.length;
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i]!.ml >= goalMl) streak++;
    else if (i < days.length - 1 || streak > 0) break;
  }
  return {
    loggedDays: logged.length,
    avgMl: avg((d) => d.ml),
    avgKcal: avg((d) => d.kcal),
    avgCaffeineMg: avg((d) => d.caffeineMg),
    daysAtGoal: days.filter((d) => d.ml >= goalMl).length,
    streak,
  };
}

export interface DrinkShare {
  /** The drink it came from, or its name for a drink that is gone. */
  key: string;
  name: string;
  ml: number;
  count: number;
}

/** What was drunk between two dates inclusive, most by volume first. */
export function breakdown(logs: DrinkLog[], from: string, to: string): DrinkShare[] {
  const byKey = new Map<string, DrinkShare>();
  for (const log of logs) {
    if (log.drunkOn < from || log.drunkOn > to) continue;
    const key = log.drinkId ?? `name:${log.name}`;
    const share = byKey.get(key) ?? { key, name: log.name, ml: 0, count: 0 };
    share.ml += log.ml;
    share.count += 1;
    // Logs arrive oldest first, so the newest name wins -- a renamed drink shows its new name.
    share.name = log.name;
    byKey.set(key, share);
  }
  // Two entries that read the same are one drink to whoever is looking.
  const byName = new Map<string, DrinkShare>();
  for (const share of byKey.values()) {
    const same = byName.get(share.name.toLowerCase());
    if (same === undefined) byName.set(share.name.toLowerCase(), share);
    else byName.set(share.name.toLowerCase(), { ...same, ml: same.ml + share.ml, count: same.count + share.count });
  }
  return [...byName.values()].sort((a, b) => b.ml - a.ml);
}

/**
 * Every drink on offer, the ones drunk most in the last 30 days first. Saved
 * drinks come before presets when neither has been drunk lately.
 */
export function shortlist(saved: Drink[], logs: DrinkLog[], today: string): Drink[] {
  const since = addDays(today, -29);
  const uses = new Map<string, number>();
  for (const log of logs) {
    if (log.drinkId === undefined || log.drunkOn < since || log.drunkOn > today) continue;
    uses.set(log.drinkId, (uses.get(log.drinkId) ?? 0) + 1);
  }
  const all = [...saved, ...PRESET_DRINKS];
  return all
    .map((drink, order) => ({ drink, order, used: uses.get(drink.id) ?? 0 }))
    .sort((a, b) => b.used - a.used || a.order - b.order)
    .map((d) => d.drink);
}

/**
 * EFSA's adequate intake of water, from drinks and food together: 2.0 L a day
 * for women and 2.5 L for men, 300 ml more in pregnancy and 700 ml more while
 * breastfeeding. For temperate weather and moderate activity.
 * https://doi.org/10.2903/j.efsa.2010.1459
 */
export function waterReferenceMl(profile: Pick<Profile, "sex" | "femaleStage">): number {
  if (profile.sex === "male") return 2500;
  if (profile.femaleStage === "pregnant") return 2300;
  if (profile.femaleStage === "breastfeeding") return 2700;
  return 2000;
}

/** The share of water assumed to come from food, leaving the rest to drinks. */
export const WATER_FROM_FOOD = 0.2;

/** What drinks should cover of the reference, rounded to a glass-friendly 50 ml. */
export function drinkGoalMl(profile: Pick<Profile, "sex" | "femaleStage">): number {
  return Math.round((waterReferenceMl(profile) * (1 - WATER_FROM_FOOD)) / 50) * 50;
}

/**
 * EFSA's level of no safety concern for healthy adults: 400 mg of caffeine a
 * day, and 200 mg in pregnancy and while breastfeeding.
 */
export function caffeineLimitMg(profile: Pick<Profile, "femaleStage">): number {
  return profile.femaleStage === "pregnant" || profile.femaleStage === "breastfeeding" ? 200 : 400;
}

/** "1.85 L" from a litre up, "330 ml" below it. */
export function volume(ml: number): string {
  if (ml >= 1000) return `${(Math.round(ml / 10) / 100).toLocaleString("en-GB")} L`;
  return `${Math.round(ml)} ml`;
}
