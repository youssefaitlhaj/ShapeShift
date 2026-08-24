import { CalculationError } from "./errors.js";
import type { Goal } from "./types.js";
import { assertPositive } from "./validate.js";

/** Atwater energy densities, kcal per gram. */
export const KCAL_PER_GRAM = Object.freeze({ protein: 4, carbs: 4, fat: 9 });

/**
 * Protein recommendations from the ISSN Position Stand on protein and exercise.
 *
 *   sedentary baseline (RDA) : 0.8 g/kg bodyweight
 *   building or maintaining  : 1.4-2.0 g/kg bodyweight
 *   cutting (in a deficit)   : 2.3-3.1 g/kg LEAN mass
 *
 * @see https://www.tandfonline.com/doi/full/10.1186/s12970-017-0177-8
 */
const RDA_PER_KG = 0.8;
const TRAINING_PER_KG = { min: 1.4, max: 2.0 } as const;
/** Per kg of LEAN mass, not bodyweight -- see `calculateProteinTarget`. */
const CUTTING_PER_KG_LEAN = { min: 2.3, max: 3.1 } as const;

export interface ProteinTargetInput {
  goal: Goal;
  weightKg: number;
  /** Enables the higher cutting range. Named for lean mass to make misuse hard. */
  leanMassKg?: number;
}

export interface ProteinTarget {
  minGrams: number;
  maxGrams: number;
  /** Which body mass the range was applied to. Surfaced in the UI. */
  basis: "bodyweight" | "lean_mass";
}

/**
 * Returns a protein *range*, never a single number -- the underlying evidence is a
 * range, and collapsing it to one figure would invent a precision the science does
 * not have.
 *
 * The cutting recommendation is per kg of LEAN mass. This trips up most
 * calculators: applying 2.3-3.1 to bodyweight instead overshoots badly for anyone
 * carrying meaningful fat. When lean mass is unknown we deliberately fall back to
 * the conservative bodyweight range rather than guessing.
 */
export function calculateProteinTarget({
  goal,
  weightKg,
  leanMassKg,
}: ProteinTargetInput): ProteinTarget {
  assertPositive(weightKg, "weightKg");

  if (leanMassKg !== undefined) {
    assertPositive(leanMassKg, "leanMassKg");
    if (leanMassKg > weightKg) {
      throw new CalculationError(
        `leanMassKg (${leanMassKg}) cannot exceed total weightKg (${weightKg})`,
        "leanMassKg",
      );
    }
  }

  if (goal === "sedentary") {
    const grams = weightKg * RDA_PER_KG;
    return { minGrams: grams, maxGrams: grams, basis: "bodyweight" };
  }

  if (goal === "cut" && leanMassKg !== undefined) {
    return {
      minGrams: leanMassKg * CUTTING_PER_KG_LEAN.min,
      maxGrams: leanMassKg * CUTTING_PER_KG_LEAN.max,
      basis: "lean_mass",
    };
  }

  return {
    minGrams: weightKg * TRAINING_PER_KG.min,
    maxGrams: weightKg * TRAINING_PER_KG.max,
    basis: "bodyweight",
  };
}

/** Dietary guideline range for fat as a share of total energy. */
const FAT_PERCENT_MIN = 20;
const FAT_PERCENT_MAX = 35;
const FAT_PERCENT_DEFAULT = 25;

export interface MacroTargetInput {
  calories: number;
  proteinGrams: number;
  /** Share of total calories from fat, 20-35%. Defaults to 25%. */
  fatPercent?: number;
}

export interface MacroTargets {
  proteinGrams: number;
  fatGrams: number;
  carbGrams: number;
}

/**
 * Splits a calorie target into grams of protein, fat and carbohydrate.
 *
 * Protein is fixed first (it is the target we actually care about), fat takes a
 * percentage of total energy, and carbohydrate absorbs the remainder. That
 * ordering is why the three always sum back to the calorie target exactly.
 */
export function calculateMacroTargets({
  calories,
  proteinGrams,
  fatPercent = FAT_PERCENT_DEFAULT,
}: MacroTargetInput): MacroTargets {
  assertPositive(calories, "calories");
  assertPositive(proteinGrams, "proteinGrams");

  if (fatPercent < FAT_PERCENT_MIN || fatPercent > FAT_PERCENT_MAX) {
    throw new CalculationError(
      `fatPercent must be between ${FAT_PERCENT_MIN} and ${FAT_PERCENT_MAX}, received ${fatPercent}`,
      "fatPercent",
    );
  }

  const fatKcal = calories * (fatPercent / 100);
  const proteinKcal = proteinGrams * KCAL_PER_GRAM.protein;
  const carbKcal = calories - proteinKcal - fatKcal;

  if (carbKcal < 0) {
    throw new CalculationError(
      `Protein and fat together exceed the ${calories} kcal target; raise calories or lower protein`,
      "proteinGrams",
    );
  }

  return {
    proteinGrams,
    fatGrams: fatKcal / KCAL_PER_GRAM.fat,
    carbGrams: carbKcal / KCAL_PER_GRAM.carbs,
  };
}
