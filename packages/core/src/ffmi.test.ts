import { describe, expect, it } from "vitest";
import { calculateFfmi, calculateNormalizedFfmi, classifyFfmi } from "./ffmi.js";
import { CalculationError } from "./errors.js";

/**
 * FFMI            = lean mass (kg) / height (m)^2
 * Normalized FFMI = FFMI + 6.1 * (1.8 - height_m)
 * https://www.omnicalculator.com/health/ffmi
 */
describe("calculateFfmi", () => {
  it("matches hand-computed values", () => {
    // 67.1147 / 1.8^2 = 67.1147 / 3.24 = 20.7144...
    expect(calculateFfmi(67.1147, 180)).toBeCloseTo(20.7144, 4);
    // 48.1702 / 1.65^2 = 48.1702 / 2.7225 = 17.6934...
    expect(calculateFfmi(48.1702, 165)).toBeCloseTo(17.6934, 4);
  });

  it("rejects non-positive or non-finite input", () => {
    expect(() => calculateFfmi(0, 180)).toThrow(/leanMassKg/);
    expect(() => calculateFfmi(67, 0)).toThrow(/heightCm/);
    expect(() => calculateFfmi(67, Number.NaN)).toThrow(CalculationError);
  });
});

describe("calculateNormalizedFfmi", () => {
  /**
   * Regression guard. One published source states this normalization with the sign
   * inverted, as FFMI + 6.1*(height - 1.8). That is wrong. The adjustment exists to
   * compensate for taller people carrying more lean mass for the same build, so it
   * must ADD to shorter people and SUBTRACT from taller ones.
   */
  it("adjusts upward for people shorter than 1.8 m", () => {
    const ffmi = calculateFfmi(48.1702, 165);
    const normalized = calculateNormalizedFfmi(48.1702, 165);
    expect(normalized).toBeGreaterThan(ffmi);
    // 17.6934 + 6.1 * (1.8 - 1.65) = 17.6934 + 0.915 = 18.6084
    expect(normalized).toBeCloseTo(18.6084, 4);
  });

  it("adjusts downward for people taller than 1.8 m", () => {
    const ffmi = calculateFfmi(75, 190);
    const normalized = calculateNormalizedFfmi(75, 190);
    expect(normalized).toBeLessThan(ffmi);
    // 75/1.9^2 = 20.7756...; 20.7756 + 6.1*(1.8-1.9) = 20.7756 - 0.61 = 20.1656
    expect(normalized).toBeCloseTo(20.1656, 4);
  });

  it("leaves a 1.8 m person unchanged", () => {
    expect(calculateNormalizedFfmi(67.1147, 180)).toBeCloseTo(calculateFfmi(67.1147, 180), 10);
  });

  it("rejects invalid input", () => {
    expect(() => calculateNormalizedFfmi(-1, 180)).toThrow(CalculationError);
  });
});

describe("classifyFfmi", () => {
  it("classifies men against the male reference bands", () => {
    expect(classifyFfmi(17, "male")).toBe("below_average");
    expect(classifyFfmi(19, "male")).toBe("average");
    expect(classifyFfmi(20, "male")).toBe("good");
    expect(classifyFfmi(21.9, "male")).toBe("good");
    expect(classifyFfmi(22, "male")).toBe("excellent");
    expect(classifyFfmi(23.9, "male")).toBe("excellent");
    expect(classifyFfmi(24, "male")).toBe("exceptional");
  });

  it("classifies women against the female reference bands", () => {
    expect(classifyFfmi(13, "female")).toBe("below_average");
    expect(classifyFfmi(16, "female")).toBe("average");
    expect(classifyFfmi(17, "female")).toBe("good");
    expect(classifyFfmi(17.9, "female")).toBe("good");
    expect(classifyFfmi(18, "female")).toBe("excellent");
    expect(classifyFfmi(18.9, "female")).toBe("excellent");
    expect(classifyFfmi(19, "female")).toBe("exceptional");
  });

  it("uses different thresholds per sex", () => {
    expect(classifyFfmi(18, "male")).not.toBe(classifyFfmi(18, "female"));
  });

  it("rejects invalid input", () => {
    expect(() => classifyFfmi(Number.NaN, "male")).toThrow(CalculationError);
    expect(() => classifyFfmi(0, "male")).toThrow(CalculationError);
  });
});
