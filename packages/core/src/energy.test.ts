import { describe, expect, it } from "vitest";
import { calculateAgeYears } from "./age.js";
import {
  ACTIVITY_MULTIPLIERS,
  calculateBmrKatchMcArdle,
  calculateBmrMifflinStJeor,
  calculateCalorieTarget,
  calculateTdee,
  selectBmr,
} from "./energy.js";
import { CalculationError } from "./errors.js";

/**
 * Mifflin-St Jeor:
 *   Men:   BMR = 10*kg + 6.25*cm - 5*age + 5
 *   Women: BMR = 10*kg + 6.25*cm - 5*age - 161
 * Katch-McArdle: BMR = 370 + 21.6 * lean mass (kg)
 * https://www.omnicalculator.com/health/bmr
 */
describe("calculateBmrMifflinStJeor", () => {
  it("reproduces the published worked example for a 30 y male, 80 kg, 180 cm", () => {
    // (10*80) + (6.25*180) - (5*30) + 5 = 800 + 1125 - 150 + 5 = 1780
    expect(
      calculateBmrMifflinStJeor({ sex: "male", weightKg: 80, heightCm: 180, ageYears: 30 }),
    ).toBeCloseTo(1780, 10);
  });

  it("computes the female variant", () => {
    // (10*65) + (6.25*165) - (5*28) - 161 = 650 + 1031.25 - 140 - 161 = 1380.25
    expect(
      calculateBmrMifflinStJeor({ sex: "female", weightKg: 65, heightCm: 165, ageYears: 28 }),
    ).toBeCloseTo(1380.25, 10);
  });

  it("differs by exactly 166 between sexes at identical body size", () => {
    // The only difference between the two equations is +5 vs -161.
    const male = calculateBmrMifflinStJeor({
      sex: "male",
      weightKg: 70,
      heightCm: 170,
      ageYears: 35,
    });
    const female = calculateBmrMifflinStJeor({
      sex: "female",
      weightKg: 70,
      heightCm: 170,
      ageYears: 35,
    });
    expect(male - female).toBeCloseTo(166, 10);
  });

  it("rejects invalid input", () => {
    expect(() =>
      calculateBmrMifflinStJeor({ sex: "male", weightKg: 0, heightCm: 180, ageYears: 30 }),
    ).toThrow(/weightKg/);
    expect(() =>
      calculateBmrMifflinStJeor({ sex: "male", weightKg: 80, heightCm: 180, ageYears: -1 }),
    ).toThrow(/ageYears/);
    expect(() =>
      calculateBmrMifflinStJeor({ sex: "male", weightKg: 80, heightCm: Number.NaN, ageYears: 30 }),
    ).toThrow(CalculationError);
  });
});

describe("calculateBmrKatchMcArdle", () => {
  it("matches hand-computed values", () => {
    // 370 + 21.6 * 67.1147 = 370 + 1449.677 = 1819.6775
    expect(calculateBmrKatchMcArdle(67.1147)).toBeCloseTo(1819.6775, 3);
    expect(calculateBmrKatchMcArdle(48.1702)).toBeCloseTo(1410.476, 3);
  });

  it("rejects invalid input", () => {
    expect(() => calculateBmrKatchMcArdle(0)).toThrow(/leanMassKg/);
    expect(() => calculateBmrKatchMcArdle(Number.NaN)).toThrow(CalculationError);
  });
});

describe("selectBmr", () => {
  it("prefers Katch-McArdle when lean mass is known, and says so", () => {
    const result = selectBmr({
      sex: "male",
      weightKg: 80,
      heightCm: 180,
      ageYears: 30,
      leanMassKg: 67.1147,
    });
    expect(result.equation).toBe("katch-mcardle");
    expect(result.kcal).toBeCloseTo(1819.6775, 3);
  });

  it("falls back to Mifflin-St Jeor when lean mass is unknown, and says so", () => {
    const result = selectBmr({ sex: "male", weightKg: 80, heightCm: 180, ageYears: 30 });
    expect(result.equation).toBe("mifflin-st-jeor");
    expect(result.kcal).toBeCloseTo(1780, 10);
  });
});

describe("activity multipliers", () => {
  it("uses the standard published multipliers", () => {
    expect(ACTIVITY_MULTIPLIERS).toEqual({
      sedentary: 1.2,
      light: 1.375,
      moderate: 1.55,
      very: 1.725,
      extra: 1.9,
    });
  });
});

describe("calculateTdee", () => {
  it("multiplies BMR by the activity factor", () => {
    expect(calculateTdee(1780, "sedentary")).toBeCloseTo(2136, 10);
    expect(calculateTdee(1780, "moderate")).toBeCloseTo(2759, 10);
    expect(calculateTdee(1780, "extra")).toBeCloseTo(3382, 10);
  });

  it("increases monotonically with activity level", () => {
    const levels = ["sedentary", "light", "moderate", "very", "extra"] as const;
    const values = levels.map((l) => calculateTdee(1780, l));
    for (let i = 1; i < values.length; i += 1) {
      expect(values[i]!).toBeGreaterThan(values[i - 1]!);
    }
  });

  it("rejects invalid input", () => {
    expect(() => calculateTdee(0, "moderate")).toThrow(/bmrKcal/);
    expect(() => calculateTdee(Number.NaN, "moderate")).toThrow(CalculationError);
  });
});

describe("calculateCalorieTarget", () => {
  it("applies a 20% deficit for a cut", () => {
    expect(calculateCalorieTarget(2759, "cut")).toBeCloseTo(2207.2, 6);
  });

  it("leaves maintenance unchanged", () => {
    expect(calculateCalorieTarget(2759, "maintain")).toBe(2759);
  });

  it("applies a 10% surplus for a lean bulk", () => {
    expect(calculateCalorieTarget(2759, "bulk")).toBeCloseTo(3034.9, 6);
  });

  it("rejects invalid input", () => {
    expect(() => calculateCalorieTarget(-1, "cut")).toThrow(CalculationError);
  });
});

/*
 * Regression: age 0 used to throw, which blanked the entire web app.
 *
 * calculateAgeYears returns 0 for anyone in their first year, so a birth date
 * mistyped as the current year produced a legitimate 0 that this equation
 * rejected. The exception escaped the Dashboard render and React unmounted the
 * whole tree. An equation must accept every value its own age helper can emit.
 */
describe("calculateBmrMifflinStJeor with age 0", () => {
  it("accepts an age of 0 rather than throwing", () => {
    expect(() =>
      calculateBmrMifflinStJeor({ sex: "male", weightKg: 80, heightCm: 180, ageYears: 0 }),
    ).not.toThrow();
  });

  it("computes the equation with no age term subtracted", () => {
    // 10*80 + 6.25*180 - 5*0 + 5 = 800 + 1125 + 5
    expect(
      calculateBmrMifflinStJeor({ sex: "male", weightKg: 80, heightCm: 180, ageYears: 0 }),
    ).toBeCloseTo(1930, 6);
  });

  it("still rejects a negative age", () => {
    expect(() =>
      calculateBmrMifflinStJeor({ sex: "female", weightKg: 65, heightCm: 165, ageYears: -0.5 }),
    ).toThrow(/ageYears/);
  });

  it("accepts every age calculateAgeYears can return for a same-year birth date", () => {
    const born = new Date("2026-08-11T00:00:00Z");
    const measured = new Date("2026-08-29T00:00:00Z");
    const ageYears = calculateAgeYears(born, measured);
    expect(ageYears).toBe(0);
    expect(() =>
      selectBmr({ sex: "male", weightKg: 80, heightCm: 180, ageYears }),
    ).not.toThrow();
  });
});
