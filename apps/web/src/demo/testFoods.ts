import { readFileSync } from "node:fs";
import { type Food, blsFood } from "../lib/foods.js";

/** Test-only: the real BLS table from public/, keyed by code, read once. */
let cached: Map<string, Food> | null = null;

export function loadTestFoods(): Map<string, Food> {
  if (cached !== null) return cached;
  const body = JSON.parse(
    readFileSync(new URL("../../public/foods/bls-4.0.json", import.meta.url), "utf8"),
  ) as { foods: Parameters<typeof blsFood>[0][] };
  cached = new Map(body.foods.map((row) => {
    const food = blsFood(row);
    return [food.code, food] as const;
  }));
  return cached;
}
