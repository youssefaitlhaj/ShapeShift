import { describe, expect, it } from "vitest";
import { calculateBodyFatNavy, calculateFatMass, calculateLeanBodyMass } from "./bodyfat.js";
import { CalculationError } from "./errors.js";

/**
 * US Navy circumference method (Hodgdon & Beckett, 1984), metric form.
 * All circumferences and height in cm; log base 10.
 *
 *   Men:   BF% = 495 / (1.0324 - 0.19077*log10(waist - neck) + 0.15456*log10(height)) - 450
 *   Women: BF% = 495 / (1.29579 - 0.35004*log10(waist + hip - neck) + 0.22100*log10(height)) - 450
 *
 * https://www.omnicalculator.com/health/navy-body-fat
 */

/** Independently published *imperial* form of the same equation, used as a cross-check. */
const CM_PER_IN = 2.54;
const navyMenInches = (waistCm: number, neckCm: number, heightCm: number): number =>
  86.01 * Math.log10((waistCm - neckCm) / CM_PER_IN) -
  70.041 * Math.log10(heightCm / CM_PER_IN) +
  36.76;
const navyWomenInches = (
  waistCm: number,
  hipCm: number,
  neckCm: number,
  heightCm: number,
): number =>
  163.205 * Math.log10((waistCm + hipCm - neckCm) / CM_PER_IN) -
  97.684 * Math.log10(heightCm / CM_PER_IN) -
  78.387;

describe("calculateBodyFatNavy - men", () => {
  it("matches values computed directly from the published equation", () => {
    expect(
      calculateBodyFatNavy({ sex: "male", heightCm: 180, neckCm: 38, waistCm: 85 }),
    ).toBeCloseTo(16.1066, 4);
    expect(
      calculateBodyFatNavy({ sex: "male", heightCm: 180, neckCm: 40, waistCm: 85 }),
    ).toBeCloseTo(14.5307, 4);
    expect(
      calculateBodyFatNavy({ sex: "male", heightCm: 175, neckCm: 37, waistCm: 75 }),
    ).toBeCloseTo(9.3078, 4);
  });

  it("ignores hipCm when supplied, since the male equation does not use it", () => {
    const withoutHip = calculateBodyFatNavy({
      sex: "male",
      heightCm: 180,
      neckCm: 38,
      waistCm: 85,
    });
    const withHip = calculateBodyFatNavy({
      sex: "male",
      heightCm: 180,
      neckCm: 38,
      waistCm: 85,
      hipCm: 100,
    });
    expect(withHip).toBe(withoutHip);
  });
});

describe("calculateBodyFatNavy - women", () => {
  it("matches values computed directly from the published equation", () => {
    expect(
      calculateBodyFatNavy({
        sex: "female",
        heightCm: 165,
        neckCm: 32,
        waistCm: 72,
        hipCm: 95,
      }),
    ).toBeCloseTo(25.892, 3);
    expect(
      calculateBodyFatNavy({
        sex: "female",
        heightCm: 170,
        neckCm: 31,
        waistCm: 66,
        hipCm: 90,
      }),
    ).toBeCloseTo(19.3203, 4);
  });

  it("requires hipCm", () => {
    expect(() =>
      calculateBodyFatNavy({ sex: "female", heightCm: 165, neckCm: 32, waistCm: 72 }),
    ).toThrow(/hipCm/);
  });
});

/**
 * The metric and imperial forms of this equation were published separately with
 * independently rounded constants. Agreement between them is genuine external
 * validation that our implementation is the real equation and not a transcription
 * error. They agree to well within the method's own +/-3-4% accuracy.
 */
describe("agreement with the independently published imperial form", () => {
  it.each([
    [85, 40, 180],
    [85, 38, 180],
    [75, 37, 175],
    [110, 42, 170],
    [100, 39, 185],
  ])("men: waist %i neck %i height %i", (waistCm, neckCm, heightCm) => {
    const metric = calculateBodyFatNavy({ sex: "male", heightCm, neckCm, waistCm });
    expect(metric).toBeCloseTo(navyMenInches(waistCm, neckCm, heightCm), 0);
    expect(Math.abs(metric - navyMenInches(waistCm, neckCm, heightCm))).toBeLessThan(0.5);
  });

  it.each([
    [72, 95, 32, 165],
    [66, 90, 31, 170],
    [95, 110, 34, 160],
    [80, 102, 33, 172],
  ])("women: waist %i hip %i neck %i height %i", (waistCm, hipCm, neckCm, heightCm) => {
    const metric = calculateBodyFatNavy({ sex: "female", heightCm, neckCm, waistCm, hipCm });
    expect(Math.abs(metric - navyWomenInches(waistCm, hipCm, neckCm, heightCm))).toBeLessThan(0.5);
  });
});

describe("calculateBodyFatNavy - invalid input", () => {
  it("rejects a waist not larger than the neck instead of returning NaN", () => {
    // log10 of a non-positive number is NaN; this must be caught, not propagated.
    expect(() =>
      calculateBodyFatNavy({ sex: "male", heightCm: 180, neckCm: 85, waistCm: 85 }),
    ).toThrow(CalculationError);
    expect(() =>
      calculateBodyFatNavy({ sex: "male", heightCm: 180, neckCm: 90, waistCm: 85 }),
    ).toThrow(/waist/i);
  });

  it("rejects a non-positive waist+hip-neck for women", () => {
    expect(() =>
      calculateBodyFatNavy({ sex: "female", heightCm: 165, neckCm: 200, waistCm: 72, hipCm: 95 }),
    ).toThrow(CalculationError);
  });

  it("rejects non-positive or non-finite measurements", () => {
    expect(() =>
      calculateBodyFatNavy({ sex: "male", heightCm: 0, neckCm: 38, waistCm: 85 }),
    ).toThrow(/heightCm/);
    expect(() =>
      calculateBodyFatNavy({ sex: "male", heightCm: 180, neckCm: -1, waistCm: 85 }),
    ).toThrow(/neckCm/);
    expect(() =>
      calculateBodyFatNavy({ sex: "male", heightCm: 180, neckCm: 38, waistCm: Number.NaN }),
    ).toThrow(/waistCm/);
    expect(() =>
      calculateBodyFatNavy({ sex: "female", heightCm: 165, neckCm: 32, waistCm: 72, hipCm: 0 }),
    ).toThrow(/hipCm/);
  });

  it("rejects results outside a physiologically possible range", () => {
    // Extreme proportions can drive the equation below 0% or above 100%; such a
    // result means the measurements are wrong, and a negative body fat must never
    // be presented to a user as if it were real.
    expect(() =>
      calculateBodyFatNavy({ sex: "male", heightCm: 220, neckCm: 30, waistCm: 31 }),
    ).toThrow(CalculationError);
  });
});

describe("lean and fat mass", () => {
  it("splits body weight by body fat percentage", () => {
    // 80 kg at 16.1066% fat -> 67.1147 kg lean
    expect(calculateLeanBodyMass(80, 16.1066)).toBeCloseTo(67.1147, 4);
    expect(calculateFatMass(80, 16.1066)).toBeCloseTo(12.8853, 4);
  });

  it("always sums back to total body weight", () => {
    for (const [kg, bf] of [
      [80, 16.1066],
      [65, 25.892],
      [110, 34.5],
      [50, 8],
    ] as const) {
      expect(calculateLeanBodyMass(kg, bf) + calculateFatMass(kg, bf)).toBeCloseTo(kg, 10);
    }
  });

  it("handles the 0% edge", () => {
    expect(calculateLeanBodyMass(80, 0)).toBe(80);
    expect(calculateFatMass(80, 0)).toBe(0);
  });

  it("rejects invalid weight or percentage", () => {
    expect(() => calculateLeanBodyMass(0, 20)).toThrow(/weightKg/);
    expect(() => calculateLeanBodyMass(80, -1)).toThrow(CalculationError);
    expect(() => calculateLeanBodyMass(80, 100)).toThrow(CalculationError);
    expect(() => calculateFatMass(80, 101)).toThrow(CalculationError);
    expect(() => calculateFatMass(Number.NaN, 20)).toThrow(CalculationError);
  });
});
