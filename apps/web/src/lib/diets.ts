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

/**
 * What a day is written as: who can eat it, and the eating patterns that are
 * about the choice of food or its timing rather than a macro ratio.
 */
export type DietTag = "halal" | "vegetarian" | "vegan" | "mediterranean" | "time-restricted";

/**
 * Diet styles defined by macronutrient ratios, per the ISSN position stand on
 * diets and body composition (Aragon et al., 2017). They are never written on a
 * day by hand: they are read off its numbers at the size it is shown, so a day
 * cannot be labelled keto while holding 60 g of carbohydrate.
 */
export type MacroStyle = "high-protein" | "low-carb" | "keto" | "low-fat";

export type DietLabel = DietTag | MacroStyle;

export const DIET_GOAL_LABEL: Record<DietGoal, string> = {
  cut: "Cut",
  maintain: "Maintain",
  bulk: "Bulk",
};

export const DIET_TAG_LABEL: Record<DietLabel, string> = {
  halal: "Halal",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  mediterranean: "Mediterranean",
  "time-restricted": "16:8 fasting",
  "high-protein": "High-protein",
  "low-carb": "Low-carb",
  keto: "Keto",
  "low-fat": "Low-fat",
};

/** What each label means, in the definition's own terms. Shown as the chip's hint. */
export const DIET_TAG_RULE: Record<DietLabel, string> = {
  halal: "No pork, alcohol or gelatine. Buy meat from a halal butcher.",
  vegetarian: "No meat or fish.",
  vegan: "No animal products.",
  mediterranean: "Olive oil as the fat; fish, pulses, vegetables, nuts (PREDIMED).",
  "time-restricted": "All eating in an 8-hour window, 16 hours fasting (ISSN: TRF).",
  "high-protein": "At least 25% of energy from protein (ISSN).",
  "low-carb": "At most 40% of energy from carbohydrate (ISSN).",
  keto: "At most ~50 g carbohydrate and ~10% of energy (ISSN).",
  "low-fat": "20–35% of energy from fat (ISSN).",
};

/** ISSN thresholds, as defined in the 2017 position stand. */
const HIGH_PROTEIN_SHARE = 0.25;
const LOW_CARB_SHARE = 0.4;
const KETO_CARB_G = 50;
const KETO_CARB_SHARE = 0.1;
const LOW_FAT_SHARE = [0.2, 0.35] as const;

/**
 * The macro styles a day of food meets. Shares use the Atwater 4/9 factors on
 * the day's protein, carbohydrate and fat, as the ISSN definitions do.
 */
export function macroStyles(n: Nutrients): MacroStyle[] {
  if (n.kcal <= 0) return [];
  const protein = (n.proteinG * 4) / n.kcal;
  const carbs = (n.carbsG * 4) / n.kcal;
  const fat = (n.fatG * 9) / n.kcal;
  const out: MacroStyle[] = [];
  if (protein >= HIGH_PROTEIN_SHARE) out.push("high-protein");
  if (carbs <= LOW_CARB_SHARE) out.push("low-carb");
  if (n.carbsG <= KETO_CARB_G && carbs <= KETO_CARB_SHARE) out.push("keto");
  if (fat >= LOW_FAT_SHARE[0] && fat <= LOW_FAT_SHARE[1]) out.push("low-fat");
  return out;
}

export const DIET_SOURCES = [
  {
    label: "ISSN position stand: diets and body composition (2017)",
    url: "https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0174-y",
  },
  {
    label: "ISSN position stand: protein and exercise (2017)",
    url: "https://www.tandfonline.com/doi/full/10.1186/s12970-017-0177-8",
  },
  {
    label: "DGE: Gut essen und trinken — die DGE-Empfehlungen (2024)",
    url: "https://www.dge.de/gesunde-ernaehrung/gut-essen-und-trinken/dge-empfehlungen/",
  },
  {
    label: "PREDIMED: Mediterranean diet and cardiovascular disease (NEJM, 2018)",
    url: "https://www.nejm.org/doi/full/10.1056/NEJMoa1800389",
  },
  {
    label: "Moro et al.: 16/8 time-restricted eating in resistance-trained men (2016)",
    url: "https://translational-medicine.biomedcentral.com/articles/10.1186/s12967-016-1044-0",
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
  /** For time-restricted days: when the eating happens, "12:00–20:00". */
  window?: string;
  meals: DietMeal[];
}

/** Edible part of a size-M hen's egg (53-63 g in the shell). */
const EGG = { grams: 55, label: "egg" } as const;

const egg = (n: number): DietItem => ({ code: "E111100", grams: n * EGG.grams, piece: EGG });
const i = (code: string, grams: number): DietItem => ({ code, grams });

const HALAL: DietTag[] = ["halal"];
const VEGETARIAN: DietTag[] = ["halal", "vegetarian"];
const VEGAN: DietTag[] = ["halal", "vegetarian", "vegan"];
const MEDITERRANEAN: DietTag[] = ["halal", "mediterranean"];
const SIXTEEN_EIGHT: DietTag[] = ["halal", "time-restricted"];
const WINDOW = "12:00–20:00";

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

  // ---- Keto: carbohydrate from vegetables, nuts and dairy only -----------------
  // Written at 20-35 g of carbohydrate so they stay under the ISSN's ~50 g even
  // scaled up for a larger target. No vegan keto: without soy-protein products
  // there is no way to reach a training protein intake at that carbohydrate.
  {
    id: "keto-cut-fish-chicken",
    goal: "cut",
    name: "Keto: chicken & salmon",
    summary: "Eggs and spinach, a chicken and avocado salad, skyr with walnuts, salmon with broccoli.",
    tags: HALAL,
    meals: [
      { slot: "breakfast", name: "Eggs with spinach", items: [egg(3), i("G211100", 100), i("Q120000", 10)] },
      {
        slot: "lunch",
        name: "Chicken, avocado and rocket salad",
        items: [i("V416100", 200), i("F502100", 100), i("G130100", 50), i("G520100", 150), i("Q120000", 10)],
      },
      { slot: "snack", name: "Skyr with walnuts", items: [i("M710100", 150), i("H120100", 20)] },
      { slot: "dinner", name: "Salmon and broccoli", items: [i("T410100", 180), i("G312100", 250), i("Q120000", 10)] },
    ],
  },
  {
    id: "keto-cut-tofu-halloumi",
    goal: "cut",
    name: "Keto: tofu & halloumi",
    summary: "Vegetarian keto: eggs, tofu with broccoli, skyr, and grilled halloumi with a tomato salad.",
    tags: VEGETARIAN,
    meals: [
      { slot: "breakfast", name: "Eggs with spinach", items: [egg(3), i("G211100", 100), i("Q120000", 8)] },
      { slot: "lunch", name: "Tofu and broccoli", items: [i("H861000", 250), i("G312100", 250), i("Q230000", 10)] },
      { slot: "snack", name: "Skyr with walnuts", items: [i("M710100", 200), i("H120100", 15)] },
      {
        slot: "dinner",
        name: "Halloumi with tomato, cucumber and rocket",
        items: [i("M524500", 100), i("G130100", 50), i("G561100", 100), i("G520100", 150), i("Q120000", 8)],
      },
    ],
  },
  {
    id: "keto-maintain-thigh-beef",
    goal: "maintain",
    name: "Keto: chicken thigh & beef",
    summary: "A mushroom and Gouda omelette, chicken thighs with cauliflower, macadamias, beef rump with aubergine.",
    tags: HALAL,
    meals: [
      { slot: "breakfast", name: "Mushroom and Gouda omelette", items: [egg(3), i("K701100", 100), i("M402500", 30), i("Q120000", 10)] },
      { slot: "lunch", name: "Chicken thighs with roast cauliflower", items: [i("V4A5100", 250), i("G311100", 250), i("Q120000", 10)] },
      { slot: "snack", name: "Macadamia nuts", items: [i("H190100", 30)] },
      {
        slot: "dinner",
        name: "Beef rump, avocado and aubergine",
        items: [i("U284100", 200), i("G130100", 50), i("F502100", 100), i("G510100", 200), i("Q120000", 15)],
      },
    ],
  },
  {
    id: "keto-maintain-tofu-halloumi",
    goal: "maintain",
    name: "Keto: tofu, quark & halloumi",
    summary: "Vegetarian keto: an omelette, tofu with cauliflower, quark and macadamias, halloumi with aubergine.",
    tags: VEGETARIAN,
    meals: [
      { slot: "breakfast", name: "Mushroom and Gouda omelette", items: [egg(3), i("K701100", 100), i("M402500", 30), i("Q120000", 10)] },
      { slot: "lunch", name: "Tofu with roast cauliflower", items: [i("H861000", 250), i("G311100", 250), i("Q230000", 12)] },
      { slot: "snack", name: "Quark with macadamias", items: [i("M713500", 150), i("H190100", 30)] },
      {
        slot: "dinner",
        name: "Halloumi, avocado and aubergine",
        items: [i("M524500", 120), i("F502100", 100), i("G510100", 200), i("Q120000", 12)],
      },
    ],
  },
  {
    id: "keto-bulk-salmon-beef",
    goal: "bulk",
    name: "Keto: salmon & beef",
    summary: "A four-egg breakfast, salmon with broccoli, macadamias and skyr, beef rump with avocado.",
    tags: HALAL,
    meals: [
      { slot: "breakfast", name: "Eggs, spinach and Gouda", items: [egg(4), i("G211100", 100), i("M402500", 40), i("Q120000", 10)] },
      { slot: "lunch", name: "Salmon and broccoli", items: [i("T410100", 250), i("G312100", 250), i("Q120000", 15)] },
      { slot: "snack", name: "Skyr with macadamias", items: [i("M710100", 150), i("H190100", 40)] },
      {
        slot: "dinner",
        name: "Beef rump, avocado and courgette",
        items: [i("U284100", 250), i("F502100", 150), i("G582100", 200), i("Q120000", 20)],
      },
    ],
  },
  {
    id: "keto-bulk-tofu-halloumi",
    goal: "bulk",
    name: "Keto: tofu, quark & halloumi",
    summary: "Vegetarian keto surplus: eggs and Gouda, a big tofu lunch, quark with macadamias, halloumi and avocado.",
    tags: VEGETARIAN,
    meals: [
      { slot: "breakfast", name: "Eggs, spinach and Gouda", items: [egg(4), i("G211100", 100), i("M402500", 40), i("Q120000", 10)] },
      { slot: "lunch", name: "Tofu and broccoli", items: [i("H861000", 300), i("G312100", 250), i("Q230000", 15)] },
      { slot: "snack", name: "Quark with macadamias", items: [i("M713500", 200), i("H190100", 40)] },
      {
        slot: "dinner",
        name: "Halloumi, avocado and courgette",
        items: [i("M524500", 150), i("F502100", 150), i("G582100", 200), i("Q120000", 15)],
      },
    ],
  },

  // ---- 16:8: the same food in an eight-hour window -----------------------------
  // The ISSN finds no body-composition advantage over eating the same amount
  // across the day; it is here for those who find skipping breakfast easier.
  {
    id: "if-cut-chicken-cod",
    goal: "cut",
    name: "16:8: chicken & cod",
    summary: "No breakfast. Chicken and rice at noon, skyr in the afternoon, cod with potatoes before eight.",
    tags: SIXTEEN_EIGHT,
    window: WINDOW,
    meals: [
      { slot: "lunch", name: "Chicken, rice and broccoli", items: [i("V416100", 200), i("C352000", 90), i("G312100", 200), i("Q120000", 8)] },
      { slot: "snack", name: "Skyr, blueberries and an apple", items: [i("M710100", 250), i("F304100", 100), i("F110100", 150)] },
      {
        slot: "dinner",
        name: "Cod with potatoes and pepper",
        items: [i("T204100", 220), i("K110100", 250), i("G543100", 150), i("Q120000", 8)],
      },
    ],
  },
  {
    id: "if-maintain-beef-salmon",
    goal: "maintain",
    name: "16:8: beef & salmon",
    summary: "No breakfast. Beef with chickpea couscous, skyr with banana and almonds, salmon with sweet potato.",
    tags: SIXTEEN_EIGHT,
    window: WINDOW,
    meals: [
      {
        slot: "lunch",
        name: "Beef with chickpea couscous",
        items: [i("U284100", 180), i("C119200", 90), i("H720902", 120), i("G543100", 150), i("Q120000", 12)],
      },
      { slot: "snack", name: "Skyr with banana and almonds", items: [i("M710100", 250), i("F503100", 120), i("H210100", 20)] },
      { slot: "dinner", name: "Salmon, sweet potato and broccoli", items: [i("T410100", 170), i("K420100", 300), i("G312100", 200), i("Q120000", 8)] },
    ],
  },
  {
    id: "if-bulk-chicken-beef",
    goal: "bulk",
    name: "16:8: chicken & beef",
    summary: "No breakfast, a big surplus in three meals: chicken and rice, porridge with peanut butter, beef with potatoes.",
    tags: SIXTEEN_EIGHT,
    window: WINDOW,
    meals: [
      { slot: "lunch", name: "Chicken, rice and broccoli", items: [i("V416100", 230), i("C352000", 130), i("G312100", 200), i("Q120000", 15)] },
      {
        slot: "snack",
        name: "Porridge with banana and peanut butter",
        items: [i("C133000", 90), i("M113200", 300), i("F503100", 120), i("H110800", 30)],
      },
      { slot: "dinner", name: "Beef rump, potatoes and courgette", items: [i("U284100", 220), i("K110100", 450), i("G582100", 200), i("Q120000", 15)] },
    ],
  },

  // ---- Mediterranean: olive oil, fish, pulses, vegetables, nuts -------------------
  {
    id: "med-cut-fish-chickpeas",
    goal: "cut",
    name: "Mediterranean: saithe & sardines",
    summary: "Yoghurt with berries, a saithe and chickpea bulgur salad, spinach with feta, sardines with grilled vegetables.",
    tags: MEDITERRANEAN,
    meals: [
      { slot: "breakfast", name: "Yoghurt, blueberries and walnuts", items: [i("M141300", 200), i("F304100", 100), i("H120100", 15)] },
      {
        slot: "lunch",
        name: "Saithe with chickpea and bulgur salad",
        items: [i("T207100", 260), i("H720902", 120), i("C119100", 50), i("G561100", 150), i("G520100", 150), i("Q120000", 10)],
      },
      { slot: "snack", name: "Spinach with feta and an apple", items: [i("G211100", 50), i("M012200", 30), i("F110100", 150)] },
      {
        slot: "dinner",
        name: "Sardines, courgette and aubergine",
        items: [i("T105100", 200), i("G582100", 200), i("G510100", 150), i("Q120000", 8)],
      },
    ],
  },
  {
    id: "med-maintain-lentils-salmon",
    goal: "maintain",
    name: "Mediterranean: lentils & salmon",
    summary: "Yoghurt and oats, a red-lentil bulgur salad with feta, dates and almonds, salmon with potatoes.",
    tags: MEDITERRANEAN,
    meals: [
      {
        slot: "breakfast",
        name: "Yoghurt with oats, blueberries and walnuts",
        items: [i("M141300", 200), i("C133000", 50), i("F304100", 100), i("H120100", 20)],
      },
      {
        slot: "lunch",
        name: "Red lentil and bulgur salad with feta",
        items: [i("H730000", 80), i("C119100", 60), i("G561100", 150), i("G520100", 100), i("M012200", 40), i("Q120000", 15)],
      },
      { slot: "snack", name: "Dates and almonds", items: [i("F504400", 30), i("H210100", 15)] },
      { slot: "dinner", name: "Salmon, potatoes and broccoli", items: [i("T410100", 170), i("K110100", 250), i("G312100", 200), i("Q120000", 12)] },
    ],
  },
  {
    id: "med-bulk-chicken-mackerel",
    goal: "bulk",
    name: "Mediterranean: chicken & mackerel",
    summary: "Yoghurt with oats and banana, chicken couscous with chickpeas, hummus on rye, mackerel with potatoes.",
    tags: MEDITERRANEAN,
    meals: [
      {
        slot: "breakfast",
        name: "Yoghurt with oats, banana and walnuts",
        items: [i("M141300", 250), i("C133000", 80), i("F503100", 120), i("H120100", 25)],
      },
      {
        slot: "lunch",
        name: "Chicken couscous with chickpeas",
        items: [i("V416100", 200), i("C119200", 120), i("H720902", 150), i("G543100", 150), i("Q120000", 20)],
      },
      { slot: "snack", name: "Hummus on rye", items: [i("B121000", 80), i("H960000", 50)] },
      {
        slot: "dinner",
        name: "Mackerel, potatoes and aubergine",
        items: [i("T107100", 200), i("K110100", 400), i("G510100", 150), i("Q120000", 15)],
      },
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
