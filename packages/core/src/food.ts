import { CalculationError } from "./errors.js";
import { assertFinite, assertNonNegative, assertPositive } from "./validate.js";

/**
 * What a food or a meal contains, in kcal and grams.
 *
 * Energy is taken from the source rather than recomputed from the macros. Food
 * tables and EU labels derive it with the Regulation (EU) 1169/2011 Annex XIV
 * factors, which also count fibre (2 kcal/g) and alcohol (7 kcal/g); applying
 * plain 4/4/9 to protein, carbs and fat would disagree with the label in your
 * hand for anything with fibre in it.
 *
 * @see https://eur-lex.europa.eu/eli/reg/2011/1169/oj
 */
export interface Nutrients {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  /**
   * Milligrams. Optional because not every source states it: a quick-add from a
   * menu has none, and nor does a meal logged before iron was tracked. Absent
   * means unknown, never zero.
   */
  ironMg?: number;
}

export const NO_NUTRIENTS: Readonly<Nutrients> = Object.freeze({
  kcal: 0,
  proteinG: 0,
  carbsG: 0,
  fatG: 0,
  fiberG: 0,
});

const KEYS = ["kcal", "proteinG", "carbsG", "fatG", "fiberG"] as const;

/**
 * Nutrients in a portion, from values per 100 g.
 *
 * Linear by definition: food tables and nutrition labels state composition
 * per 100 g, so 150 g holds 1.5 times as much. Nothing else is assumed.
 */
export function portionNutrients(per100g: Nutrients, grams: number): Nutrients {
  assertNonNegative(grams, "grams");
  const out = { ...NO_NUTRIENTS };
  for (const key of KEYS) {
    assertNonNegative(per100g[key], key);
    out[key] = (per100g[key] * grams) / 100;
  }
  if (per100g.ironMg !== undefined) {
    assertNonNegative(per100g.ironMg, "ironMg");
    out.ironMg = (per100g.ironMg * grams) / 100;
  }
  return out;
}

/**
 * The total of several portions -- a meal, or a day.
 *
 * Iron is summed over the parts that state it, and is present in the result
 * only if at least one did. A day's iron is therefore a floor, not a total, and
 * the screens say so; reading a missing value as zero would understate it
 * without saying anything.
 */
export function sumNutrients(parts: readonly Nutrients[]): Nutrients {
  const out: Nutrients = { ...NO_NUTRIENTS };
  for (const part of parts) {
    for (const key of KEYS) out[key] += assertFinite(part[key], key);
    if (part.ironMg !== undefined) out.ironMg = (out.ironMg ?? 0) + assertFinite(part.ironMg, "ironMg");
  }
  return out;
}

/**
 * The factor that brings a day of food to a calorie target.
 *
 * Scaling every portion by the same factor keeps the day's macro proportions
 * exactly as designed -- a high-protein day stays high-protein -- which is why
 * the sample diets are scaled this way rather than by topping up one food.
 */
export function scaleFactorToTarget(dayKcal: number, targetKcal: number): number {
  assertPositive(dayKcal, "dayKcal");
  assertPositive(targetKcal, "targetKcal");
  const factor = targetKcal / dayKcal;
  // A day built for 2,000 kcal is not a sensible template for 600 or 6,000:
  // portions that small or large stop resembling the meals they were written as.
  if (factor < 0.4 || factor > 2.5) {
    throw new CalculationError(
      `A ${Math.round(dayKcal)} kcal day can't be scaled to ${Math.round(targetKcal)} kcal sensibly`,
      "targetKcal",
    );
  }
  return factor;
}
