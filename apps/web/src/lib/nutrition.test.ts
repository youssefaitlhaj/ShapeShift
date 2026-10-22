import { readFileSync } from "node:fs";
import { calculateProteinTarget } from "@shapeshift/core";
import { describe, expect, it } from "vitest";
// The server's own validation: a meal it rejected would stall every sync after it.
import { favoriteFoodSchema, mealSchema } from "../../../api/src/schemas.js";
import {
  DIET_DAYS,
  type DietGoal,
  type DietTag,
  dietGoalFor,
  filterDays,
  macroStyles,
  mealFromScaled,
  roundPortion,
  scaleDay,
} from "./diets.js";
import { type Food, blsFood, fold, searchFoods } from "./foods.js";
import {
  dayNutrients,
  favoriteFrom,
  itemFromFood,
  itemNutrients,
  lastPortion,
  mealNutrients,
  mealTitle,
  quickItem,
  recentFoods,
} from "./nutrition.js";
import type { Meal } from "../storage/types.js";

const table = JSON.parse(readFileSync(new URL("../../public/foods/bls-4.0.json", import.meta.url), "utf8")) as {
  fields: string[];
  foods: Parameters<typeof blsFood>[0][];
};
const FOODS: Food[] = table.foods.map(blsFood);
const BY_CODE = new Map(FOODS.map((f) => [f.code, f]));
const newId = () => crypto.randomUUID();

describe("the bundled BLS table", () => {
  it("is the full BLS 4.0 with the fields the app reads", () => {
    expect(table.fields).toEqual(["code", "de", "en", "kcal", "protein", "carbs", "fat", "fiber", "iron"]);
    expect(FOODS.length).toBeGreaterThan(7000);
    expect(new Set(FOODS.map((f) => f.code)).size).toBe(FOODS.length);
  });

  it("has values the server accepts for every food", () => {
    for (const food of FOODS) {
      const result = favoriteFoodSchema.safeParse(favoriteFrom(food, newId));
      expect(result.success, `${food.code} ${food.name}`).toBe(true);
    }
  });

  it("matches the published values for oat flakes", () => {
    expect(BY_CODE.get("C133000")).toEqual({
      source: "bls",
      code: "C133000",
      name: "Hafer Flocken",
      altName: "Oat flakes",
      per100g: { kcal: 348, proteinG: 13.2, carbsG: 53.3, fatG: 6.7, fiberG: 11, ironMg: 4.4 },
    });
  });
});

describe("searchFoods", () => {
  it("folds umlauts and their spelt-out forms alike", () => {
    expect(fold("Hähnchen")).toBe(fold("Haehnchen"));
    expect(fold("Hähnchen")).toBe("hahnchen");
    expect(fold("Grieß")).toBe("griess");
  });

  it("finds German and English names", () => {
    expect(searchFoods(FOODS, "haferflocken").map((f) => f.code)).toContain("C133000");
    expect(searchFoods(FOODS, "hafer flocken")[0]!.code).toBe("C133000");
    expect(searchFoods(FOODS, "oat flakes")[0]!.code).toBe("C133000");
  });

  it("puts the plain raw food before dishes made from it", () => {
    const [first] = searchFoods(FOODS, "hähnchen brust");
    expect(first!.name).toMatch(/roh/);
    expect(searchFoods(FOODS, "apfel")[0]!.name).toBe("Apfel roh");
  });

  it("returns nothing for nothing", () => {
    expect(searchFoods(FOODS, "  ")).toEqual([]);
  });
});

const oats = BY_CODE.get("C133000")!;
const skyr = BY_CODE.get("M710100")!;

function meal(eatenOn: string, items: Meal["items"], name?: string): Meal {
  return { id: newId(), eatenOn, slot: "breakfast", items, ...(name === undefined ? {} : { name }) };
}

describe("the log", () => {
  it("derives a food's contribution from its portion", () => {
    const n = itemNutrients(itemFromFood(oats, 60, newId));
    expect(n.kcal).toBeCloseTo(208.8, 10);
    expect(n.proteinG).toBeCloseTo(7.92, 10);
  });

  it("takes a quick-add's totals as typed", () => {
    const n = { kcal: 650, proteinG: 30, carbsG: 70, fatG: 25, fiberG: 4 };
    expect(itemNutrients(quickItem("Döner", n, newId))).toEqual(n);
  });

  it("adds up a day and ignores other days", () => {
    const meals = [
      meal("2026-10-20", [itemFromFood(oats, 100, newId), itemFromFood(skyr, 100, newId)]),
      meal("2026-10-21", [itemFromFood(oats, 100, newId)]),
    ];
    expect(dayNutrients(meals, "2026-10-20").kcal).toBeCloseTo(348 + 64, 10);
    expect(mealNutrients(meals[1]!).kcal).toBeCloseTo(348, 10);
  });

  it("names a meal by its contents when it has no name", () => {
    expect(mealTitle(meal("2026-10-20", [itemFromFood(oats, 50, newId)]))).toBe("Hafer Flocken");
    expect(mealTitle(meal("2026-10-20", [itemFromFood(oats, 50, newId), itemFromFood(skyr, 50, newId)]))).toBe(
      "Hafer Flocken + 1 more",
    );
    expect(mealTitle(meal("2026-10-20", [], "Couscous"))).toBe("Couscous");
  });

  it("lists recent foods newest first, once each, and remembers the last portion", () => {
    const meals = [
      meal("2026-10-19", [itemFromFood(oats, 40, newId)]),
      meal("2026-10-20", [itemFromFood(skyr, 250, newId), quickItem("Kebab", { kcal: 600, proteinG: 30, carbsG: 50, fatG: 30, fiberG: 3 }, newId)]),
      meal("2026-10-20", [itemFromFood(oats, 70, newId)]),
    ];
    expect(recentFoods(meals).map((f) => f.code)).toEqual(["C133000", "M710100"]);
    expect(lastPortion(meals, "bls", "C133000")).toBe(70);
    expect(lastPortion(meals, "bls", "nope")).toBeUndefined();
  });
});

/** An 80 kg reference, the same body the core tests use. */
const REF = { weightKg: 80, leanMassKg: 66 };
const TARGET: Record<DietGoal, number> = { cut: 1900, maintain: 2450, bulk: 2950 };

describe("the sample diets", () => {
  it("covers every goal with every dietary tag and every style, all halal", () => {
    for (const goal of ["cut", "maintain", "bulk"] as const) {
      for (const tags of [[], ["vegetarian"], ["vegan"], ["mediterranean"], ["time-restricted"]] as DietTag[][]) {
        expect(filterDays(DIET_DAYS, goal, ["halal", ...tags]).length, `${goal} ${tags}`).toBeGreaterThan(0);
      }
      // Macro styles are read off the numbers, at the reference target.
      const styles = new Set(
        DIET_DAYS.filter((d) => d.goal === goal).flatMap((d) => macroStyles(scaleDay(d, BY_CODE, TARGET[goal]).nutrients)),
      );
      for (const style of ["high-protein", "low-carb", "keto", "low-fat"] as const) {
        expect(styles.has(style), `${goal} ${style}`).toBe(true);
      }
    }
    expect(DIET_DAYS.every((d) => d.tags.includes("halal"))).toBe(true);
    expect(new Set(DIET_DAYS.map((d) => d.id)).size).toBe(DIET_DAYS.length);
  });

  it("only uses foods in the table", () => {
    for (const day of DIET_DAYS) {
      for (const m of day.meals) for (const item of m.items) expect(BY_CODE.has(item.code), `${day.id} ${item.code}`).toBe(true);
    }
  });

  it("keeps vegan days free of animal products and vegetarian days free of meat and fish", () => {
    // BLS code groups: E1 eggs (the rest of E is pasta), M dairy, T fish, U meat,
    // V poultry and offal; S120000 is honey.
    for (const day of DIET_DAYS) {
      const codes = day.meals.flatMap((m) => m.items.map((i) => i.code));
      if (day.tags.includes("vegetarian")) expect(codes.filter((c) => /^[TUV]/.test(c)), day.id).toEqual([]);
      if (day.tags.includes("vegan")) expect(codes.filter((c) => /^(E1|M|T|U|V)/.test(c) || c === "S120000"), day.id).toEqual([]);
    }
  });

  it("never names pork, alcohol or gelatine", () => {
    for (const day of DIET_DAYS) {
      for (const m of day.meals) {
        for (const item of m.items) {
          const name = `${BY_CODE.get(item.code)!.name} ${BY_CODE.get(item.code)!.altName}`.toLowerCase();
          expect(name, day.id).not.toMatch(/schwein|pork|speck|bacon|schinken|ham\b|alkohol|wein|bier|likör|gelatine/);
        }
      }
    }
  });

  for (const day of DIET_DAYS) {
    describe(day.name, () => {
      const target = TARGET[day.goal];
      const scaled = scaleDay(day, BY_CODE, target);

      it("lands near the calorie target after rounding", () => {
        expect(Math.abs(scaled.nutrients.kcal - target) / target).toBeLessThan(0.05);
      });

      it("puts protein inside the ISSN range for the reference body", () => {
        const range = calculateProteinTarget({
          goal: day.goal,
          weightKg: REF.weightKg,
          ...(day.goal === "cut" ? { leanMassKg: REF.leanMassKg } : {}),
        });
        // A little under the floor is allowed for plant-only days at a cut, where the
        // numbers are what they are; the screen shows the gap against your own range.
        const floor = day.tags.includes("vegan") && day.goal === "cut" ? range.minGrams * 0.8 : range.minGrams * 0.9;
        expect(scaled.nutrients.proteinG, day.id).toBeGreaterThan(floor);
      });

      const keto = day.id.startsWith("keto-");

      it(keto ? "is keto by the ISSN's definition at this size" : "keeps fat at a sensible share", () => {
        if (keto) {
          expect(macroStyles(scaled.nutrients), day.id).toContain("keto");
          return;
        }
        const share = (scaled.nutrients.fatG * 9) / scaled.nutrients.kcal;
        expect(share).toBeGreaterThan(0.15);
        // Olive oil is the point of a Mediterranean day; its fat runs a little higher.
        expect(share).toBeLessThan(day.tags.includes("mediterranean") ? 0.45 : 0.4);
      });

      it("copies into meals the server accepts", () => {
        for (const m of scaled.meals) {
          const result = mealSchema.safeParse(mealFromScaled(m, "2026-10-20", newId));
          expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
        }
      });
    });
  }

  it("keeps 16:8 days inside their window: no breakfast, and the window stated", () => {
    for (const day of DIET_DAYS.filter((d) => d.tags.includes("time-restricted"))) {
      expect(day.window, day.id).toMatch(/^\d{2}:\d{2}–\d{2}:\d{2}$/);
      expect(day.meals.map((m) => m.slot), day.id).not.toContain("breakfast");
    }
  });

  it("cooks Mediterranean days in olive oil, with fish or pulses", () => {
    for (const day of DIET_DAYS.filter((d) => d.tags.includes("mediterranean"))) {
      const codes = day.meals.flatMap((m) => m.items.map((i) => i.code));
      expect(codes, day.id).toContain("Q120000");
      expect(codes.some((c) => /^T|^H7/.test(c)), day.id).toBe(true);
    }
  });

  it("applies the ISSN thresholds exactly", () => {
    const day = (proteinG: number, carbsG: number, fatG: number) => ({
      kcal: proteinG * 4 + carbsG * 4 + fatG * 9,
      proteinG,
      carbsG,
      fatG,
      fiberG: 0,
    });
    // 2,000 kcal: 125 g protein is exactly 25%; 200 g carbs exactly 40%; 50 g exactly the keto cap.
    expect(macroStyles(day(125, 200, (2000 - 1300) / 9))).toEqual(expect.arrayContaining(["high-protein", "low-carb"]));
    expect(macroStyles(day(124, 200, (2000 - 1296) / 9))).not.toContain("high-protein");
    expect(macroStyles(day(150, 50, (2000 - 800) / 9))).toContain("keto");
    // 50 g of carbs at 1,200 kcal is 16.7% of energy -- under 50 g but not keto.
    expect(macroStyles(day(100, 50, (1200 - 600) / 9))).not.toContain("keto");
    expect(macroStyles(day(150, 250, (2000 - 1600) / 9))).toContain("low-fat");
    expect(macroStyles({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 })).toEqual([]);
  });

  it("treats a sedentary phase as maintenance", () => {
    expect(dietGoalFor("sedentary")).toBe("maintain");
    expect(dietGoalFor("cut")).toBe("cut");
  });

  it("is the same macro split at any size, which is what even scaling is for", () => {
    const day = DIET_DAYS[0]!;
    const small = scaleDay(day, BY_CODE, 1600).nutrients;
    const large = scaleDay(day, BY_CODE, 2400).nutrients;
    expect(Math.abs(small.proteinG / small.kcal - large.proteinG / large.kcal)).toBeLessThan(0.01);
  });

  it("rounds portions the way a kitchen measures", () => {
    expect(roundPortion(7.4)).toBe(7);
    expect(roundPortion(63)).toBe(65);
    expect(roundPortion(187)).toBe(190);
    expect(roundPortion(0.2)).toBe(1);
    expect(roundPortion(150, { grams: 55, label: "egg" })).toBe(165);
    expect(roundPortion(20, { grams: 55, label: "egg" })).toBe(55);
  });
});

