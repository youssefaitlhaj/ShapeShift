/**
 * Packaged products, by barcode or by name, from Open Food Facts.
 *
 * Open Food Facts is a free, open database of food labels (ODbL), with strong
 * coverage of what German supermarkets sell. The browser can't call its search
 * directly -- that endpoint sends no CORS headers -- and OFF asks every client
 * to identify itself with a User-Agent, which browsers don't let a page set. So
 * both lookups go through here.
 *
 * @see https://openfoodfacts.github.io/openfoodfacts-server/api/
 */

export interface Per100g {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  ironMg?: number;
}

export interface Product {
  code: string;
  name: string;
  brand?: string;
  per100g: Per100g;
  servingLabel?: string;
  servingGrams?: number;
  /** For a drink: what one serving holds, or the bottle or can when that is a serving's worth. */
  servingMl?: number;
  /** Only when the label states it; absent means unknown, never none. */
  caffeineMgPer100?: number;
}

const PRODUCT_URL = "https://world.openfoodfacts.org/api/v2/product";
const SEARCH_URL = "https://search.openfoodfacts.org/search";
const FIELDS =
  "code,product_name,product_name_de,product_name_en,brands,serving_size,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,nutriments";

/** Overridable so a deployment can name itself and a contact, as OFF asks. */
const USER_AGENT = process.env["OFF_USER_AGENT"] ?? "ShapeShift/0.1 (nutrition log)";

/** Regulation (EU) 1169/2011 Annex XIV: 1 kcal = 4.184 kJ. */
const KJ_PER_KCAL = 4.184;

type Nutriments = Record<string, unknown>;

function num(value: unknown): number | undefined {
  const n = typeof value === "string" ? Number(value.replace(",", ".")) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : undefined;
}

function text(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return text(
      value
        .filter((v): v is string => typeof v === "string" && v.trim() !== "")
        .map((v) => v.trim())
        .join(", "),
    );
  }
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/** The largest container still taken as one serving: a 1 L carton yes, a 1.5 L bottle no. */
const MAX_CONTAINER_SERVING_ML = 1000;

/**
 * Energy per 100 g, when OFF's kcal and kJ figures disagree.
 *
 * They're entered separately, and one is sometimes wrong by a factor of ten --
 * OFF has Red Bull at 463 kcal next to a correct 194 kJ. Whichever agrees with
 * the macros (Atwater 4/4/9, fibre 2) is the one the label actually says. Small
 * gaps are rounding on the label and are left alone.
 */
function energyKcal(n: Nutriments): number | undefined {
  const kcal = num(n["energy-kcal_100g"]);
  const kj = num(n["energy-kj_100g"]);
  const fromKj = kj === undefined ? undefined : kj / KJ_PER_KCAL;
  if (kcal === undefined || fromKj === undefined) return kcal ?? fromKj;
  if (Math.abs(kcal - fromKj) <= Math.max(2, 0.15 * Math.max(kcal, fromKj))) return kcal;
  const macros =
    4 * (num(n["proteins_100g"]) ?? 0) +
    4 * (num(n["carbohydrates_100g"]) ?? 0) +
    9 * (num(n["fat_100g"]) ?? 0) +
    2 * (num(n["fiber_100g"]) ?? 0);
  return Math.abs(kcal - macros) <= Math.abs(fromKj - macros) ? kcal : fromKj;
}

/**
 * Turns one OFF record into a product, or null when it can't be logged.
 *
 * A product without stated energy is refused rather than guessed at: inventing
 * a calorie count from partial data is exactly what this app doesn't do. When
 * only kilojoules are given, kcal follows from the EU conversion factor -- that
 * is a unit conversion, not an estimate. Missing macros read as zero, matching
 * how a label lists "0 g" for a nutrient it doesn't contain.
 */
export function toProduct(raw: unknown): Product | null {
  if (raw === null || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const code = text(p["code"]);
  const n = (p["nutriments"] ?? {}) as Nutriments;
  const kcal = energyKcal(n);
  const name = text(p["product_name_de"]) ?? text(p["product_name"]) ?? text(p["product_name_en"]);
  if (code === undefined || name === undefined || kcal === undefined) return null;

  const per100g: Per100g = {
    kcal: Math.round(kcal),
    proteinG: num(n["proteins_100g"]) ?? 0,
    carbsG: num(n["carbohydrates_100g"]) ?? 0,
    fatG: num(n["fat_100g"]) ?? 0,
    fiberG: num(n["fiber_100g"]) ?? 0,
  };
  // A label claiming more than 100 g of something per 100 g is a data-entry
  // error upstream; logging it would put nonsense into someone's day.
  if (per100g.kcal > 1000 || [per100g.proteinG, per100g.carbsG, per100g.fatG, per100g.fiberG].some((v) => v > 100)) {
    return null;
  }

  // OFF stores every nutrient in grams, iron included; the app counts it in mg.
  const ironG = num(n["iron_100g"]);
  if (ironG !== undefined && ironG * 1000 <= 1000) per100g.ironMg = Math.round(ironG * 1000 * 10) / 10;

  const product: Product = { code, name: name.slice(0, 160), per100g };
  const brand = text(p["brands"]);
  if (brand !== undefined) product.brand = brand.slice(0, 120);
  const servingGrams = num(p["serving_quantity"]);
  const servingLabel = text(p["serving_size"]);
  if (servingGrams !== undefined && servingGrams > 0 && servingGrams <= 5000) {
    product.servingGrams = servingGrams;
    if (servingLabel !== undefined) product.servingLabel = servingLabel.slice(0, 60);
  }

  // Liquids: OFF keeps their values per 100 ml in the same _100g fields.
  const servingMl = p["serving_quantity_unit"] === "ml" ? num(p["serving_quantity"]) : undefined;
  const containerMl = p["product_quantity_unit"] === "ml" ? num(p["product_quantity"]) : undefined;
  if (servingMl !== undefined && servingMl > 0 && servingMl <= 5000) product.servingMl = servingMl;
  else if (containerMl !== undefined && containerMl > 0 && containerMl <= MAX_CONTAINER_SERVING_ML) product.servingMl = containerMl;

  // Grams, like every OFF nutrient. Past 500 mg/100 ml is an entry error, not a drink.
  const caffeineG = num(n["caffeine_100g"]);
  if (caffeineG !== undefined && caffeineG * 1000 <= 500) product.caffeineMgPer100 = Math.round(caffeineG * 1000 * 10) / 10;
  return product;
}

/** A supplement as a label names it. All the app needs: it isn't counted as food. */
export interface SupplementProduct {
  code: string;
  name: string;
  brand?: string;
  /** The label's serving: "1 capsule". */
  dose?: string;
}

/**
 * One OFF record as a supplement, or null when it has no name to show.
 *
 * Unlike `toProduct` this asks for no energy: capsules and tablets rarely state
 * any, and nothing here is added to a day's calories.
 */
export function toSupplement(raw: unknown): SupplementProduct | null {
  if (raw === null || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const code = text(p["code"]);
  const name = text(p["product_name_de"]) ?? text(p["product_name"]) ?? text(p["product_name_en"]);
  if (code === undefined || name === undefined) return null;
  const product: SupplementProduct = { code, name: name.slice(0, 80).trim() };
  const brand = text(p["brands"]);
  if (brand !== undefined) product.brand = brand.slice(0, 120).trim();
  const dose = text(p["serving_size"]);
  if (dose !== undefined) product.dose = dose.slice(0, 40).trim();
  return product;
}

/** EAN-8, UPC-A, EAN-13 and GTIN-14 are all digits, 8 to 14 of them. */
export function isBarcode(value: string): boolean {
  return /^\d{8,14}$/.test(value);
}

/*
 * A small cache in front of OFF. Its rate limits are per IP, and this server is
 * one IP for every user, so the same yoghurt scanned by two people should cost
 * one request, not two.
 */
const CACHE_LIMIT = 500;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit !== undefined && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as T;
  const value = await load();
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), value });
  return value;
}

export class UpstreamError extends Error {}

async function getJson(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
  } catch (cause) {
    throw new UpstreamError("Open Food Facts didn't answer.", { cause });
  }
  // OFF answers a missing product with 404 and a JSON body saying so.
  if (response.status === 404) return null;
  if (!response.ok) throw new UpstreamError(`Open Food Facts answered ${response.status}.`);
  return response.json();
}

export async function productByBarcode(barcode: string): Promise<Product | null> {
  return cached(`p:${barcode}`, async () => {
    const body = (await getJson(`${PRODUCT_URL}/${barcode}.json?fields=${FIELDS}`)) as
      | { status?: number; product?: unknown }
      | null;
    if (body === null || body.status !== 1) return null;
    return toProduct({ code: barcode, ...(body.product as object) });
  });
}

/** Products sold in Germany first: that is where the person using this shops. */
export async function searchProducts(query: string): Promise<Product[]> {
  const q = query.trim().slice(0, 100);
  return cached(`s:${q.toLowerCase()}`, async () => {
    const params = new URLSearchParams({
      q: `${q} countries_tags:"en:germany"`,
      page_size: "25",
      langs: "de,en",
      fields: FIELDS,
    });
    const body = (await getJson(`${SEARCH_URL}?${params}`)) as { hits?: unknown[] } | null;
    return (body?.hits ?? []).map(toProduct).filter((p): p is Product => p !== null);
  });
}

export async function supplementByBarcode(barcode: string): Promise<SupplementProduct | null> {
  return cached(`sp:${barcode}`, async () => {
    const body = (await getJson(`${PRODUCT_URL}/${barcode}.json?fields=${FIELDS}`)) as
      | { status?: number; product?: unknown }
      | null;
    if (body === null || body.status !== 1) return null;
    return toSupplement({ code: barcode, ...(body.product as object) });
  });
}

/** As `searchProducts`, sold in Germany, without asking for a stated energy. */
export async function searchSupplements(query: string): Promise<SupplementProduct[]> {
  const q = query.trim().slice(0, 100);
  return cached(`ss:${q.toLowerCase()}`, async () => {
    const params = new URLSearchParams({
      q: `${q} countries_tags:"en:germany"`,
      page_size: "25",
      langs: "de,en",
      fields: FIELDS,
    });
    const body = (await getJson(`${SEARCH_URL}?${params}`)) as { hits?: unknown[] } | null;
    return (body?.hits ?? []).map(toSupplement).filter((p): p is SupplementProduct => p !== null);
  });
}
