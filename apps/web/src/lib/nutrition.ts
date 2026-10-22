import { NO_NUTRIENTS, type Nutrients, portionNutrients, sumNutrients } from "@shapeshift/core";
import type { Food } from "./foods.js";
import type { FavoriteFood, Meal, MealItem, MealSlot } from "../storage/types.js";

/**
 * The arithmetic of a food log. Pure functions over meals, like `training.ts`
 * is over workouts, so every number on the log screens can be tested without
 * rendering one.
 */

export const SLOTS: readonly MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];

export const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snacks",
};

/** What an item contributed: derived from its portion, or as typed. */
export function itemNutrients(item: MealItem): Nutrients {
  if (item.per100g !== undefined && item.grams !== undefined) return portionNutrients(item.per100g, item.grams);
  return item.nutrients ?? NO_NUTRIENTS;
}

export function mealNutrients(meal: Pick<Meal, "items">): Nutrients {
  return sumNutrients(meal.items.map(itemNutrients));
}

export function dayMeals(meals: Meal[], date: string): Meal[] {
  return meals.filter((m) => m.eatenOn === date);
}

export function dayNutrients(meals: Meal[], date: string): Nutrients {
  return sumNutrients(dayMeals(meals, date).map(mealNutrients));
}

/** How a meal reads in a list: its own name, or what is in it. */
export function mealTitle(meal: Pick<Meal, "name" | "items">): string {
  if (meal.name !== undefined) return meal.name;
  if (meal.items.length === 0) return "Empty meal";
  const [first, ...rest] = meal.items;
  return rest.length === 0 ? first!.name : `${first!.name} + ${rest.length} more`;
}

/** A logged item from a looked-up food. */
export function itemFromFood(food: Food | FavoriteFood, grams: number, newId: () => string): MealItem {
  const item: MealItem = {
    id: newId(),
    name: food.name,
    source: food.source,
    code: food.code,
    grams,
    per100g: { ...food.per100g },
  };
  if (food.brand !== undefined) item.brand = food.brand;
  return item;
}

export function quickItem(name: string, nutrients: Nutrients, newId: () => string): MealItem {
  return { id: newId(), name, source: "quick", nutrients: { ...nutrients } };
}

/** The same items under fresh ids -- logging a saved meal again is a new meal. */
export function copyItems(items: MealItem[], newId: () => string): MealItem[] {
  return items.map((item) => ({ ...item, id: newId() }));
}

function foodKey(source: string, code: string | undefined): string {
  return `${source}:${code ?? ""}`;
}

/**
 * Foods logged lately, most recent first, each once -- the shortlist most
 * meals come from. Built from the log itself, so it needs no storage of its own
 * and is right on every device the log has synced to.
 */
export function recentFoods(meals: Meal[], limit = 12): Food[] {
  const seen = new Set<string>();
  const out: Food[] = [];
  for (let i = meals.length - 1; i >= 0 && out.length < limit; i--) {
    const items = meals[i]!.items;
    for (let j = items.length - 1; j >= 0 && out.length < limit; j--) {
      const item = items[j]!;
      if (item.source === "quick" || item.code === undefined || item.per100g === undefined) continue;
      const key = foodKey(item.source, item.code);
      if (seen.has(key)) continue;
      seen.add(key);
      const food: Food = { source: item.source, code: item.code, name: item.name, per100g: item.per100g };
      if (item.brand !== undefined) food.brand = item.brand;
      out.push(food);
    }
  }
  return out;
}

/** The portion last logged for a food, so a second bowl of oats starts at the first's weight. */
export function lastPortion(meals: Meal[], source: string, code: string): number | undefined {
  const key = foodKey(source, code);
  for (let i = meals.length - 1; i >= 0; i--) {
    const items = meals[i]!.items;
    for (let j = items.length - 1; j >= 0; j--) {
      const item = items[j]!;
      if (foodKey(item.source, item.code) === key && item.grams !== undefined) return item.grams;
    }
  }
  return undefined;
}

export function favoriteFor(favorites: FavoriteFood[], food: Pick<Food, "source" | "code">): FavoriteFood | undefined {
  return favorites.find((f) => f.source === food.source && f.code === food.code);
}

export function favoriteFrom(food: Food, newId: () => string): FavoriteFood {
  if (food.source !== "bls" && food.source !== "off") throw new Error("Only database foods can be starred.");
  const fav: FavoriteFood = { id: newId(), source: food.source, code: food.code, name: food.name, per100g: { ...food.per100g } };
  if (food.brand !== undefined) fav.brand = food.brand;
  if (food.servingGrams !== undefined) {
    fav.servingGrams = food.servingGrams;
    if (food.servingLabel !== undefined) fav.servingLabel = food.servingLabel;
  }
  return fav;
}

/**
 * Today on this device's clock.
 *
 * Not `todayIso()`, which reads the UTC date: in Germany a snack at half past
 * midnight would land on the day before. A food log is kept by the local day.
 */
export function localToday(now = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${m}-${d}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return localToday(new Date(y, m - 1, d + days));
}

/** A meal's slot from the time of day, for the "add" button that isn't in a slot. */
export function slotForHour(hour: number): MealSlot {
  if (hour < 11) return "breakfast";
  if (hour < 15) return "lunch";
  if (hour >= 17 && hour < 22) return "dinner";
  return "snack";
}

/** "1,234" style, whole kcal: nobody eats to the decimal. */
export function kcal(value: number): string {
  return Math.round(value).toLocaleString("en-GB");
}

/** Grams to one decimal under 10 g, whole above -- 2.5 g fibre, 142 g protein. */
export function grams(value: number): string {
  return value < 10 ? String(Math.round(value * 10) / 10) : String(Math.round(value));
}
