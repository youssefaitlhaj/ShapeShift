import { describe, expect, it } from "vitest";
import { classifyWaistToHeight, waistToHeightRatio, waistToHipRatio } from "./ratios.js";
import { CalculationError } from "./errors.js";

describe("waistToHeightRatio", () => {
  it("divides waist by height", () => {
    expect(waistToHeightRatio(85, 180)).toBeCloseTo(0.472222, 6);
    expect(waistToHeightRatio(72, 165)).toBeCloseTo(0.436364, 6);
    expect(waistToHeightRatio(90, 180)).toBeCloseTo(0.5, 10);
  });

  it("is unit-agnostic as long as both inputs share a unit", () => {
    expect(waistToHeightRatio(85, 180)).toBeCloseTo(waistToHeightRatio(850, 1800), 10);
  });

  it("rejects invalid input", () => {
    expect(() => waistToHeightRatio(0, 180)).toThrow(/waistCm/);
    expect(() => waistToHeightRatio(85, 0)).toThrow(/heightCm/);
  });
});

describe("classifyWaistToHeight", () => {
  it("treats below 0.5 as healthy", () => {
    expect(classifyWaistToHeight(0.42)).toBe("healthy");
    expect(classifyWaistToHeight(0.499)).toBe("healthy");
  });

  it("treats 0.5 and above as increased risk", () => {
    expect(classifyWaistToHeight(0.5)).toBe("increased_risk");
    expect(classifyWaistToHeight(0.55)).toBe("increased_risk");
  });

  it("treats 0.6 and above as high risk", () => {
    expect(classifyWaistToHeight(0.6)).toBe("high_risk");
    expect(classifyWaistToHeight(0.72)).toBe("high_risk");
  });

  it("rejects invalid input", () => {
    expect(() => classifyWaistToHeight(0)).toThrow(CalculationError);
    expect(() => classifyWaistToHeight(Number.NaN)).toThrow(CalculationError);
  });
});

describe("waistToHipRatio", () => {
  it("divides waist by hip", () => {
    expect(waistToHipRatio(85, 100)).toBeCloseTo(0.85, 10);
    expect(waistToHipRatio(72, 95)).toBeCloseTo(0.757895, 6);
  });

  it("rejects invalid input", () => {
    expect(() => waistToHipRatio(85, 0)).toThrow(/hipCm/);
    expect(() => waistToHipRatio(Number.NaN, 100)).toThrow(CalculationError);
  });
});
