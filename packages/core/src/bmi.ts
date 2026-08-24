import type { BmiCategory } from "./types.js";
import { assertPositive } from "./validate.js";

export interface BmiInput {
  weightKg: number;
  heightCm: number;
}

/**
 * Body Mass Index: weight (kg) / height (m)^2.
 *
 * BMI cannot distinguish muscle from fat and will classify a lean, muscular person
 * as overweight. It is included because it is the universally understood reference
 * point, not because it is the best measure here -- that is what the body fat and
 * FFMI figures are for. The UI must show this caveat alongside the number.
 *
 * @see https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index
 */
export function calculateBmi({ weightKg, heightCm }: BmiInput): number {
  assertPositive(weightKg, "weightKg");
  assertPositive(heightCm, "heightCm");
  const heightM = heightCm / 100;
  return weightKg / (heightM * heightM);
}

/** WHO cut-offs. Each boundary belongs to the upper band: 25.0 is overweight. */
const BMI_BANDS: ReadonlyArray<readonly [min: number, category: BmiCategory]> = [
  [40, "obese_3"],
  [35, "obese_2"],
  [30, "obese_1"],
  [25, "overweight"],
  [18.5, "normal"],
];

export function classifyBmi(bmi: number): BmiCategory {
  assertPositive(bmi, "bmi");
  for (const [min, category] of BMI_BANDS) {
    if (bmi >= min) return category;
  }
  return "underweight";
}
