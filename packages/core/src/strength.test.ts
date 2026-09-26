import { describe, expect, it } from "vitest";
import { CalculationError } from "./errors.js";
import { estimateOneRepMaxBrzycki, estimateOneRepMaxEpley } from "./strength.js";

/**
 * Epley:   1RM = w · (1 + r/30)
 * Brzycki: 1RM = w · 36 / (37 − r)
 */
describe("estimateOneRepMaxEpley", () => {
  it("matches hand-computed values", () => {
    // 100 · (1 + 5/30) = 100 · 1.16666... = 116.666...
    expect(estimateOneRepMaxEpley({ weightKg: 100, reps: 5 })).toBeCloseTo(116.6667, 4);
    // 60 · (1 + 10/30) = 60 · 1.3333... = 80
    expect(estimateOneRepMaxEpley({ weightKg: 60, reps: 10 })).toBeCloseTo(80, 10);
  });

  it("returns a single as lifted", () => {
    expect(estimateOneRepMaxEpley({ weightKg: 140, reps: 1 })).toBe(140);
  });

  it("rejects rep counts it was not fitted for", () => {
    expect(() => estimateOneRepMaxEpley({ weightKg: 100, reps: 0 })).toThrow(CalculationError);
    expect(() => estimateOneRepMaxEpley({ weightKg: 100, reps: 13 })).toThrow(/reps/);
    expect(() => estimateOneRepMaxEpley({ weightKg: 100, reps: 2.5 })).toThrow(/reps/);
  });

  it("rejects a non-positive load", () => {
    expect(() => estimateOneRepMaxEpley({ weightKg: 0, reps: 5 })).toThrow(/weightKg/);
  });
});

describe("estimateOneRepMaxBrzycki", () => {
  it("matches hand-computed values", () => {
    // 100 · 36 / 32 = 112.5
    expect(estimateOneRepMaxBrzycki({ weightKg: 100, reps: 5 })).toBeCloseTo(112.5, 10);
    // At one rep the equation is exactly the load: w · 36/36.
    expect(estimateOneRepMaxBrzycki({ weightKg: 90, reps: 1 })).toBeCloseTo(90, 10);
  });

  it("agrees with Epley at ten reps to within a few percent", () => {
    const e = estimateOneRepMaxEpley({ weightKg: 80, reps: 10 });
    const b = estimateOneRepMaxBrzycki({ weightKg: 80, reps: 10 });
    expect(Math.abs(e - b) / e).toBeLessThan(0.02);
  });
});
