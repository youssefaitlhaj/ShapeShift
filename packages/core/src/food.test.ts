import { describe, expect, it } from "vitest";
import { CalculationError } from "./errors.js";
import { NO_NUTRIENTS, portionNutrients, scaleFactorToTarget, sumNutrients } from "./food.js";

/** BLS 4.0, C133000 "Hafer Flocken" (oat flakes), per 100 g. */
const OATS = { kcal: 348, proteinG: 13.2, carbsG: 53.3, fatG: 6.7, fiberG: 11 };

describe("portionNutrients", () => {
  it("scales values per 100 g linearly", () => {
    const n = portionNutrients(OATS, 60);
    expect(n.kcal).toBeCloseTo(208.8, 10);
    expect(n.proteinG).toBeCloseTo(7.92, 10);
    expect(n.carbsG).toBeCloseTo(31.98, 10);
    expect(n.fatG).toBeCloseTo(4.02, 10);
    expect(n.fiberG).toBeCloseTo(6.6, 10);
  });

  it("is the per-100 g value at 100 g", () => {
    expect(portionNutrients(OATS, 100)).toEqual(OATS);
  });

  it("allows an empty portion", () => {
    expect(portionNutrients(OATS, 0)).toEqual(NO_NUTRIENTS);
  });

  it("rejects negative grams and values", () => {
    expect(() => portionNutrients(OATS, -1)).toThrow(CalculationError);
    expect(() => portionNutrients({ ...OATS, fatG: -2 }, 50)).toThrow(/fatG/);
    expect(() => portionNutrients(OATS, Number.NaN)).toThrow(/grams/);
  });
});

describe("sumNutrients", () => {
  it("adds every field", () => {
    const total = sumNutrients([portionNutrients(OATS, 50), portionNutrients(OATS, 50)]);
    for (const [key, value] of Object.entries(OATS)) {
      expect(total[key as keyof typeof total]).toBeCloseTo(value, 10);
    }
  });

  it("is zero for nothing", () => {
    expect(sumNutrients([])).toEqual(NO_NUTRIENTS);
  });
});

describe("scaleFactorToTarget", () => {
  it("is target over day", () => {
    expect(scaleFactorToTarget(2000, 2500)).toBeCloseTo(1.25, 10);
    expect(scaleFactorToTarget(2000, 1600)).toBeCloseTo(0.8, 10);
  });

  it("refuses to stretch a day beyond recognition", () => {
    expect(() => scaleFactorToTarget(2000, 700)).toThrow(CalculationError);
    expect(() => scaleFactorToTarget(2000, 5100)).toThrow(CalculationError);
  });
});
