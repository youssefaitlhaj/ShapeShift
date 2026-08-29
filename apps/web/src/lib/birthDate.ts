/**
 * The client-side half of the birth date rule the API enforces in schemas.ts.
 *
 * Duplicated deliberately rather than imported: the web app does not depend on
 * the API package, and the point here is the message arriving before a round
 * trip. The API stays the authority — this only saves the user a failed submit.
 */
const MIN_AGE_YEARS = 16;

/** Returns an error message, or null when the date is usable. */
export function checkBirthDate(value: string): string | null {
  if (value === "") return "Enter your date of birth — the metabolic equations need your age.";

  const born = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(born.getTime())) return "That date of birth isn't a real date.";

  if (born < new Date("1900-01-01T00:00:00Z")) {
    return "That date of birth looks wrong — check the year.";
  }

  const cutoff = new Date();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - MIN_AGE_YEARS);
  if (born > cutoff) {
    return `ShapeShift's equations are validated for ages ${MIN_AGE_YEARS} and up. If that year looks wrong, correct it.`;
  }

  return null;
}
