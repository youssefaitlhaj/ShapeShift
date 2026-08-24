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
