import { type Nutrients, portionNutrients, scaleFactorToTarget, sumNutrients } from "@shapeshift/core";
import type { Food } from "./foods.js";
import type { Meal, MealItem, MealSlot } from "../storage/types.js";

/**
 * Sample days of eating, one set per goal.
 *
 * Every food is a BLS 4.0 entry referenced by its code, at a raw or as-sold
 * weight, so each day's calories and macros are computed from the national food
 * table rather than typed in -- the same rule as every other number here. The
 * days themselves are composed for this app, not copied from a published menu:
 * protein is spread across the day's meals per the ISSN position stand on
 * protein timing (roughly 20-40 g a meal), and plates follow the German
 * Nutrition Society's guidance -- vegetables at every main meal, wholegrains,
 * pulses, plant oils.
 *
 * Every day is halal: no pork, no alcohol, no gelatine. Meat is listed by cut;
 * buy it from a halal butcher. Vegan days also count as vegetarian.
 *
 * Days are scaled to your calorie target by one factor across every portion
 * (see `scaleFactorToTarget`), which keeps each day's macro proportions as
 * written.
 */

export type DietGoal = "cut" | "maintain" | "bulk";
export type DietTag = "halal" | "vegetarian" | "vegan";

export const DIET_GOAL_LABEL: Record<DietGoal, string> = {
  cut: "Cut",
  maintain: "Maintain",
  bulk: "Bulk",
};

export const DIET_TAG_LABEL: Record<DietTag, string> = {
  halal: "Halal",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
};

export const DIET_SOURCES = [
  {
    label: "ISSN position stand: protein and exercise (2017)",
    url: "https://www.tandfonline.com/doi/full/10.1186/s12970-017-0177-8",
  },
  {
    label: "DGE: Gut essen und trinken — die DGE-Empfehlungen (2024)",
    url: "https://www.dge.de/gesunde-ernaehrung/gut-essen-und-trinken/dge-empfehlungen/",
  },
] as const;

export interface DietItem {
  /** BLS 4.0 code. */
  code: string;
  grams: number;
  /** For foods counted rather than weighed: eggs. Portions round to whole pieces. */
  piece?: { grams: number; label: string };
}

export interface DietMeal {
  slot: MealSlot;
  name: string;
  items: DietItem[];
}

export interface DietDay {
  id: string;
  goal: DietGoal;
  name: string;
  summary: string;
  tags: DietTag[];
  meals: DietMeal[];
}

/** Edible part of a size-M hen's egg (53-63 g in the shell). */
const EGG = { grams: 55, label: "egg" } as const;

const egg = (n: number): DietItem => ({ code: "E111100", grams: n * EGG.grams, piece: EGG });
const i = (code: string, grams: number): DietItem => ({ code, grams });

const HALAL: DietTag[] = ["halal"];
const VEGETARIAN: DietTag[] = ["halal", "vegetarian"];
const VEGAN: DietTag[] = ["halal", "vegetarian", "vegan"];

export const DIET_DAYS: readonly DietDay[] = [
  // ---- Cut: high protein, high volume, lean sources --------------------------
  {
    id: "cut-chicken-cod",
    goal: "cut",
    name: "Chicken & cod",
    summary: "Lean poultry and white fish, skyr at both ends of the day, plenty of vegetables for volume.",
    tags: HALAL,
    meals: [
      { slot: "breakfast", name: "Skyr with blueberries and oats", items: [i("M710100", 250), i("F304100", 100), i("C133000", 40)] },
      { slot: "lunch", name: "Chicken, rice and broccoli", items: [i("V416100", 180), i("C352000", 60), i("G312100", 200), i("Q120000", 8)] },
      { slot: "snack", name: "Cottage cheese and an apple", items: [i("M711100", 200), i("F110100", 150)] },
      {
        slot: "dinner",
        name: "Cod with potatoes and pepper salad",
        items: [i("T204100", 200), i("K110100", 250), i("G543100", 150), i("G520100", 150), i("Q120000", 8)],
      },
    ],
  },
  {
    id: "cut-eggs-lentils",
    goal: "cut",
    name: "Eggs, lentils & quark",
    summary: "Vegetarian protein from eggs, dairy and red lentils, with rye bread and potatoes for carbohydrate.",
    tags: VEGETARIAN,
    meals: [
      { slot: "breakfast", name: "Eggs on rye with tomato", items: [egg(3), i("B121000", 70), i("G561100", 100)] },
      {
        slot: "lunch",
        name: "Red lentil and bulgur bowl with spinach",
        items: [i("H730000", 70), i("C119100", 40), i("G211100", 100), i("M710100", 150), i("Q120000", 8)],
      },
      { slot: "snack", name: "Quark with strawberries", items: [i("M713100", 250), i("F301100", 150)] },
      { slot: "dinner", name: "Cottage cheese, potatoes and courgette", items: [i("M711100", 200), i("K110100", 250), i("G582100", 200), i("Q120000", 8)] },
    ],
  },
  {
    id: "cut-tofu-soy",
    goal: "cut",
    name: "Tofu & soy",
    summary: "Plant-based and still high in protein: tofu, soy yoghurt and soy mince carry the day.",
    tags: VEGAN,
    meals: [
      {
        slot: "breakfast",
        name: "Soy yoghurt with oats, blueberries and flax",
        items: [i("H844000", 300), i("C133000", 50), i("F304100", 100), i("H410400", 10)],
      },
      { slot: "lunch", name: "Tofu, rice and broccoli", items: [i("H861000", 250), i("C352000", 60), i("G312100", 200), i("Q230000", 8)] },
      { slot: "snack", name: "Apple and pumpkin seeds", items: [i("F110100", 150), i("H310100", 15)] },
      {
        slot: "dinner",
        name: "Soy bolognese with wholemeal pasta",
        items: [i("H765000", 70), i("E510000", 50), i("G561100", 200), i("G480100", 80), i("Q120000", 6)],
      },
    ],
  },

  // ---- Maintain ---------------------------------------------------------------
  {
    id: "maintain-chicken-beef",
    goal: "maintain",
    name: "Couscous & beef",
    summary: "Porridge, a chickpea couscous with chicken, and lean beef with sweet potato.",
    tags: HALAL,
    meals: [
      {
        slot: "breakfast",
        name: "Porridge with banana and almonds",
        items: [i("C133000", 70), i("M113200", 250), i("F503100", 120), i("H210100", 15)],
      },
      {
        slot: "lunch",
        name: "Chicken couscous with chickpeas",
        items: [i("V416100", 170), i("C119200", 80), i("H720902", 100), i("G543100", 100), i("G620100", 100), i("Q120000", 10)],
      },
      { slot: "snack", name: "Skyr with dates", items: [i("M710100", 200), i("F504400", 30)] },
      { slot: "dinner", name: "Beef rump, sweet potato and broccoli", items: [i("U284100", 170), i("K420100", 300), i("G312100", 200), i("Q120000", 10)] },
    ],
  },
  {
    id: "maintain-eggs-feta",
    goal: "maintain",
    name: "Eggs, lentils & feta",
    summary: "Eggs and feta on rye, a lentil rice bowl, and wholemeal pasta with cottage cheese.",
    tags: VEGETARIAN,
    meals: [
      { slot: "breakfast", name: "Eggs on rye with feta and tomato", items: [egg(3), i("B121000", 100), i("M012200", 30), i("G561100", 100)] },
      {
        slot: "lunch",
        name: "Red lentils, rice and spinach with yoghurt",
        items: [i("H730000", 80), i("C352000", 70), i("G211100", 100), i("M141300", 150), i("Q120000", 10)],
      },
      { slot: "snack", name: "Skyr, blueberries and walnuts", items: [i("M710100", 200), i("F304100", 100), i("H120100", 20)] },
      {
        slot: "dinner",
        name: "Wholemeal pasta with cottage cheese and vegetables",
        items: [i("E510000", 100), i("M711300", 200), i("G582100", 150), i("G561100", 150), i("Q120000", 10)],
      },
    ],
  },
  {
    id: "maintain-chickpea-tofu",
    goal: "maintain",
    name: "Chickpeas & tofu",
    summary: "Peanut porridge, a chickpea couscous with tahini, and tofu with rice.",
    tags: VEGAN,
    meals: [
      {
        slot: "breakfast",
        name: "Porridge with soy drink, banana and peanut butter",
        items: [i("C133000", 80), i("H841100", 300), i("F503100", 120), i("H110800", 20)],
      },
      {
        slot: "lunch",
        name: "Chickpea couscous with tahini",
        items: [i("H720902", 200), i("C119200", 80), i("G543100", 150), i("G520100", 100), i("Q901000", 15), i("Q120000", 8)],
      },
      { slot: "snack", name: "Soy yoghurt, strawberries and pumpkin seeds", items: [i("H844000", 200), i("F301100", 150), i("H310100", 20)] },
      { slot: "dinner", name: "Tofu, rice and broccoli", items: [i("H861000", 200), i("C352000", 80), i("G312100", 200), i("Q230000", 10)] },
    ],
  },

  // ---- Bulk: a surplus from more of everything, plus a second snack --------------
  {
    id: "bulk-chicken-salmon",
    goal: "bulk",
    name: "Chicken & salmon",
    summary: "Five meals: big porridge, chicken and rice, eggs on rye with avocado, salmon with potatoes, skyr.",
    tags: HALAL,
    meals: [
      {
        slot: "breakfast",
        name: "Porridge with banana and peanut butter",
        items: [i("C133000", 100), i("M113200", 350), i("F503100", 120), i("H110800", 25)],
      },
      { slot: "lunch", name: "Chicken, rice and broccoli", items: [i("V416100", 200), i("C352000", 120), i("G312100", 150), i("Q120000", 12)] },
      { slot: "snack", name: "Eggs on rye with avocado", items: [egg(2), i("B121000", 100), i("F502100", 70)] },
      { slot: "dinner", name: "Salmon, potatoes and courgette", items: [i("T410100", 180), i("K110100", 400), i("G582100", 150), i("Q120000", 10)] },
      { slot: "snack", name: "Skyr with dates and walnuts", items: [i("M710100", 250), i("F504400", 40), i("H120100", 20)] },
    ],
  },
  {
    id: "bulk-eggs-dairy",
    goal: "bulk",
    name: "Eggs, dairy & lentils",
    summary: "Vegetarian surplus: almond porridge, a four-egg lunch, quark, lentil rice and cottage cheese.",
    tags: VEGETARIAN,
    meals: [
      {
        slot: "breakfast",
        name: "Porridge with banana and almonds",
        items: [i("C133000", 100), i("M113200", 350), i("F503100", 120), i("H210100", 25)],
      },
      { slot: "lunch", name: "Eggs on rye with feta and tomato", items: [egg(4), i("B121000", 120), i("M012200", 40), i("G561100", 150), i("Q120000", 10)] },
      { slot: "snack", name: "Quark with blueberries and honey", items: [i("M713300", 250), i("F304100", 100), i("S120000", 15)] },
      {
        slot: "dinner",
        name: "Red lentils and rice with spinach and yoghurt",
        items: [i("H730000", 100), i("C352000", 120), i("G211100", 100), i("M141300", 150), i("Q120000", 12)],
      },
      { slot: "snack", name: "Cottage cheese with a roll", items: [i("M711300", 200), i("B511000", 60)] },
    ],
  },
  {
    id: "bulk-soy-tofu",
    goal: "bulk",
    name: "Soy, tofu & hummus",
    summary: "Plant-based surplus: peanut porridge, soy bolognese, hummus on rye, tofu and rice, soy yoghurt.",
    tags: VEGAN,
    meals: [
      {
        slot: "breakfast",
        name: "Porridge with soy drink, banana and peanut butter",
        items: [i("C133000", 100), i("H841100", 350), i("F503100", 120), i("H110800", 30)],
      },
      {
        slot: "lunch",
        name: "Soy bolognese with wholemeal pasta",
        items: [i("H765000", 80), i("E510000", 120), i("G561100", 200), i("G480100", 80), i("Q120000", 12)],
      },
      { slot: "snack", name: "Hummus on rye with pepper", items: [i("B121000", 100), i("H960000", 60), i("G543100", 100)] },
      { slot: "dinner", name: "Tofu, rice and broccoli", items: [i("H861000", 250), i("C352000", 120), i("G312100", 200), i("Q230000", 12)] },
      { slot: "snack", name: "Soy yoghurt with dates and walnuts", items: [i("H844000", 250), i("F504400", 40), i("H120100", 25)] },
    ],
  },

];

/** The goal whose days fit a phase. Sedentary eats at maintenance. */
export function dietGoalFor(goal: string): DietGoal {
  return goal === "cut" || goal === "bulk" ? goal : "maintain";
}

export function filterDays(days: readonly DietDay[], goal: DietGoal | "", tags: DietTag[]): DietDay[] {
  return days.filter((d) => (goal === "" || d.goal === goal) && tags.every((t) => d.tags.includes(t)));
}

/**
 * A portion rounded to what a kitchen measures: whole eggs, a gram for oil and
 * seeds, 5 g up to 100 g, 10 g beyond. Never rounded to nothing.
 */
export function roundPortion(grams: number, piece?: DietItem["piece"]): number {
  if (piece !== undefined) return Math.max(1, Math.round(grams / piece.grams)) * piece.grams;
  const step = grams < 30 ? 1 : grams < 100 ? 5 : 10;
  return Math.max(step, Math.round(grams / step) * step);
}

export interface ScaledItem {
  food: Food;
  grams: number;
  /** "3 eggs", for counted foods. */
  count?: string;
  nutrients: Nutrients;
}

export interface ScaledMeal {
  slot: MealSlot;
  name: string;
  items: ScaledItem[];
  nutrients: Nutrients;
}

export interface ScaledDay {
  day: DietDay;
  factor: number;
  meals: ScaledMeal[];
  nutrients: Nutrients;
}

/**
 * A day at a calorie target, or at its own size when no target is given.
 * Totals are summed from the rounded portions, so what is shown is what you'd
 * eat -- not the unrounded ideal.
 */
export function scaleDay(day: DietDay, foods: ReadonlyMap<string, Food>, targetKcal?: number): ScaledDay {
  const at = (factor: number) =>
    day.meals.map((meal) => {
      const items = meal.items.map((item) => {
        const food = foods.get(item.code);
        if (food === undefined) throw new Error(`BLS food ${item.code} is missing from the food table.`);
        const grams = roundPortion(item.grams * factor, item.piece);
        const scaled: ScaledItem = { food, grams, nutrients: portionNutrients(food.per100g, grams) };
        if (item.piece !== undefined) {
          const n = Math.round(grams / item.piece.grams);
          scaled.count = `${n} ${item.piece.label}${n === 1 ? "" : "s"}`;
        }
        return scaled;
      });
      return { slot: meal.slot, name: meal.name, items, nutrients: sumNutrients(items.map((x) => x.nutrients)) };
    });

  const base = sumNutrients(at(1).map((m) => m.nutrients));
  const factor = targetKcal === undefined ? 1 : scaleFactorToTarget(base.kcal, targetKcal);
  const meals = at(factor);
  return { day, factor, meals, nutrients: sumNutrients(meals.map((m) => m.nutrients)) };
}

/** A scaled meal as a log entry, ready to save. */
export function mealFromScaled(
  meal: ScaledMeal,
  eatenOn: string,
  newId: () => string,
): Meal {
  const items: MealItem[] = meal.items.map(({ food, grams }) => ({
    id: newId(),
    name: food.name,
    source: "bls",
    code: food.code,
    grams,
    per100g: { ...food.per100g },
  }));
  return { id: newId(), eatenOn, slot: meal.slot, name: meal.name, items };
}
