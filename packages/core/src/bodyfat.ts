import { CalculationError } from "./errors.js";
import type { Sex } from "./types.js";
import { assertInRange, assertPositive } from "./validate.js";

export interface NavyBodyFatInput {
  sex: Sex;
  heightCm: number;
  neckCm: number;
  waistCm: number;
  /** Required for women; unused by the male equation. */
  hipCm?: number;
}

/**
 * US Navy circumference method (Hodgdon & Beckett, 1984), metric form.
 *
 *   Men:   BF% = 495 / (1.0324 - 0.19077*log10(waist - neck) + 0.15456*log10(height)) - 450
 *   Women: BF% = 495 / (1.29579 - 0.35004*log10(waist + hip - neck) + 0.22100*log10(height)) - 450
 *
 * Inputs in centimetres, logarithms base 10. Validated to within roughly +/-3-4%
 * of hydrostatic weighing, which the UI must state -- a single reading is an
 * estimate, and it is the *trend across readings* that carries the signal.
 *
 * NOTE ON UNITS: the widely reproduced linear form
 *   86.010*log10(waist-neck) - 70.041*log10(height) + 36.76
 * is the *imperial* form and expects inches. Feeding it centimetres inflates the
 * result by a constant ~6.5 points for men and ~26.5 for women. The test suite
 * cross-checks this implementation against that form with correct unit conversion,
 * which is what proves the constants here are transcribed correctly.
 *
 * @see https://www.omnicalculator.com/health/navy-body-fat
 */
export function calculateBodyFatNavy(input: NavyBodyFatInput): number {
  const { sex, heightCm, neckCm, waistCm, hipCm } = input;
  assertPositive(heightCm, "heightCm");
  assertPositive(neckCm, "neckCm");
  assertPositive(waistCm, "waistCm");

  let bodyFat: number;

  if (sex === "male") {
    const girth = waistCm - neckCm;
    if (girth <= 0) {
      throw new CalculationError(
        `waistCm (${waistCm}) must be greater than neckCm (${neckCm}); check the measurements`,
        "waistCm",
      );
    }
    bodyFat =
      495 / (1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (hipCm === undefined) {
      throw new CalculationError(
        "hipCm is required to estimate body fat for women",
        "hipCm",
      );
    }
    assertPositive(hipCm, "hipCm");
    const girth = waistCm + hipCm - neckCm;
    if (girth <= 0) {
      throw new CalculationError(
        `waistCm + hipCm must be greater than neckCm; check the measurements`,
        "waistCm",
      );
    }
    bodyFat =
      495 / (1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(heightCm)) - 450;
  }

  // Extreme or mistyped proportions can push the equation outside reality. A
  // negative body fat percentage is a data-entry error, not a result, and must
  // never reach a chart.
  if (!Number.isFinite(bodyFat) || bodyFat <= 0 || bodyFat >= 100) {
    throw new CalculationError(
      `The measurements produced an impossible body fat estimate (${bodyFat.toFixed(1)}%); check that they are correct and in centimetres`,
      "waistCm",
    );
  }

  return bodyFat;
}

/** Lean body mass: everything that is not fat -- muscle, bone, organs, water. */
export function calculateLeanBodyMass(weightKg: number, bodyFatPercent: number): number {
  assertPositive(weightKg, "weightKg");
  assertInRange(bodyFatPercent, "bodyFatPercent", 0, 100);
  return weightKg * (1 - bodyFatPercent / 100);
}

export function calculateFatMass(weightKg: number, bodyFatPercent: number): number {
  assertPositive(weightKg, "weightKg");
  assertInRange(bodyFatPercent, "bodyFatPercent", 0, 100);
  return weightKg * (bodyFatPercent / 100);
}
