import type { Sex } from "./types.js";
import { assertNonNegative, assertPositive } from "./validate.js";

/**
 * Reference values that differ by sex and life stage.
 */

/**
 * Where a woman is in her reproductive life, as far as nutrient needs go.
 * Absent on men's profiles, and on women's until they say.
 */
export type FemaleStage = "menstruating" | "menopause" | "not-menstruating" | "pregnant" | "breastfeeding";

/**
 * DGE/ÖGE reference values for iron, adults 25 to under 51 (2nd edition, 8th
 * updated issue, 2024), in mg a day.
 *
 * The values hinge on menstrual blood loss, not on sex as such: a woman who no
 * longer menstruates has a man's requirement. With no stage given, a woman
 * under 51 is taken to menstruate and one 51 or older not to -- the age the DGE
 * uses to split its own tables.
 *
 * @see https://www.dge.de/wissenschaft/referenzwerte/eisen/
 */
const IRON_MG: Readonly<Record<FemaleStage | "male", number>> = Object.freeze({
  male: 11,
  menstruating: 16,
  menopause: 14,
  "not-menstruating": 11,
  pregnant: 27,
  breastfeeding: 16,
});

export interface IronReferenceInput {
  sex: Sex;
  ageYears: number;
  stage?: FemaleStage | undefined;
}

export function ironReferenceMg({ sex, ageYears, stage }: IronReferenceInput): number {
  assertNonNegative(ageYears, "ageYears");
  if (sex === "male") return IRON_MG.male;
  return IRON_MG[stage ?? (ageYears < 51 ? "menstruating" : "not-menstruating")];
}

/**
 * Below this many kcal per kg of fat-free mass a day, energy availability is
 * low enough that hormonal and bone markers start to change -- the threshold
 * from Loucks & Thuma's dose-response work, as used by the IOC's REDs consensus.
 *
 * The 2023 consensus stresses it is not a hard line: people adapt differently,
 * and duration matters as much as depth. Treat it as a warning sign.
 *
 * @see https://doi.org/10.1210/jc.2002-020369 (Loucks & Thuma, 2003)
 * @see https://doi.org/10.1136/bjsports-2023-106994 (Mountjoy et al., IOC 2023)
 */
export const LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM = 30;

export interface EnergyAvailabilityInput {
  intakeKcal: number;
  /** Energy spent in exercise, not in daily living. */
  exerciseKcal: number;
  leanMassKg: number;
}

/**
 * Energy availability: what is left for the body after training, per kg of
 * fat-free mass. EA = (intake - exercise energy expenditure) / FFM.
 */
export function calculateEnergyAvailability({ intakeKcal, exerciseKcal, leanMassKg }: EnergyAvailabilityInput): number {
  assertNonNegative(intakeKcal, "intakeKcal");
  assertNonNegative(exerciseKcal, "exerciseKcal");
  assertPositive(leanMassKg, "leanMassKg");
  return (intakeKcal - exerciseKcal) / leanMassKg;
}
