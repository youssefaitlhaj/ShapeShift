import { describe, expect, it } from "vitest";
import { addDays } from "../lib/nutrition.js";
import { generateDemoData } from "./generate.js";
import { NUTRITION_DAYS } from "./meals.js";
import { loadTestFoods } from "./testFoods.js";

const foods = loadTestFoods();
const TODAY = "2026-11-21";
const snap = generateDemoData(TODAY, foods);

describe("generateDemoData", () => {
  it("is deterministic", () => {
    expect(generateDemoData(TODAY, foods)).toEqual(snap);
  });

  it("fills every record type", () => {
    for (const k of [
      "phases",
      "entries",
      "plans",
      "workouts",
      "meals",
      "savedMeals",
      "favoriteFoods",
      "drinks",
      "drinkLogs",
      "supplements",
      "supplementLogs",
    ] as const) {
      expect(snap[k].length, k).toBeGreaterThan(0);
    }
    expect(snap.profile).not.toBeNull();
  });

  it("stamps every record with a fixed time, never a tombstone", () => {
    const stamp = `${TODAY}T00:00:00.000Z`;
    expect(snap.profile!.updatedAt).toBe(stamp);
    for (const r of [...snap.entries, ...snap.meals, ...snap.supplementLogs]) {
      expect(r.updatedAt).toBe(stamp);
      expect(r.deleted).toBeUndefined();
    }
  });

  it("uses only BLS foods that exist", () => {
    for (const m of snap.meals) {
      for (const i of m.items) {
        expect(i.source).toBe("bls");
        expect(foods.has(i.code!)).toBe(true);
      }
    }
  });

  it("logs meals for the last eight weeks, ending today", () => {
    const days = new Set(snap.meals.map((m) => m.eatenOn));
    expect(days.size).toBe(NUTRITION_DAYS);
    expect([...days].sort()[0]).toBe(addDays(TODAY, -(NUTRITION_DAYS - 1)));
  });

  it("logs only breakfast and lunch today", () => {
    expect(new Set(snap.meals.filter((m) => m.eatenOn === TODAY).map((m) => m.slot))).toEqual(
      new Set(["breakfast", "lunch"]),
    );
  });

  it("eats near the bulk's calorie target on a full day", () => {
    const yesterday = addDays(TODAY, -1);
    const kcal = snap.meals
      .filter((m) => m.eatenOn === yesterday)
      .flatMap((m) => m.items)
      .reduce((sum, i) => sum + (i.per100g!.kcal * i.grams!) / 100, 0);
    expect(kcal).toBeGreaterThan(2400);
    expect(kcal).toBeLessThan(3600);
  });

  it("keeps two saved meals and six favourites drawn from the log", () => {
    expect(snap.savedMeals.map((m) => m.name).sort()).toEqual(["Post-workout", "Usual breakfast"]);
    expect(snap.favoriteFoods).toHaveLength(6);
    const logged = new Set(snap.meals.flatMap((m) => m.items.map((i) => i.code)));
    for (const f of snap.favoriteFoods) expect(logged.has(f.code)).toBe(true);
  });

  it("mixes the oat flat white from espresso and oat drink", () => {
    const flat = snap.drinks.find((d) => d.name === "Oat flat white")!;
    expect(flat.servingMl).toBe(200);
    expect(flat.caffeineMgPer100ml).toBeCloseTo((133 * 30) / 200, 5);
    expect(flat.per100ml.kcal).toBeCloseTo((9 * 30 + 29 * 170) / 200, 5);
  });

  it("drinks water and one coffee so far today", () => {
    const today = snap.drinkLogs.filter((l) => l.drunkOn === TODAY);
    expect(today.map((l) => l.name).sort()).toEqual(["Coffee", "Water bottle"]);
  });

  it("has a magnesium dose every second day", () => {
    const mg = snap.supplements.find((s) => s.name === "Magnesium")!;
    expect(mg.plan[0]!.everyDays).toBe(2);
  });

  it("ticks today's morning doses only", () => {
    const today = snap.supplementLogs
      .filter((l) => l.takenOn === TODAY)
      .map((l) => l.name)
      .sort();
    expect(today).toEqual(["Creatine", "Vitamin D3"]);
  });

  it("ticks evening doses too once the evening has come", () => {
    const late = generateDemoData(TODAY, foods, "21:30");
    const names = late.supplementLogs.filter((l) => l.takenOn === TODAY).map((l) => l.name);
    expect(names).toContain("Omega-3");
  });

  it("takes about nine in ten doses before today", () => {
    const past = snap.supplementLogs.filter((l) => l.takenOn < TODAY && l.name === "Creatine");
    expect(past.length / (NUTRITION_DAYS - 1)).toBeGreaterThan(0.8);
    expect(past.length / (NUTRITION_DAYS - 1)).toBeLessThan(1);
  });

  it("stays under the size budget", () => {
    expect(JSON.stringify(snap).length).toBeLessThan(1_000_000);
  });

  it("carries nothing personal", () => {
    expect(JSON.stringify(snap)).not.toMatch(/@/);
    expect(snap.profile).not.toHaveProperty("avatar");
  });
});
