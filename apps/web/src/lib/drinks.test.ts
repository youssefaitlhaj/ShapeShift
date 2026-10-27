import { describe, expect, it } from "vitest";
// The server's own validation: a drink it rejected would stall every sync after it.
import { drinkLogSchema, drinkSchema } from "../../../api/src/schemas.js";
import {
  PRESET_DRINKS,
  breakdown,
  caffeineLimitMg,
  dayDrinkNutrients,
  drinkDays,
  drinkFromProduct,
  drinkWithCode,
  findDrinks,
  drinkGoalMl,
  logCaffeine,
  logFrom,
  shortlist,
  summarise,
  volume,
} from "./drinks.js";
import type { Food } from "./foods.js";
import type { Drink, DrinkLog } from "../storage/types.js";

const newId = () => crypto.randomUUID();
const preset = (id: string) => PRESET_DRINKS.find((d) => d.id === id)!;

describe("preset drinks", () => {
  it("are each accepted by the server once logged", () => {
    for (const drink of PRESET_DRINKS) {
      expect(drinkLogSchema.safeParse(logFrom(drink, drink.servingMl, "2026-10-27", newId)).success, drink.name).toBe(true);
    }
  });

  it("carry EFSA's caffeine per serving", () => {
    const caffeine = (id: string, ml: number) => logCaffeine(logFrom(preset(id), ml, "2026-10-27", newId));
    expect(caffeine("coffee", 200)).toBeCloseTo(90);
    expect(caffeine("espresso", 60)).toBeCloseTo(80, 0);
    expect(caffeine("energy-drink", 250)).toBeCloseTo(80);
    expect(caffeine("water", 500)).toBe(0);
  });
});

describe("a saved drink", () => {
  it("is accepted by the server", () => {
    const drink: Drink = { id: newId(), name: "Oat flat white", servingMl: 240, per100ml: preset("milk").per100ml, caffeineMgPer100ml: 50 };
    expect(drinkSchema.safeParse(drink).success).toBe(true);
  });

  it("is copied into the log, so editing it later leaves the log alone", () => {
    const drink: Drink = { id: newId(), name: "Shake", servingMl: 400, per100ml: { ...preset("protein-shake").per100ml } };
    const log = logFrom(drink, 400, "2026-10-27", newId);
    drink.per100ml.proteinG = 99;
    expect(log.per100ml.proteinG).toBe(7.3);
    expect(log.drinkId).toBe(drink.id);
  });
});

const day = (date: string, id: string, ml: number) => logFrom(preset(id), ml, date, newId);

describe("a day's drinks", () => {
  it("add their protein and energy to the day", () => {
    const logs = [day("2026-10-27", "protein-shake", 330), day("2026-10-27", "water", 500), day("2026-10-26", "milk", 250)];
    const n = dayDrinkNutrients(logs, "2026-10-27");
    expect(n.proteinG).toBeCloseTo(24.09);
    expect(n.kcal).toBeCloseTo(118.8);
  });
});

describe("statistics", () => {
  const logs: DrinkLog[] = [
    day("2026-10-24", "water", 2000),
    day("2026-10-25", "water", 1000),
    day("2026-10-26", "water", 1500),
    day("2026-10-26", "coffee", 200),
    day("2026-10-27", "water", 250),
  ];

  it("lays out every day in the range, oldest first, empty ones included", () => {
    const days = drinkDays(logs, "2026-10-27", 5);
    expect(days.map((d) => d.date)).toEqual(["2026-10-23", "2026-10-24", "2026-10-25", "2026-10-26", "2026-10-27"]);
    expect(days.map((d) => d.ml)).toEqual([0, 2000, 1000, 1700, 250]);
    expect(days[3]!.caffeineMg).toBeCloseTo(90);
  });

  it("averages over logged days only, and keeps a streak alive while today is still going", () => {
    const s = summarise(drinkDays(logs, "2026-10-27", 5), 1600);
    expect(s.loggedDays).toBe(4);
    expect(s.avgMl).toBeCloseTo((2000 + 1000 + 1700 + 250) / 4);
    expect(s.daysAtGoal).toBe(2);
    expect(s.streak).toBe(1);
  });

  it("breaks a streak on a missed day", () => {
    // 24th at goal; 25th and 26th short of it, and today too.
    expect(summarise(drinkDays(logs, "2026-10-27", 4), 1800).streak).toBe(0);
  });

  it("splits volume by drink, most first", () => {
    const shares = breakdown(logs, "2026-10-25", "2026-10-27");
    expect(shares.map((s) => [s.key, s.ml, s.count])).toEqual([
      ["water", 2750, 3],
      ["coffee", 200, 1],
    ]);
  });

  it("counts drinks that read the same as one", () => {
    const loose: DrinkLog = { id: newId(), drunkOn: "2026-10-27", name: "water", ml: 100, per100ml: preset("water").per100ml };
    expect(breakdown([...logs, loose], "2026-10-27", "2026-10-27")).toEqual([{ key: "water", name: "Water", ml: 350, count: 2 }]);
  });

  it("puts the drinks used lately at the front of the shortlist", () => {
    const mine: Drink = { id: newId(), name: "Shake", servingMl: 400, per100ml: preset("protein-shake").per100ml };
    const list = shortlist([mine], logs, "2026-10-27");
    expect(list[0]!.id).toBe("water");
    expect(list[1]!.id).toBe("coffee");
    expect(list[2]!.id).toBe(mine.id);
    expect(list).toHaveLength(PRESET_DRINKS.length + 1);
  });
});

describe("references", () => {
  it("sets drinks at four fifths of EFSA's water intake", () => {
    expect(drinkGoalMl({ sex: "male" })).toBe(2000);
    expect(drinkGoalMl({ sex: "female" })).toBe(1600);
    expect(drinkGoalMl({ sex: "female", femaleStage: "breastfeeding" })).toBe(2150);
  });

  it("halves the caffeine limit in pregnancy", () => {
    expect(caffeineLimitMg({})).toBe(400);
    expect(caffeineLimitMg({ femaleStage: "pregnant" })).toBe(200);
  });

  it("reads volumes in ml or litres", () => {
    expect(volume(330)).toBe("330 ml");
    expect(volume(1850)).toBe("1.85 L");
    expect(volume(2000)).toBe("2 L");
  });
});

describe("a drink from a product", () => {
  const redBull: Food = {
    source: "off",
    code: "90162602",
    name: "Red Bull Energy Drink",
    brand: "Red Bull",
    per100g: { kcal: 46, proteinG: 0, carbsG: 11, fatG: 0, fiberG: 0 },
    servingMl: 250,
    caffeineMgPer100: 32,
  };

  it("carries the label over per 100 ml, with its barcode and caffeine", () => {
    const drink = drinkFromProduct(redBull, newId);
    expect(drink).toMatchObject({ name: "Red Bull Energy Drink", brand: "Red Bull", code: "90162602", servingMl: 250, caffeineMgPer100ml: 32 });
    expect(drinkSchema.safeParse(drink).success).toBe(true);
  });

  it("falls back to a weighed serving, then a glass", () => {
    const { servingMl: _ml, ...noMl } = redBull;
    expect(drinkFromProduct({ ...noMl, servingGrams: 330 }, newId).servingMl).toBe(330);
    expect(drinkFromProduct(noMl, newId).servingMl).toBe(250);
  });

  it("is found again by its barcode, and by name or brand", () => {
    const saved = [drinkFromProduct(redBull, newId)];
    expect(drinkWithCode(saved, "90162602")?.name).toBe("Red Bull Energy Drink");
    expect(drinkWithCode(saved, "123")).toBeUndefined();
    expect(findDrinks([...saved, ...PRESET_DRINKS], "red bull").map((d) => d.name)).toEqual(["Red Bull Energy Drink"]);
    expect(findDrinks(PRESET_DRINKS, "orange").map((d) => d.id)).toEqual(["orange-juice"]);
  });
});
