import { describe, expect, it } from "vitest";
import { drinkSchema, favoriteFoodSchema, supplementLogSchema, supplementSchema } from "./schemas.ts";
import { isBarcode, toProduct, toSupplement } from "./openFoodFacts.ts";

/** Trimmed from the live record for Ritter Sport, 4000417025005. */
const RITTER = {
  code: "4000417025005",
  product_name: "Ritter Sport Nugat",
  brands: "Ritter Sport",
  serving_size: "1 Stück (6,5 g)",
  serving_quantity: 6.5,
  nutriments: {
    "energy-kcal_100g": 496,
    "energy-kj_100g": 2069,
    proteins_100g: 6.6,
    carbohydrates_100g: 52,
    fat_100g: 27,
    fiber_100g: 6.2,
  },
};

describe("toProduct", () => {
  it("reads the label per 100 g", () => {
    expect(toProduct(RITTER)).toEqual({
      code: "4000417025005",
      name: "Ritter Sport Nugat",
      brand: "Ritter Sport",
      per100g: { kcal: 496, proteinG: 6.6, carbsG: 52, fatG: 27, fiberG: 6.2 },
      servingLabel: "1 Stück (6,5 g)",
      servingGrams: 6.5,
    });
  });

  it("converts iron from OFF's grams to mg, and leaves it out when unstated", () => {
    const p = toProduct({ ...RITTER, nutriments: { ...RITTER.nutriments, iron_100g: 0.0021 } });
    expect(p?.per100g.ironMg).toBe(2.1);
    expect(toProduct(RITTER)?.per100g.ironMg).toBeUndefined();
  });

  it("prefers the German name", () => {
    expect(toProduct({ ...RITTER, product_name_de: "Nugat-Schokolade" })?.name).toBe("Nugat-Schokolade");
  });

  it("converts kilojoules with the EU factor when kcal is missing", () => {
    const { "energy-kcal_100g": _kcal, ...rest } = RITTER.nutriments;
    expect(toProduct({ ...RITTER, nutriments: rest })?.per100g.kcal).toBe(Math.round(2069 / 4.184));
  });

  it("refuses a product with no stated energy", () => {
    expect(toProduct({ ...RITTER, nutriments: { proteins_100g: 10 } })).toBeNull();
  });

  it("refuses values no food can have", () => {
    expect(toProduct({ ...RITTER, nutriments: { ...RITTER.nutriments, fat_100g: 270 } })).toBeNull();
  });

  it("reads missing macros as zero and drops a serving with no weight", () => {
    const p = toProduct({ code: "4012345678901", product_name: "Wasser", serving_size: "1 Flasche", nutriments: { "energy-kcal_100g": 0 } });
    expect(p).toEqual({
      code: "4012345678901",
      name: "Wasser",
      per100g: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 },
    });
  });

  it("produces something the server accepts as a favourite", () => {
    const p = toProduct(RITTER)!;
    const result = favoriteFoodSchema.safeParse({ id: crypto.randomUUID(), source: "off", ...p });
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });
});

/** Trimmed from the live record for Red Bull, 90162602 -- kcal wrong by ten, kJ right. */
const RED_BULL = {
  code: "90162602",
  product_name: "Red Bull Energy Drink",
  brands: "Red Bull",
  serving_size: "250 ml",
  serving_quantity: 250,
  serving_quantity_unit: "ml",
  product_quantity: 250,
  product_quantity_unit: "ml",
  nutriments: {
    "energy-kcal_100g": 463,
    "energy-kj_100g": 194,
    proteins_100g: 0,
    carbohydrates_100g: 11,
    fat_100g: 0,
    caffeine_100g: 0.032,
  },
};

describe("toProduct for drinks", () => {
  it("takes the energy figure the macros agree with", () => {
    expect(toProduct(RED_BULL)?.per100g.kcal).toBe(46);
    // Agreeing figures are left as the label has them.
    expect(toProduct(RITTER)?.per100g.kcal).toBe(496);
  });

  it("reads caffeine in mg and the serving in ml", () => {
    const p = toProduct(RED_BULL)!;
    expect(p.caffeineMgPer100).toBe(32);
    expect(p.servingMl).toBe(250);
  });

  it("takes a can or small bottle as the serving when none is stated", () => {
    const { serving_quantity: _q, serving_quantity_unit: _u, serving_size: _s, ...bottle } = RED_BULL;
    expect(toProduct({ ...bottle, product_quantity: 500 })?.servingMl).toBe(500);
    expect(toProduct({ ...bottle, product_quantity: 1500 })?.servingMl).toBeUndefined();
  });

  it("leaves caffeine out when the label doesn't state it", () => {
    const { caffeine_100g: _c, ...rest } = RED_BULL.nutriments;
    expect(toProduct({ ...RED_BULL, nutriments: rest })?.caffeineMgPer100).toBeUndefined();
  });

  it("makes a drink the server accepts", () => {
    const p = toProduct(RED_BULL)!;
    const drink = {
      id: crypto.randomUUID(),
      name: p.name,
      brand: p.brand,
      code: p.code,
      servingMl: p.servingMl,
      per100ml: p.per100g,
      caffeineMgPer100ml: p.caffeineMgPer100,
    };
    const result = drinkSchema.safeParse(drink);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });
});

describe("isBarcode", () => {
  it("accepts EAN-8 to GTIN-14", () => {
    expect(isBarcode("40084107")).toBe(true);
    expect(isBarcode("4000417025005")).toBe(true);
    expect(isBarcode("1234567")).toBe(false);
    expect(isBarcode("40004170250x5")).toBe(false);
  });
});

describe("toSupplement", () => {
  it("keeps a capsule product whose label states no energy", () => {
    expect(
      toSupplement({ code: "0047469058890", product_name: "Vitamin D3", brands: "Natrol", serving_size: "1 capsule", nutriments: {} }),
    ).toEqual({ code: "0047469058890", name: "Vitamin D3", brand: "Natrol", dose: "1 capsule" });
  });

  it("refuses a record with no name to show", () => {
    expect(toSupplement({ code: "0047469058890", nutriments: {} })).toBeNull();
  });

  it("makes a supplement the server accepts from an over-long label", () => {
    const found = toSupplement({ code: "5055534301999", product_name: "C".repeat(200), serving_size: "S".repeat(100) })!;
    const result = supplementSchema.safeParse({
      id: crypto.randomUUID(),
      startedOn: "2026-10-31",
      plan: [],
      ...found,
    });
    expect(result.success).toBe(true);
  });
});

describe("supplement schemas", () => {
  const entry = { id: crypto.randomUUID(), time: "13:00", meal: "with", days: [0, 1, 2, 3, 4, 5, 6] };
  const supplement = { id: crypto.randomUUID(), name: "Creatine", startedOn: "2026-10-31", plan: [entry] };

  it.each([
    ["an hour past the day", { time: "24:00" }],
    ["a time with no leading zero", { time: "8:00" }],
    ["an unknown meal timing", { meal: "during" }],
    ["a weekday past Saturday", { days: [7] }],
    ["a plan entry on no days", { days: [] }],
  ])("refuses %s", (_label, change) => {
    expect(supplementSchema.safeParse({ ...supplement, plan: [{ ...entry, ...change }] }).success).toBe(false);
  });

  it("accepts a log without a plan entry, for a dose outside the plan", () => {
    const log = { id: crypto.randomUUID(), takenOn: "2026-10-31", name: "Creatine", takenAt: "08:12" };
    expect(supplementLogSchema.safeParse(log).success).toBe(true);
  });

  it("refuses a log on a date that isn't one", () => {
    const log = { id: crypto.randomUUID(), takenOn: "yesterday", name: "Creatine" };
    expect(supplementLogSchema.safeParse(log).success).toBe(false);
  });
});
