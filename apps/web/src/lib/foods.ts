import type { Nutrients } from "@shapeshift/core";
import { ApiError, request } from "../api.js";

/**
 * Finding foods: generic ones in the German national food table, packaged ones
 * by barcode or name in Open Food Facts.
 *
 * The BLS ships with the app (public/foods, built by scripts/build-bls.py) and
 * is searched in the browser, so looking up "Haferflocken" works on a train
 * with no signal. Products need the network; one scanned before is remembered
 * on this device so scanning it again offline still works.
 */

export interface Food {
  source: "bls" | "off";
  /** BLS code or barcode. */
  code: string;
  name: string;
  /** The other language's name, for BLS foods: German first, English here. */
  altName?: string;
  brand?: string;
  per100g: Nutrients;
  servingLabel?: string;
  servingGrams?: number;
  /** Drinks only: a serving, or the can or bottle, in ml. */
  servingMl?: number;
  /** Drinks only, and only when the label states it. */
  caffeineMgPer100?: number;
}

/** As published: [code, German, English, kcal, protein, carbs, fat, fibre, iron mg] per 100 g. */
type BlsRow = [string, string, string, number, number, number, number, number, number?];

export const BLS_CITATION =
  "Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — CC BY 4.0";
export const BLS_URL = "https://blsdb.de";

export function blsFood([code, de, en, kcal, proteinG, carbsG, fatG, fiberG, ironMg]: BlsRow): Food {
  const food: Food = { source: "bls", code, name: de, per100g: { kcal, proteinG, carbsG, fatG, fiberG } };
  if (ironMg !== undefined) food.per100g.ironMg = ironMg;
  // "Tofu" is "Tofu" in both; saying it twice adds nothing.
  if (en !== "" && en.toLowerCase() !== de.toLowerCase()) food.altName = en;
  return food;
}

let bls: Promise<Food[]> | null = null;

/** The whole table, fetched once per page load and precached for offline. */
export function loadBls(): Promise<Food[]> {
  bls ??= fetch("/foods/bls-4.0.json")
    .then((r) => {
      if (!r.ok) throw new Error("The food table couldn't be loaded.");
      return r.json() as Promise<{ foods: BlsRow[] }>;
    })
    .then((body) => body.foods.map(blsFood))
    .catch((error: unknown) => {
      bls = null; // let the next attempt retry rather than cache the failure
      throw error;
    });
  return bls;
}

/**
 * Lowercased, accents and umlauts folded, ß spelled out -- so "hahnchen",
 * "haehnchen" and "Hähnchen" all find the same chicken.
 */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

interface Indexed {
  food: Food;
  /** Folded words of both names. */
  words: string[];
  /** Both names with the gaps closed: "haferflocken" for "Hafer Flocken". */
  compact: string;
  de: string;
  en: string;
}

const indexes = new WeakMap<Food[], Indexed[]>();

function indexOf(foods: Food[]): Indexed[] {
  let index = indexes.get(foods);
  if (index === undefined) {
    index = foods.map((food) => {
      const de = fold(food.name);
      const en = fold(food.altName ?? "");
      const words = `${de} ${en}`.split(/[^a-z0-9]+/).filter(Boolean);
      return { food, de, en, words, compact: `${de.replace(/[^a-z0-9]/g, "")} ${en.replace(/[^a-z0-9]/g, "")}` };
    });
    indexes.set(foods, index);
  }
  return index;
}

/**
 * Every word typed must start a word in the German or English name -- or, since
 * German writes as one word what the BLS lists as two ("Haferflocken" against
 * "Hafer Flocken"), appear in the name with its spaces closed. Results
 * whose name *begins* with the query come first, then shorter names -- "Apfel
 * roh" before "Apfelstrudel mit Vanillesoße" -- since the plain food is what
 * someone typing one word usually means.
 */
export function searchFoods(foods: Food[], query: string, limit = 40): Food[] {
  const terms = fold(query).split(/[^a-z0-9]+/).filter(Boolean);
  if (terms.length === 0) return [];
  const q = terms.join(" ");

  const hits: { food: Food; score: number }[] = [];
  for (const entry of indexOf(foods)) {
    if (!terms.every((t) => entry.words.some((w) => w.startsWith(t)) || (t.length >= 4 && entry.compact.includes(t)))) {
      continue;
    }
    const joined = q.replace(/ /g, "");
    const starts = entry.de.startsWith(q) || entry.en.startsWith(q) || entry.compact.startsWith(joined) ? 0 : 1;
    // Raw foods first among equals: "Hähnchen Brust, roh" is what gets weighed.
    const raw = /\broh\b/.test(entry.de) ? 0 : 1;
    hits.push({ food: entry.food, score: starts * 10_000 + raw * 1000 + entry.de.length });
  }
  return hits
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((h) => h.food);
}

interface ProductBody {
  code: string;
  name: string;
  brand?: string;
  per100g: Nutrients;
  servingLabel?: string;
  servingGrams?: number;
  servingMl?: number;
  caffeineMgPer100?: number;
}

function productFood(p: ProductBody): Food {
  return { source: "off", ...p };
}

const SCANNED_KEY = "shapeshift.foods.off.v1";

/** What was scanned says what was eaten: it goes with the account at sign-out. */
export function forgetScannedFoods(): void {
  window.localStorage.removeItem(SCANNED_KEY);
}
const SCANNED_LIMIT = 200;

function scanned(): Record<string, Food> {
  try {
    return JSON.parse(window.localStorage.getItem(SCANNED_KEY) ?? "{}") as Record<string, Food>;
  } catch {
    return {};
  }
}

function remember(food: Food): void {
  const all = { ...scanned(), [food.code]: food };
  const codes = Object.keys(all);
  // Oldest first in insertion order; drop from the front once over the limit.
  for (const code of codes.slice(0, Math.max(0, codes.length - SCANNED_LIMIT))) delete all[code];
  try {
    window.localStorage.setItem(SCANNED_KEY, JSON.stringify(all));
  } catch {
    // A full device loses the offline copy, not the lookup.
  }
}

/** A product by barcode, or null when Open Food Facts doesn't have it. */
export async function lookupBarcode(code: string): Promise<Food | null> {
  const known = scanned()[code];
  try {
    const food = productFood(await request<ProductBody>(`/foods/product/${code}`));
    remember(food);
    return food;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    // Offline or upstream trouble: the copy from last time is still right.
    if (known !== undefined) return known;
    throw error;
  }
}

/** Packaged products by name, sold in Germany. Needs a connection. */
export async function searchProducts(query: string): Promise<Food[]> {
  const products = await request<ProductBody[]>(`/foods/search?q=${encodeURIComponent(query)}`);
  return products.map(productFood);
}

/** A supplement as a label names it. Not a `Food`: it needs no energy, and isn't counted as one. */
export interface SupplementProduct {
  code: string;
  name: string;
  brand?: string;
  dose?: string;
}

/** A supplement by barcode, or null when Open Food Facts doesn't have it. Needs a connection. */
export async function lookupSupplement(code: string): Promise<SupplementProduct | null> {
  try {
    return await request<SupplementProduct>(`/supplements/product/${code}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** Supplements by name, sold in Germany. Needs a connection. */
export function searchSupplementProducts(query: string): Promise<SupplementProduct[]> {
  return request<SupplementProduct[]>(`/supplements/search?q=${encodeURIComponent(query)}`);
}
