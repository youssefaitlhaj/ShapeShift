import { describe, expect, it } from "vitest";
import { calculateAgeYears } from "./age.js";
import { CalculationError } from "./errors.js";

/**
 * Age is derived from birth date at the moment an entry was recorded, never stored
 * on the entry. That keeps historical entries correct as the user ages instead of
 * silently drifting, and it is what the Mifflin-St Jeor equation needs.
 */
describe("calculateAgeYears", () => {
  const birth = new Date("1994-06-15T00:00:00Z");

  it("returns completed years", () => {
    expect(calculateAgeYears(birth, new Date("2024-06-15T00:00:00Z"))).toBe(30);
    expect(calculateAgeYears(birth, new Date("2025-01-01T00:00:00Z"))).toBe(30);
  });

  it("does not count a birthday that has not yet occurred this year", () => {
    expect(calculateAgeYears(birth, new Date("2024-06-14T00:00:00Z"))).toBe(29);
    expect(calculateAgeYears(birth, new Date("2024-01-01T00:00:00Z"))).toBe(29);
  });

  it("counts the birthday itself", () => {
    expect(calculateAgeYears(birth, new Date("2024-06-15T23:59:59Z"))).toBe(30);
  });

  it("handles a 29 February birth date in a non-leap year", () => {
    const leapBirth = new Date("2000-02-29T00:00:00Z");
    // In 2023 there is no 29 Feb, so the birthday counts from 1 March.
    expect(calculateAgeYears(leapBirth, new Date("2023-02-28T00:00:00Z"))).toBe(22);
    expect(calculateAgeYears(leapBirth, new Date("2023-03-01T00:00:00Z"))).toBe(23);
    expect(calculateAgeYears(leapBirth, new Date("2024-02-29T00:00:00Z"))).toBe(24);
  });

  it("returns 0 for an infant", () => {
    expect(calculateAgeYears(new Date("2024-01-01T00:00:00Z"), new Date("2024-06-01T00:00:00Z"))).toBe(
      0,
    );
  });

  it("rejects a birth date in the future", () => {
    expect(() =>
      calculateAgeYears(new Date("2030-01-01T00:00:00Z"), new Date("2024-01-01T00:00:00Z")),
    ).toThrow(CalculationError);
  });

  it("rejects invalid dates", () => {
    expect(() => calculateAgeYears(new Date("nonsense"), new Date("2024-01-01T00:00:00Z"))).toThrow(
      CalculationError,
    );
    expect(() => calculateAgeYears(birth, new Date("nonsense"))).toThrow(CalculationError);
  });
});
