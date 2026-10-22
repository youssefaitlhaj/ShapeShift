import { describe, expect, it } from "vitest";
import { CalculationError } from "./errors.js";
import { portionNutrients, sumNutrients } from "./food.js";
import {
  LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM,
  calculateEnergyAvailability,
  ironReferenceMg,
} from "./reference.js";

/** DGE/ÖGE 2024, adults 25 to under 51, mg a day. */
describe("ironReferenceMg", () => {
  it("is 11 mg for men at any age", () => {
    expect(ironReferenceMg({ sex: "male", ageYears: 30 })).toBe(11);
    expect(ironReferenceMg({ sex: "male", ageYears: 70 })).toBe(11);
  });

  it("follows the stage for women", () => {
    expect(ironReferenceMg({ sex: "female", ageYears: 30, stage: "menstruating" })).toBe(16);
    expect(ironReferenceMg({ sex: "female", ageYears: 49, stage: "menopause" })).toBe(14);
    expect(ironReferenceMg({ sex: "female", ageYears: 30, stage: "not-menstruating" })).toBe(11);
    expect(ironReferenceMg({ sex: "female", ageYears: 30, stage: "pregnant" })).toBe(27);
    expect(ironReferenceMg({ sex: "female", ageYears: 30, stage: "breastfeeding" })).toBe(16);
  });

  it("assumes menstruation under 51 and not from 51, when no stage is given", () => {
    expect(ironReferenceMg({ sex: "female", ageYears: 50 })).toBe(16);
    expect(ironReferenceMg({ sex: "female", ageYears: 51 })).toBe(11);
  });

  it("rejects a negative age", () => {
    expect(() => ironReferenceMg({ sex: "female", ageYears: -1 })).toThrow(CalculationError);
  });
});

describe("calculateEnergyAvailability", () => {
  it("is intake minus exercise, per kg of fat-free mass", () => {
    // 2,000 kcal eaten, 500 spent training, 50 kg FFM -> 30 kcal/kg FFM, the threshold.
    expect(calculateEnergyAvailability({ intakeKcal: 2000, exerciseKcal: 500, leanMassKg: 50 })).toBeCloseTo(30, 10);
    expect(LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM).toBe(30);
  });

  it("can go negative when training outruns intake", () => {
    expect(calculateEnergyAvailability({ intakeKcal: 400, exerciseKcal: 900, leanMassKg: 50 })).toBeCloseTo(-10, 10);
  });

  it("needs a real lean mass", () => {
    expect(() => calculateEnergyAvailability({ intakeKcal: 2000, exerciseKcal: 0, leanMassKg: 0 })).toThrow(/leanMassKg/);
  });
});

describe("iron in portions and sums", () => {
  const withIron = { kcal: 348, proteinG: 13.2, carbsG: 53.3, fatG: 6.7, fiberG: 11, ironMg: 4.4 };
  const withoutIron = { kcal: 100, proteinG: 1, carbsG: 1, fatG: 1, fiberG: 1 };

  it("scales with the portion when the source states it", () => {
    expect(portionNutrients(withIron, 50).ironMg).toBeCloseTo(2.2, 10);
    expect(portionNutrients(withoutIron, 50).ironMg).toBeUndefined();
  });

  it("sums only what is known, and stays unknown when nothing is", () => {
    expect(sumNutrients([withIron, withoutIron]).ironMg).toBeCloseTo(4.4, 10);
    expect(sumNutrients([withoutIron, withoutIron]).ironMg).toBeUndefined();
  });
});
