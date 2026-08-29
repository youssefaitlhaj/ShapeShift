import { CalculationError } from "./errors.js";

/** Rejects NaN and +/-Infinity, which would otherwise propagate silently. */
export function assertFinite(value: number, field: string): number {
  if (!Number.isFinite(value)) {
    throw new CalculationError(`${field} must be a finite number, received ${value}`, field);
  }
  return value;
}

/** Rejects anything that is not a real, strictly positive measurement. */
export function assertPositive(value: number, field: string): number {
  assertFinite(value, field);
  if (value <= 0) {
    throw new CalculationError(`${field} must be greater than 0, received ${value}`, field);
  }
  return value;
}

/**
 * Rejects negatives but allows 0.
 *
 * Distinct from assertPositive because some quantities are legitimately zero.
 * Age is the motivating case: calculateAgeYears returns 0 for anyone in their
 * first year, so a formula taking age must accept the values age can produce.
 * Rejecting 0 here once threw out of the render and blanked the whole app.
 */
export function assertNonNegative(value: number, field: string): number {
  assertFinite(value, field);
  if (value < 0) {
    throw new CalculationError(`${field} must not be negative, received ${value}`, field);
  }
  return value;
}

/** Rejects values outside an inclusive-lower, exclusive-upper range. */
export function assertInRange(
  value: number,
  field: string,
  min: number,
  max: number,
): number {
  assertFinite(value, field);
  if (value < min || value >= max) {
    throw new CalculationError(
      `${field} must be at least ${min} and less than ${max}, received ${value}`,
      field,
    );
  }
  return value;
}
