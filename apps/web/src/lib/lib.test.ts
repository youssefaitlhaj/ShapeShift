import { describe, expect, it } from "vitest";
import { derive } from "./derive.js";
import { fmtDelta, lengthIn, lengthOut, massIn, massOut, round } from "./format.js";
import type { Entry, Phase, ReadyProfile } from "../storage/types.js";
import { checkBirthDate } from "./birthDate.js";

const profile: ReadyProfile = {
  sex: "male",
  birthDate: "1994-06-15",
  heightCm: 180,
  unitSystem: "metric",
};

// Goal and activity level moved off Profile onto Phase; derive() now takes both.
const phase: Phase = {
  id: "p1",
  name: "Cut",
  goal: "cut",
  activityLevel: "moderate",
  startedAt: "2020-01-01",
};

const fullEntry: Entry = {
  id: "e1",
  recordedAt: "2026-08-13",
  weightKg: 80,
  neckCm: 38,
  waistCm: 85,
};

describe("derive", () => {
  it("produces the same figures as the engine for a complete entry", () => {
    const d = derive(profile, phase, fullEntry);
    expect(d.ageYears).toBe(32);
    expect(d.bmi).toBeCloseTo(24.6914, 4);
    expect(d.bmiCategory).toBe("normal");
    expect(d.bodyFatPercent).toBeCloseTo(16.1066, 4);
    expect(d.leanMassKg).toBeCloseTo(67.1147, 4);
    expect(d.fatMassKg).toBeCloseTo(12.8853, 4);
    expect(d.normalizedFfmi).toBeCloseTo(20.7144, 4);
    expect(d.bmrEquation).toBe("katch-mcardle");
    expect(d.bmrKcal).toBeCloseTo(1819.6775, 3);
  });

  it("falls back to Mifflin-St Jeor when circumferences are missing", () => {
    const d = derive(profile, phase, { id: "e2", recordedAt: "2026-08-13", weightKg: 80 });
    expect(d.bmrEquation).toBe("mifflin-st-jeor");
    // Age 32 at this entry date: 10*80 + 6.25*180 - 5*32 + 5 = 1770.
    // (The widely published 1780 example is the same body at age 30.)
    expect(d.bmrKcal).toBeCloseTo(1770, 6);
    expect(d.bodyFatPercent).toBeUndefined();
    expect(d.missing).toEqual(["neck", "waist"]);
  });

  it("asks a female profile for a hip measurement", () => {
    const d = derive({ ...profile, sex: "female" }, phase, { id: "e3", recordedAt: "2026-08-13", weightKg: 65, neckCm: 32, waistCm: 72 },
    );
    expect(d.missing).toEqual(["hip"]);
    expect(d.bodyFatPercent).toBeUndefined();
  });

  it("reports impossible measurements instead of rendering NaN", () => {
    const d = derive(profile, phase, {
      id: "e4",
      recordedAt: "2026-08-13",
      weightKg: 80,
      neckCm: 90,
      waistCm: 85,
    });
    expect(d.bodyFatPercent).toBeUndefined();
    expect(d.bodyFatError).toMatch(/waist/i);
    // The rest of the entry still computes -- one bad field doesn't blank the page.
    expect(d.bmi).toBeCloseTo(24.6914, 4);
  });

  it("recalculates age from the entry's own date, not today", () => {
    const older = derive(profile, phase, { ...fullEntry, recordedAt: "2020-08-13" });
    expect(older.ageYears).toBe(26);
    // A younger age means a higher Mifflin-St Jeor BMR, so history stays correct.
    expect(derive(profile, phase, { ...fullEntry, recordedAt: "2020-01-01" }).ageYears).toBe(25);
  });

  it("uses the lean-mass protein range only when lean mass is known", () => {
    expect(derive(profile, phase, fullEntry).protein.basis).toBe("lean_mass");
    expect(
      derive(profile, phase, { id: "e5", recordedAt: "2026-08-13", weightKg: 80 }).protein.basis,
    ).toBe("bodyweight");
  });

  it("returns macros whose energy adds back to the calorie target", () => {
    const d = derive(profile, phase, fullEntry);
    const total = d.macros.proteinGrams * 4 + d.macros.fatGrams * 9 + d.macros.carbGrams * 4;
    expect(total).toBeCloseTo(d.calorieTargetKcal, 6);
  });
});

describe("display conversions", () => {
  it("leaves metric values untouched", () => {
    expect(massOut(80, "metric")).toBe(80);
    expect(massIn(80, "metric")).toBe(80);
    expect(lengthOut(180, "metric")).toBe(180);
    expect(lengthIn(180, "metric")).toBe(180);
  });

  it("round-trips imperial input back to the same metric value", () => {
    for (const kg of [50, 80.5, 123.4]) {
      expect(massIn(massOut(kg, "imperial"), "imperial")).toBeCloseTo(kg, 10);
    }
    for (const cm of [38, 85.5, 180]) {
      expect(lengthIn(lengthOut(cm, "imperial"), "imperial")).toBeCloseTo(cm, 10);
    }
  });

  it("converts to recognisable imperial figures", () => {
    expect(round(massOut(80, "imperial"))).toBeCloseTo(176.4, 1);
    expect(round(lengthOut(180, "imperial"))).toBeCloseTo(70.9, 1);
  });
});

describe("fmtDelta", () => {
  it("signs the change explicitly", () => {
    expect(fmtDelta(0.4)).toBe("+0.4");
    expect(fmtDelta(-0.4)).toBe("−0.4");
    expect(fmtDelta(0)).toBe("±0");
  });

  it("honours the requested precision so small real changes are not shown as zero", () => {
    // A waist-to-height ratio moves by ~0.003 between entries. At one decimal
    // place that reads as "no change", which would be a lie.
    expect(fmtDelta(-0.0034, 1)).toBe("±0");
    expect(fmtDelta(-0.0034, 3)).toBe("−0.003");
  });
});

describe("checkBirthDate", () => {
  /** Builds a date exactly `years` before today, offset by `days`. */
  function birthdayAgo(years: number, days = 0): string {
    const d = new Date();
    d.setUTCFullYear(d.getUTCFullYear() - years);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  it("accepts an ordinary adult date of birth", () => {
    expect(checkBirthDate("1991-01-01")).toBeNull();
  });

  it("rejects the empty field", () => {
    expect(checkBirthDate("")).toMatch(/date of birth/i);
  });

  /*
   * The bug this guards: a year mis-picked in the calendar produced a date in
   * the current year, which is well-formed, derives an age of 0, and threw out
   * of the render -- blanking the whole app.
   */
  it("rejects a date in the current year", () => {
    expect(checkBirthDate(birthdayAgo(0))).toMatch(/16 and up/);
  });

  it("rejects an implausible year far in the past", () => {
    expect(checkBirthDate("1823-04-05")).toMatch(/check the year/i);
  });

  it("accepts someone who has just turned 16", () => {
    expect(checkBirthDate(birthdayAgo(16, -1))).toBeNull();
  });

  it("rejects someone a day short of 16", () => {
    expect(checkBirthDate(birthdayAgo(16, 1))).not.toBeNull();
  });
});
