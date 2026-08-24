import type { FfmiCategory, Sex } from "./types.js";
import { assertPositive } from "./validate.js";

/**
 * Fat-Free Mass Index: lean mass (kg) / height (m)^2.
 *
 * This is the number that actually tracks muscle development. Unlike BMI it is
 * blind to fat, so it rises only when lean tissue does -- which is precisely the
 * thing scale weight cannot tell you.
 *
 * @see https://www.omnicalculator.com/health/ffmi
 */
export function calculateFfmi(leanMassKg: number, heightCm: number): number {
  assertPositive(leanMassKg, "leanMassKg");
  assertPositive(heightCm, "heightCm");
  const heightM = heightCm / 100;
  return leanMassKg / (heightM * heightM);
}

/**
 * Height-normalized FFMI: FFMI + 6.1 * (1.8 - height_m).
 *
 * CAREFUL: at least one published source states this as 6.1 * (height - 1.8),
 * which is inverted and will report tall lifters as more muscular than they are.
 * The adjustment compensates for taller people carrying more lean mass at the same
 * build, so it must add for people under 1.8 m and subtract for those above.
 * `ffmi.test.ts` pins this direction explicitly.
 */
export function calculateNormalizedFfmi(leanMassKg: number, heightCm: number): number {
  const ffmi = calculateFfmi(leanMassKg, heightCm);
  const heightM = heightCm / 100;
  return ffmi + 6.1 * (1.8 - heightM);
}

/**
 * Reference bands for natural (undrugged) trainees, by sex. These are context for
 * interpreting a number, not a verdict on anyone -- the UI should present them as
 * a scale the user sits on, never as a grade.
 */
const FFMI_BANDS: Record<Sex, ReadonlyArray<readonly [min: number, category: FfmiCategory]>> = {
  male: [
    [24, "exceptional"],
    [22, "excellent"],
    [20, "good"],
    [18, "average"],
  ],
  female: [
    [19, "exceptional"],
    [18, "excellent"],
    [17, "good"],
    [15, "average"],
  ],
};

export function classifyFfmi(normalizedFfmi: number, sex: Sex): FfmiCategory {
  assertPositive(normalizedFfmi, "normalizedFfmi");
  for (const [min, category] of FFMI_BANDS[sex]) {
    if (normalizedFfmi >= min) return category;
  }
  return "below_average";
}
