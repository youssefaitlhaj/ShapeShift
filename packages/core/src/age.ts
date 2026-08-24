import { CalculationError } from "./errors.js";

/**
 * Completed years between two dates, in UTC.
 *
 * Age is always derived from birth date at the moment an entry was recorded, never
 * stored on the entry. A stored age would silently go stale, and every past entry's
 * BMR would drift wrong as the user got older.
 */
export function calculateAgeYears(birthDate: Date, at: Date): number {
  if (Number.isNaN(birthDate.getTime())) {
    throw new CalculationError("birthDate is not a valid date", "birthDate");
  }
  if (Number.isNaN(at.getTime())) {
    throw new CalculationError("at is not a valid date", "at");
  }
  if (birthDate.getTime() > at.getTime()) {
    throw new CalculationError("birthDate cannot be after the reference date", "birthDate");
  }

  let years = at.getUTCFullYear() - birthDate.getUTCFullYear();

  // Subtract a year if the birthday has not yet come round in the reference year.
  // Comparing month/day this way also handles a 29 February birth date: in a
  // non-leap year the birthday effectively falls on 1 March.
  const monthDelta = at.getUTCMonth() - birthDate.getUTCMonth();
  if (monthDelta < 0 || (monthDelta === 0 && at.getUTCDate() < birthDate.getUTCDate())) {
    years -= 1;
  }

  return years;
}
