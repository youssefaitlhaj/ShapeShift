import { describe, expect, it } from "vitest";
import { CM_PER_IN, KG_PER_LB, cmToIn, inToCm, kgToLb, lbToKg } from "./units.js";
import { CalculationError } from "./errors.js";

describe("unit constants", () => {
  it("uses the exact international definitions", () => {
    // 1 lb === 0.45359237 kg and 1 in === 2.54 cm are exact by definition.
    expect(KG_PER_LB).toBe(0.45359237);
    expect(CM_PER_IN).toBe(2.54);
  });
});

describe("mass conversion", () => {
  it("converts kg to lb", () => {
    expect(kgToLb(1)).toBeCloseTo(2.20462262, 8);
    expect(kgToLb(80)).toBeCloseTo(176.3698097, 6);
  });

  it("converts lb to kg", () => {
    expect(lbToKg(1)).toBeCloseTo(0.45359237, 10);
    expect(lbToKg(176.3698097)).toBeCloseTo(80, 6);
  });

  it("round-trips kg -> lb -> kg without drift", () => {
    for (const kg of [0.1, 1, 45.5, 80, 123.456, 250]) {
      expect(lbToKg(kgToLb(kg))).toBeCloseTo(kg, 10);
    }
  });
});

describe("length conversion", () => {
  it("converts cm to in", () => {
    expect(cmToIn(2.54)).toBeCloseTo(1, 12);
    expect(cmToIn(180)).toBeCloseTo(70.8661417, 6);
  });

  it("converts in to cm", () => {
    expect(inToCm(1)).toBe(2.54);
    expect(inToCm(70.8661417)).toBeCloseTo(180, 6);
  });

  it("round-trips cm -> in -> cm without drift", () => {
    for (const cm of [1, 38, 85, 165, 180.5, 220]) {
      expect(inToCm(cmToIn(cm))).toBeCloseTo(cm, 10);
    }
  });
});

describe("conversion input validation", () => {
  it.each([
    ["kgToLb", kgToLb],
    ["lbToKg", lbToKg],
    ["cmToIn", cmToIn],
    ["inToCm", inToCm],
  ])("%s rejects non-finite input rather than propagating NaN", (_name, fn) => {
    expect(() => fn(Number.NaN)).toThrow(CalculationError);
    expect(() => fn(Number.POSITIVE_INFINITY)).toThrow(CalculationError);
  });

  it("permits zero and negative values (deltas are legitimate)", () => {
    expect(kgToLb(0)).toBe(0);
    expect(kgToLb(-2)).toBeCloseTo(-4.40924524, 8);
    expect(cmToIn(-2.54)).toBeCloseTo(-1, 12);
  });
});
