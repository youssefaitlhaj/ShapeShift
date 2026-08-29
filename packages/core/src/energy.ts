import type { ActivityLevel, BmrEquation, Goal, Sex } from "./types.js";
import { assertFinite, assertNonNegative, assertPositive } from "./validate.js";

export interface MifflinStJeorInput {
  sex: Sex;
  weightKg: number;
  heightCm: number;
  ageYears: number;
}

/**
 * Mifflin-St Jeor basal metabolic rate, the most validated equation for healthy
 * adults -- it predicts measured resting metabolic rate within 10% more often than
 * any other published equation.
 *
 *   Men:   BMR = 10*kg + 6.25*cm - 5*age + 5
 *   Women: BMR = 10*kg + 6.25*cm - 5*age - 161
 *
 * @see https://www.omnicalculator.com/health/bmr
 */
export function calculateBmrMifflinStJeor({
  sex,
  weightKg,
  heightCm,
  ageYears,
}: MifflinStJeorInput): number {
  assertPositive(weightKg, "weightKg");
  assertPositive(heightCm, "heightCm");
  assertNonNegative(ageYears, "ageYears");
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return sex === "male" ? base + 5 : base - 161;
}

/**
 * Katch-McArdle BMR: 370 + 21.6 * lean mass (kg).
 *
 * More accurate than Mifflin-St Jeor for lean or muscular people, because it works
 * from body composition directly instead of inferring it from height and weight.
 * It needs a body fat estimate, so it is only available once circumferences exist.
 */
export function calculateBmrKatchMcArdle(leanMassKg: number): number {
  assertPositive(leanMassKg, "leanMassKg");
  return 370 + 21.6 * leanMassKg;
}

export interface SelectBmrInput extends MifflinStJeorInput {
  leanMassKg?: number;
}

export interface BmrResult {
  kcal: number;
  /** Which equation produced this figure. Always surfaced in the UI. */
  equation: BmrEquation;
}

/**
 * Picks the better-supported equation for the data available, and reports which
 * one it used. The app never shows an unattributed number: a user should always
 * be able to answer "where did this come from?"
 */
export function selectBmr(input: SelectBmrInput): BmrResult {
  if (input.leanMassKg !== undefined) {
    return { kcal: calculateBmrKatchMcArdle(input.leanMassKg), equation: "katch-mcardle" };
  }
  return { kcal: calculateBmrMifflinStJeor(input), equation: "mifflin-st-jeor" };
}

/** Standard published activity factors applied to BMR to reach TDEE. */
export const ACTIVITY_MULTIPLIERS: Readonly<Record<ActivityLevel, number>> = Object.freeze({
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very: 1.725,
  extra: 1.9,
});

/** Total daily energy expenditure. */
export function calculateTdee(bmrKcal: number, activity: ActivityLevel): number {
  assertPositive(bmrKcal, "bmrKcal");
  return bmrKcal * ACTIVITY_MULTIPLIERS[activity];
}

/**
 * Calorie target for a goal. A 20% deficit is the common recommendation for fat
 * loss that preserves lean mass; a 10% surplus is a lean bulk, chosen over larger
 * surpluses because the excess beyond roughly that point is stored mostly as fat.
 */
const GOAL_ADJUSTMENT: Readonly<Record<Goal, number>> = Object.freeze({
  sedentary: 1,
  cut: 0.8,
  maintain: 1,
  bulk: 1.1,
});

export function calculateCalorieTarget(tdeeKcal: number, goal: Goal): number {
  assertPositive(tdeeKcal, "tdeeKcal");
  assertFinite(tdeeKcal, "tdeeKcal");
  return tdeeKcal * GOAL_ADJUSTMENT[goal];
}
