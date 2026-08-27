import {
  type BmiCategory,
  type BmrEquation,
  type FfmiCategory,
  type MacroTargets,
  type ProteinTarget,
  type WaistToHeightCategory,
  calculateAgeYears,
  calculateBmi,
  calculateBodyFatNavy,
  calculateCalorieTarget,
  calculateFatMass,
  calculateFfmi,
  calculateLeanBodyMass,
  calculateMacroTargets,
  calculateNormalizedFfmi,
  calculateProteinTarget,
  calculateTdee,
  classifyBmi,
  classifyFfmi,
  classifyWaistToHeight,
  selectBmr,
  waistToHeightRatio,
  waistToHipRatio,
} from "@shapeshift/core";
import type { Entry, Phase, ReadyProfile } from "../storage/types.js";

/**
 * Everything the app can compute from one entry, in one object.
 *
 * Composition lives here so no screen ever calls the engine directly and no two
 * screens can disagree about what a number is. Fields are undefined when the
 * entry lacks the measurements they need -- `missing` says what to add.
 *
 * The phase supplies goal and activity level, so every entry is derived against
 * the phase it was logged in. A bulk entry keeps its bulk targets forever
 * instead of being retroactively reinterpreted when you switch to cutting --
 * the same reasoning that has age recalculated per entry rather than stored.
 */
export interface Derived {
  ageYears: number;
  bmi: number;
  bmiCategory: BmiCategory;

  bodyFatPercent?: number;
  leanMassKg?: number;
  fatMassKg?: number;
  ffmi?: number;
  normalizedFfmi?: number;
  ffmiCategory?: FfmiCategory;

  waistToHeight?: number;
  waistToHeightCategory?: WaistToHeightCategory;
  waistToHip?: number;

  bmrKcal: number;
  bmrEquation: BmrEquation;
  tdeeKcal: number;
  calorieTargetKcal: number;
  protein: ProteinTarget;
  macros: MacroTargets;

  /** Human-readable list of what to measure to unlock more. */
  missing: string[];
  /** Set when measurements were present but the equation rejected them. */
  bodyFatError?: string;
}

// Takes ReadyProfile, not Profile: every equation here needs a height, and the
// app has already established one before any screen calls this.
export function derive(profile: ReadyProfile, phase: Phase, entry: Entry): Derived {
  const ageYears = calculateAgeYears(new Date(profile.birthDate), new Date(entry.recordedAt));
  const bmi = calculateBmi({ weightKg: entry.weightKg, heightCm: profile.heightCm });

  const missing: string[] = [];
  let bodyFatPercent: number | undefined;
  let bodyFatError: string | undefined;

  const needsHip = profile.sex === "female";
  const hasNavyInputs =
    entry.neckCm !== undefined &&
    entry.waistCm !== undefined &&
    (!needsHip || entry.hipCm !== undefined);

  if (hasNavyInputs) {
    try {
      bodyFatPercent = calculateBodyFatNavy({
        sex: profile.sex,
        heightCm: profile.heightCm,
        neckCm: entry.neckCm!,
        waistCm: entry.waistCm!,
        ...(entry.hipCm !== undefined ? { hipCm: entry.hipCm } : {}),
      });
    } catch (error) {
      // The engine rejects impossible measurements rather than returning NaN.
      // Surface that as a correctable message instead of a blank card.
      bodyFatError = error instanceof Error ? error.message : String(error);
    }
  } else {
    if (entry.neckCm === undefined) missing.push("neck");
    if (entry.waistCm === undefined) missing.push("waist");
    if (needsHip && entry.hipCm === undefined) missing.push("hip");
  }

  const leanMassKg =
    bodyFatPercent === undefined ? undefined : calculateLeanBodyMass(entry.weightKg, bodyFatPercent);
  const fatMassKg =
    bodyFatPercent === undefined ? undefined : calculateFatMass(entry.weightKg, bodyFatPercent);

  const ffmi = leanMassKg === undefined ? undefined : calculateFfmi(leanMassKg, profile.heightCm);
  const normalizedFfmi =
    leanMassKg === undefined ? undefined : calculateNormalizedFfmi(leanMassKg, profile.heightCm);
  const ffmiCategory =
    normalizedFfmi === undefined ? undefined : classifyFfmi(normalizedFfmi, profile.sex);

  const waistToHeight =
    entry.waistCm === undefined ? undefined : waistToHeightRatio(entry.waistCm, profile.heightCm);
  const waistToHeightCategory =
    waistToHeight === undefined ? undefined : classifyWaistToHeight(waistToHeight);
  const waistToHip =
    entry.waistCm === undefined || entry.hipCm === undefined
      ? undefined
      : waistToHipRatio(entry.waistCm, entry.hipCm);

  const bmr = selectBmr({
    sex: profile.sex,
    weightKg: entry.weightKg,
    heightCm: profile.heightCm,
    ageYears,
    ...(leanMassKg !== undefined ? { leanMassKg } : {}),
  });
  const tdeeKcal = calculateTdee(bmr.kcal, phase.activityLevel);
  const calorieTargetKcal = calculateCalorieTarget(tdeeKcal, phase.goal);

  const protein = calculateProteinTarget({
    goal: phase.goal,
    weightKg: entry.weightKg,
    ...(leanMassKg !== undefined ? { leanMassKg } : {}),
  });

  // Aim at the top of the protein range, then let fat and carbs fill the rest.
  const macros = calculateMacroTargets({
    calories: calorieTargetKcal,
    proteinGrams: protein.maxGrams,
  });

  return {
    ageYears,
    bmi,
    bmiCategory: classifyBmi(bmi),
    ...(bodyFatPercent !== undefined ? { bodyFatPercent } : {}),
    ...(leanMassKg !== undefined ? { leanMassKg } : {}),
    ...(fatMassKg !== undefined ? { fatMassKg } : {}),
    ...(ffmi !== undefined ? { ffmi } : {}),
    ...(normalizedFfmi !== undefined ? { normalizedFfmi } : {}),
    ...(ffmiCategory !== undefined ? { ffmiCategory } : {}),
    ...(waistToHeight !== undefined ? { waistToHeight } : {}),
    ...(waistToHeightCategory !== undefined ? { waistToHeightCategory } : {}),
    ...(waistToHip !== undefined ? { waistToHip } : {}),
    bmrKcal: bmr.kcal,
    bmrEquation: bmr.equation,
    tdeeKcal,
    calorieTargetKcal,
    protein,
    macros,
    missing,
    ...(bodyFatError !== undefined ? { bodyFatError } : {}),
  };
}
