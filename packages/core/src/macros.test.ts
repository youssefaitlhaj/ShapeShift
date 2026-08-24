import { describe, expect, it } from "vitest";
import { KCAL_PER_GRAM, calculateMacroTargets, calculateProteinTarget } from "./macros.js";
import { CalculationError } from "./errors.js";

/**
 * ISSN Position Stand: protein and exercise.
 * https://www.tandfonline.com/doi/full/10.1186/s12970-017-0177-8
 *
 *   sedentary baseline (RDA) : 0.8 g/kg bodyweight
 *   building/maintaining     : 1.4-2.0 g/kg bodyweight
 *   cutting (deficit)        : 2.3-3.1 g/kg LEAN MASS  <-- lean, not bodyweight
 */
describe("calculateProteinTarget", () => {
  it("uses 1.4-2.0 g per kg of bodyweight for maintenance", () => {
    const t = calculateProteinTarget({ goal: "maintain", weightKg: 80 });
    expect(t.minGrams).toBeCloseTo(112, 10); // 80 * 1.4
    expect(t.maxGrams).toBeCloseTo(160, 10); // 80 * 2.0
    expect(t.basis).toBe("bodyweight");
  });

  it("uses 1.4-2.0 g per kg of bodyweight for a bulk", () => {
    const t = calculateProteinTarget({ goal: "bulk", weightKg: 80 });
    expect(t.minGrams).toBeCloseTo(112, 10);
    expect(t.maxGrams).toBeCloseTo(160, 10);
    expect(t.basis).toBe("bodyweight");
  });

  it("uses 2.3-3.1 g per kg of LEAN mass for a cut", () => {
    // 67.1147 kg lean -> 154.36 to 208.06 g. Note this is lean mass, not the
    // 80 kg bodyweight; using bodyweight here would overshoot by ~30%.
    const t = calculateProteinTarget({ goal: "cut", weightKg: 80, leanMassKg: 67.1147 });
    expect(t.minGrams).toBeCloseTo(154.3638, 3);
    expect(t.maxGrams).toBeCloseTo(208.0556, 3);
    expect(t.basis).toBe("lean_mass");
  });

  it("falls back to the bodyweight range for a cut when lean mass is unknown", () => {
    const t = calculateProteinTarget({ goal: "cut", weightKg: 80 });
    expect(t.basis).toBe("bodyweight");
    expect(t.minGrams).toBeCloseTo(112, 10);
    expect(t.maxGrams).toBeCloseTo(160, 10);
  });

  it("computes the sedentary RDA baseline", () => {
    const t = calculateProteinTarget({ goal: "sedentary", weightKg: 80 });
    expect(t.minGrams).toBeCloseTo(64, 10); // 80 * 0.8
    expect(t.maxGrams).toBeCloseTo(64, 10);
  });

  it("always returns a range with min <= max", () => {
    for (const goal of ["sedentary", "cut", "maintain", "bulk"] as const) {
      const t = calculateProteinTarget({ goal, weightKg: 80, leanMassKg: 67 });
      expect(t.minGrams).toBeLessThanOrEqual(t.maxGrams);
    }
  });

  it("rejects invalid input", () => {
    expect(() => calculateProteinTarget({ goal: "maintain", weightKg: 0 })).toThrow(/weightKg/);
    expect(() => calculateProteinTarget({ goal: "cut", weightKg: 80, leanMassKg: -1 })).toThrow(
      CalculationError,
    );
    expect(() =>
      calculateProteinTarget({ goal: "cut", weightKg: 80, leanMassKg: 100 }),
    ).toThrow(/lean/i);
  });
});

describe("energy density constants", () => {
  it("uses the standard Atwater values", () => {
    expect(KCAL_PER_GRAM).toEqual({ protein: 4, carbs: 4, fat: 9 });
  });
});

describe("calculateMacroTargets", () => {
  it("splits calories into protein, fat and carbohydrate", () => {
    // 2500 kcal, 160 g protein (640 kcal), fat at 25% (625 kcal = 69.44 g),
    // carbs get the remaining 1235 kcal = 308.75 g.
    const m = calculateMacroTargets({ calories: 2500, proteinGrams: 160, fatPercent: 25 });
    expect(m.proteinGrams).toBe(160);
    expect(m.fatGrams).toBeCloseTo(69.4444, 4);
    expect(m.carbGrams).toBeCloseTo(308.75, 4);
  });

  it("produces macros whose energy sums back to the calorie target", () => {
    const m = calculateMacroTargets({ calories: 2500, proteinGrams: 160, fatPercent: 25 });
    const total =
      m.proteinGrams * KCAL_PER_GRAM.protein +
      m.fatGrams * KCAL_PER_GRAM.fat +
      m.carbGrams * KCAL_PER_GRAM.carbs;
    expect(total).toBeCloseTo(2500, 6);
  });

  it("defaults fat to 25% of calories", () => {
    const withDefault = calculateMacroTargets({ calories: 2500, proteinGrams: 160 });
    const explicit = calculateMacroTargets({ calories: 2500, proteinGrams: 160, fatPercent: 25 });
    expect(withDefault).toEqual(explicit);
  });

  it("rejects a fat percentage outside the 20-35% guideline", () => {
    expect(() =>
      calculateMacroTargets({ calories: 2500, proteinGrams: 160, fatPercent: 10 }),
    ).toThrow(/fatPercent/);
    expect(() =>
      calculateMacroTargets({ calories: 2500, proteinGrams: 160, fatPercent: 50 }),
    ).toThrow(/fatPercent/);
  });

  it("rejects a protein and fat load that exceeds the calorie budget", () => {
    // 400 g protein = 1600 kcal, plus 25% fat = 375 kcal, exceeds 1500 kcal.
    expect(() =>
      calculateMacroTargets({ calories: 1500, proteinGrams: 400, fatPercent: 25 }),
    ).toThrow(/exceed/i);
  });

  it("rejects invalid input", () => {
    expect(() => calculateMacroTargets({ calories: 0, proteinGrams: 160 })).toThrow(/calories/);
    expect(() => calculateMacroTargets({ calories: 2500, proteinGrams: -1 })).toThrow(
      CalculationError,
    );
  });
});
