import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// The server's own validation: a meal it rejected would stall every sync after it.
import { favoriteFoodSchema } from "../../../api/src/schemas.js";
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
    expect(table.fields).toEqual(["code", "de", "en", "kcal", "protein", "carbs", "fat", "fiber"]);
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
      per100g: { kcal: 348, proteinG: 13.2, carbsG: 53.3, fatG: 6.7, fiberG: 11 },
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

