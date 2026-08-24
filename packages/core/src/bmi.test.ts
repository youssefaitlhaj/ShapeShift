import { describe, expect, it } from "vitest";
import { calculateBmi, classifyBmi } from "./bmi.js";
import { CalculationError } from "./errors.js";

/**
 * BMI = weight_kg / height_m^2
 * Categories per WHO:
 *   <18.5 underweight | 18.5-24.9 normal | 25.0-29.9 overweight
 *   30.0-34.9 obese_1 | 35.0-39.9 obese_2 | >=40 obese_3
 * https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index
 */
describe("calculateBmi", () => {
  it("matches hand-computed values", () => {
    // 80 / 1.80^2 = 80 / 3.24 = 24.6913580...
    expect(calculateBmi({ weightKg: 80, heightCm: 180 })).toBeCloseTo(24.6914, 4);
    // 65 / 1.65^2 = 65 / 2.7225 = 23.8751148...
    expect(calculateBmi({ weightKg: 65, heightCm: 165 })).toBeCloseTo(23.8751, 4);
    // 70 / 1.75^2 = 70 / 3.0625 = 22.8571428...
    expect(calculateBmi({ weightKg: 70, heightCm: 175 })).toBeCloseTo(22.857143, 6);
  });

  it("is exactly 25 at the overweight threshold", () => {
    // A 1.8 m person at exactly BMI 25 weighs 25 * 3.24 = 81 kg.
    expect(calculateBmi({ weightKg: 81, heightCm: 180 })).toBeCloseTo(25, 10);
  });

  it("rejects non-positive or non-finite inputs", () => {
    expect(() => calculateBmi({ weightKg: 0, heightCm: 180 })).toThrow(CalculationError);
    expect(() => calculateBmi({ weightKg: 80, heightCm: 0 })).toThrow(CalculationError);
    expect(() => calculateBmi({ weightKg: -80, heightCm: 180 })).toThrow(CalculationError);
    expect(() => calculateBmi({ weightKg: 80, heightCm: -180 })).toThrow(CalculationError);
    expect(() => calculateBmi({ weightKg: Number.NaN, heightCm: 180 })).toThrow(CalculationError);
    expect(() => calculateBmi({ weightKg: 80, heightCm: Number.POSITIVE_INFINITY })).toThrow(
      CalculationError,
    );
  });

  it("names the offending field in the error", () => {
    expect(() => calculateBmi({ weightKg: 80, heightCm: 0 })).toThrow(/heightCm/);
  });
});

describe("classifyBmi", () => {
  it("classifies representative values", () => {
    expect(classifyBmi(17)).toBe("underweight");
    expect(classifyBmi(22)).toBe("normal");
    expect(classifyBmi(27)).toBe("overweight");
    expect(classifyBmi(32)).toBe("obese_1");
    expect(classifyBmi(37)).toBe("obese_2");
    expect(classifyBmi(45)).toBe("obese_3");
  });

  it("places every WHO boundary in the upper band", () => {
    // Boundaries are inclusive lower bounds: 25.0 is overweight, not normal.
    expect(classifyBmi(18.5)).toBe("normal");
    expect(classifyBmi(25)).toBe("overweight");
    expect(classifyBmi(30)).toBe("obese_1");
    expect(classifyBmi(35)).toBe("obese_2");
    expect(classifyBmi(40)).toBe("obese_3");
  });

  it("keeps values just below a boundary in the lower band", () => {
    expect(classifyBmi(18.49)).toBe("underweight");
    expect(classifyBmi(24.99)).toBe("normal");
    expect(classifyBmi(29.99)).toBe("overweight");
    expect(classifyBmi(34.99)).toBe("obese_1");
    expect(classifyBmi(39.99)).toBe("obese_2");
  });

  it("rejects non-positive or non-finite input", () => {
    expect(() => classifyBmi(0)).toThrow(CalculationError);
    expect(() => classifyBmi(Number.NaN)).toThrow(CalculationError);
  });
});
