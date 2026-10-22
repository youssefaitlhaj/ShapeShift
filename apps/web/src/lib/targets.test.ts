import { describe, expect, it } from "vitest";
// The server's validation, so a profile the app writes is one sync will accept.
import { profileSchema } from "../../../api/src/schemas.js";
import { isLowEnergyAvailability, nutritionTargets } from "./targets.js";
import type { Entry, Phase, ReadyProfile } from "../storage/types.js";

const TODAY = "2026-10-22";
const woman: ReadyProfile = { sex: "female", birthDate: "1994-06-15", heightCm: 168, unitSystem: "metric" };
const man: ReadyProfile = { sex: "male", birthDate: "1994-06-15", heightCm: 180, unitSystem: "metric" };
const cut: Phase = { id: "p", name: "Cut", goal: "cut", activityLevel: "moderate", startedAt: "2026-10-01" };
const maintain: Phase = { ...cut, goal: "maintain" };

/** With neck and waist (and hip for her), so body fat and lean mass are known. */
const herEntry: Entry = { id: "e", recordedAt: "2026-10-20", weightKg: 62, neckCm: 32, waistCm: 72, hipCm: 96 };
const hisEntry: Entry = { id: "e", recordedAt: "2026-10-20", weightKg: 82, neckCm: 39, waistCm: 86 };

describe("nutritionTargets", () => {
  it("sets iron by sex and stage", () => {
    expect(nutritionTargets(man, cut, hisEntry, TODAY).ironMg).toBe(11);
    expect(nutritionTargets(woman, cut, herEntry, TODAY).ironMg).toBe(16);
    expect(nutritionTargets({ ...woman, femaleStage: "not-menstruating" }, cut, herEntry, TODAY).ironMg).toBe(11);
    expect(nutritionTargets({ ...woman, femaleStage: "menopause" }, cut, herEntry, TODAY).ironMg).toBe(14);
  });

  it("ignores a stage on a man's profile", () => {
    const t = nutritionTargets({ ...man, femaleStage: "pregnant" }, cut, hisEntry, TODAY);
    expect(t.ironMg).toBe(11);
    expect(t.paused).toBeUndefined();
    expect(t.derived).not.toBeNull();
  });

  it("pauses calorie targets in pregnancy and breastfeeding, and still sets iron", () => {
    const pregnant = nutritionTargets({ ...woman, femaleStage: "pregnant" }, cut, herEntry, TODAY);
    expect(pregnant).toEqual({ derived: null, paused: "pregnant", ironMg: 27 });
    const feeding = nutritionTargets({ ...woman, femaleStage: "breastfeeding" }, cut, herEntry, TODAY);
    expect(feeding.paused).toBe("breastfeeding");
    expect(feeding.ironMg).toBe(16);
  });

  it("has no targets and no energy availability without a weight", () => {
    const t = nutritionTargets(woman, cut, null, TODAY);
    expect(t.derived).toBeNull();
    expect(t.energyAvailability).toBeUndefined();
  });

  it("estimates energy availability from the target, exercise and lean mass", () => {
    const t = nutritionTargets(man, cut, hisEntry, TODAY);
    const d = t.derived!;
    const exercise = d.tdeeKcal - 1.2 * d.bmrKcal;
    expect(t.exerciseKcal).toBeCloseTo(exercise, 6);
    expect(t.energyAvailability).toBeCloseTo((d.calorieTargetKcal - exercise) / d.leanMassKg!, 6);
  });

  it("needs lean mass for energy availability, since it is defined per kg of it", () => {
    const { neckCm: _n, waistCm: _w, ...weightOnly } = hisEntry;
    expect(nutritionTargets(man, cut, weightOnly, TODAY).energyAvailability).toBeUndefined();
  });

  it("flags a moderately active cut as low, and maintenance as not", () => {
    // A 20% deficit with training on top usually lands under 30 -- the honest result.
    expect(isLowEnergyAvailability(nutritionTargets(man, cut, hisEntry, TODAY))).toBe(true);
    expect(isLowEnergyAvailability(nutritionTargets(man, maintain, hisEntry, TODAY))).toBe(false);
  });
});

describe("the female stage on the wire", () => {
  it("is accepted by the server for every option, and refused when made up", () => {
    for (const femaleStage of ["menstruating", "menopause", "not-menstruating", "pregnant", "breastfeeding"] as const) {
      expect(profileSchema.safeParse({ ...woman, femaleStage }).success, femaleStage).toBe(true);
    }
    expect(profileSchema.safeParse({ ...woman, femaleStage: "other" }).success).toBe(false);
  });
});
