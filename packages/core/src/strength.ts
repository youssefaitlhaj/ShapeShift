import { CalculationError } from "./errors.js";
import { assertPositive } from "./validate.js";

export interface OneRepMaxInput {
  /** Load lifted, in kg. */
  weightKg: number;
  /** Clean repetitions completed with that load. */
  reps: number;
}

/**
 * The rep ceiling for a one-rep-max estimate.
 *
 * Both equations were fitted to sets taken close to failure at low to moderate
 * reps, and their predictions spread apart quickly beyond ten or so -- at 15
 * reps Epley and Brzycki already disagree by more than 10%. Past this point the
 * number stops being an estimate of strength and becomes an estimate of
 * endurance, so the functions refuse it rather than report it.
 */
export const ONE_REP_MAX_MAX_REPS = 12;

function assertReps(reps: number): void {
  if (!Number.isInteger(reps) || reps < 1 || reps > ONE_REP_MAX_MAX_REPS) {
    throw new CalculationError(
      `reps must be a whole number from 1 to ${ONE_REP_MAX_MAX_REPS}, received ${reps}`,
      "reps",
    );
  }
}

/**
 * Estimated one-repetition maximum, Epley (1985): `w · (1 + r / 30)`.
 *
 * A single is returned as lifted: the equation gives `w · 1.033` at one rep,
 * which would credit a true max with strength that was never shown.
 *
 * @see Epley, B. (1985). Poundage Chart. Boyd Epley Workout. Lincoln, NE.
 */
export function estimateOneRepMaxEpley({ weightKg, reps }: OneRepMaxInput): number {
  assertPositive(weightKg, "weightKg");
  assertReps(reps);
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

/**
 * Estimated one-repetition maximum, Brzycki (1993): `w · 36 / (37 − r)`.
 *
 * @see Brzycki, M. (1993). Strength testing -- predicting a one-rep max from
 *      reps-to-fatigue. Journal of Physical Education, Recreation & Dance,
 *      64(1), 88-90.
 */
export function estimateOneRepMaxBrzycki({ weightKg, reps }: OneRepMaxInput): number {
  assertPositive(weightKg, "weightKg");
  assertReps(reps);
  return (weightKg * 36) / (37 - reps);
}
