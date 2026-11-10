import { describe, expect, it } from "vitest";
// The server's own validation: a record it rejected would stall every sync after it.
import { supplementLogSchema, supplementSchema } from "../../../api/src/schemas.js";
import {
  EVERY_DAY,
  SUGGESTIONS,
  adherence,
  clockNow,
  describeEntry,
  dosesFor,
  entryFrom,
  isDue,
  logDose,
  nextDates,
  openDoses,
  suggestTiming,
  supplementDays,
  supplementFromProduct,
  supplementWithCode,
  withInterval,
} from "./supplements.js";
import { SOURCE_GROUPS } from "./sources.js";
import type { PlanEntry, Supplement, SupplementLog } from "../storage/types.js";

const newId = () => crypto.randomUUID();

const entry = (id: string, time: string, days = [...EVERY_DAY]): PlanEntry => ({ id, time, meal: "with", days });
const supplement = (id: string, plan: PlanEntry[], startedOn = "2026-10-01"): Supplement => ({ id, name: id, startedOn, plan });
const log = (supplementId: string, takenOn: string, entryId?: string): SupplementLog => ({
  id: newId(),
  takenOn,
  supplementId,
  name: supplementId,
  ...(entryId === undefined ? {} : { entryId }),
});

// 2026-10-31 is a Saturday.
const SAT = "2026-10-31";
const SUN = "2026-11-01";

describe("suggestTiming", () => {
  it.each([
    ["Creatine Monohydrate", "creatine", "any"],
    ["Kreatin Pulver", "creatine", "any"],
    ["Vitamin D3 4,000 IU", "vitamin-d", "with"],
    ["Vitamine D3", "vitamin-d", "with"],
    ["Teenagers' Multivitamins & Minerals", "multivitamin", "with"],
    ["Multi-Vitamin", "multivitamin", "with"],
    ["Omega-3 Kapseln", "omega-3", "with"],
    ["Fischöl", "omega-3", "with"],
    ["Eisen 20 mg", "iron", "before"],
    ["Ferrous sulfate", "iron", "before"],
    ["Magnesium 400", "magnesium", "with"],
    ["Calcium carbonate", "calcium", "with"],
  ])("recognises %s", (name, key, meal) => {
    const found = suggestTiming(name);
    expect(found?.key).toBe(key);
    expect(found?.meal).toBe(meal);
  });

  it("leaves a supplement it has no source for blank", () => {
    expect(suggestTiming("Ashwagandha")).toBeNull();
  });

  it("doesn't read iron into a word that merely contains it", () => {
    expect(suggestTiming("Environmental blend")).toBeNull();
  });

  it("doesn't take vitamin D for another vitamin", () => {
    expect(suggestTiming("Vitamin C 1000")).toBeNull();
  });

  it("leaves a combination blank rather than picking one part's advice", () => {
    expect(suggestTiming("Calcium + Iron")).toBeNull();
  });

  it("treats a multivitamin that lists its minerals as a multivitamin", () => {
    expect(suggestTiming("Multivitamin with iron")?.key).toBe("multivitamin");
  });
});

describe("every suggestion", () => {
  const listed = SOURCE_GROUPS.flatMap((g) => g.sources.map((s) => s.url));

  it.each(SUGGESTIONS.map((s) => [s.key, s] as const))("%s can be checked on the sources page", (_key, s) => {
    if (s.sourceUrl !== undefined) expect(listed).toContain(s.sourceUrl);
  });
});

describe("clockNow", () => {
  it("reads the local date and a zero-padded time", () => {
    expect(clockNow(new Date(2026, 9, 31, 8, 5))).toEqual({ date: "2026-10-31", time: "08:05" });
  });
});

describe("a suggestion in the plan", () => {
  it("becomes an entry for every day, at its own time and meal timing", () => {
    const made = entryFrom(suggestTiming("Eisen")!, newId);
    expect(made).toMatchObject({ time: "07:30", meal: "before", days: [0, 1, 2, 3, 4, 5, 6] });
  });

  it("makes a supplement the server accepts", () => {
    const made: Supplement = { id: newId(), name: "Eisen", startedOn: SAT, plan: [entryFrom(suggestTiming("Eisen")!, newId)] };
    expect(supplementSchema.safeParse(made).success).toBe(true);
  });
});

describe("a supplement from a product", () => {
  const food = { code: "0047469058890", name: "Vitamin D3", brand: "Natrol", dose: "1 capsule" };

  it("carries its suggested timing into the plan", () => {
    const made = supplementFromProduct(food, SAT, newId);
    expect(made).toMatchObject({ name: "Vitamin D3", brand: "Natrol", code: "0047469058890", dose: "1 capsule", startedOn: SAT });
    expect(made.plan).toHaveLength(1);
    expect(made.plan[0]).toMatchObject({ meal: "with", time: "13:00" });
  });

  it("starts with no plan when nothing is known about its timing", () => {
    expect(supplementFromProduct({ code: "1234567890123", name: "Ashwagandha" }, SAT, newId).plan).toEqual([]);
  });

  it("is found again by its barcode", () => {
    const saved = supplementFromProduct(food, SAT, newId);
    expect(supplementWithCode([saved], "0047469058890")).toBe(saved);
    expect(supplementWithCode([saved], "1")).toBeUndefined();
  });
});

describe("dosesFor", () => {
  const morning = entry("am", "08:00");
  const night = entry("pm", "20:00");

  it("lists the day's doses in time order, whichever supplement they belong to", () => {
    const doses = dosesFor([supplement("b", [night]), supplement("a", [morning])], [], SAT, { date: SAT, time: "12:00" });
    expect(doses.map((d) => d.entry.id)).toEqual(["am", "pm"]);
  });

  it("calls a dose due from its planned minute, and later before it", () => {
    const states = (time: string) => dosesFor([supplement("a", [night])], [], SAT, { date: SAT, time })[0]!.state;
    expect(states("19:59")).toBe("later");
    expect(states("20:00")).toBe("due");
    expect(states("20:01")).toBe("due");
  });

  it("calls every untaken dose on a past day due, so it can be ticked", () => {
    const doses = dosesFor([supplement("a", [night])], [], "2026-10-30", { date: SAT, time: "01:00" });
    expect(doses[0]!.state).toBe("due");
  });

  it("leaves out a day the entry doesn't run on", () => {
    const weekdays = entry("wk", "08:00", [1, 2, 3, 4, 5]);
    expect(dosesFor([supplement("a", [weekdays])], [], SAT, { date: SAT, time: "12:00" })).toEqual([]);
    expect(dosesFor([supplement("a", [entry("su", "08:00", [0])])], [], SUN, { date: SUN, time: "12:00" })).toHaveLength(1);
  });

  it("marks only the dose that was ticked when one is taken twice a day", () => {
    const logs = [log("a", SAT, "pm")];
    const doses = dosesFor([supplement("a", [morning, night])], logs, SAT, { date: SAT, time: "21:00" });
    expect(doses.map((d) => [d.entry.id, d.state])).toEqual([
      ["am", "due"],
      ["pm", "taken"],
    ]);
  });

  it("ignores another day's log, and another supplement's", () => {
    const logs = [log("a", "2026-10-30", "am"), log("b", SAT, "am")];
    expect(dosesFor([supplement("a", [morning])], logs, SAT, { date: SAT, time: "09:00" })[0]!.state).toBe("due");
  });

  it("counts a log whose plan entry has since been replaced against the earliest open dose", () => {
    const logs = [log("a", SAT, "an-old-entry")];
    const doses = dosesFor([supplement("a", [morning, night])], logs, SAT, { date: SAT, time: "21:00" });
    expect(doses.map((d) => d.state)).toEqual(["taken", "due"]);
  });
});

describe("openDoses", () => {
  it("drops what's been taken, and is empty once everything has", () => {
    const a = supplement("a", [entry("am", "08:00"), entry("pm", "20:00")]);
    const now = { date: SAT, time: "09:00" };
    expect(openDoses([a], [log("a", SAT, "am")], now).map((d) => d.entry.id)).toEqual(["pm"]);
    expect(openDoses([a], [log("a", SAT, "am"), log("a", SAT, "pm")], now)).toEqual([]);
  });
});

describe("logDose", () => {
  const supplementId = newId();
  const entryId = newId();
  const a: Supplement = { id: supplementId, name: "Creatine", startedOn: "2026-10-01", plan: [entry(entryId, "08:00")] };
  const dose = dosesFor([a], [], SAT, { date: SAT, time: "09:00" })[0]!;

  it("records the time when ticked on the day, and the server accepts it", () => {
    const made = logDose(dose, SAT, { date: SAT, time: "09:14" }, newId);
    expect(made).toMatchObject({ takenOn: SAT, supplementId, entryId, name: "Creatine", takenAt: "09:14" });
    expect(supplementLogSchema.safeParse(made).success).toBe(true);
  });

  it("invents no time for a day ticked afterwards", () => {
    const made = logDose(dose, "2026-10-30", { date: SAT, time: "09:14" }, newId);
    expect(made.takenOn).toBe("2026-10-30");
    expect(made.takenAt).toBeUndefined();
  });
});

describe("supplementDays", () => {
  const states = (s: Supplement, logs: SupplementLog[], days = 3) => supplementDays(s, logs, SAT, days).map((d) => d.state);

  it("runs oldest first and ends on the day asked for", () => {
    expect(supplementDays(supplement("a", [entry("am", "08:00")]), [], SAT, 2).map((d) => d.date)).toEqual(["2026-10-30", SAT]);
  });

  it("tells taken from missed", () => {
    const s = supplement("a", [entry("am", "08:00")]);
    expect(states(s, [log("a", "2026-10-29", "am")])).toEqual(["taken", "missed", "pending"]);
  });

  it("holds today open rather than calling it missed", () => {
    expect(states(supplement("a", [entry("am", "08:00")]), [], 1)).toEqual(["pending"]);
  });

  it("shows a finished today as taken", () => {
    expect(states(supplement("a", [entry("am", "08:00")]), [log("a", SAT, "am")], 1)).toEqual(["taken"]);
  });

  it("calls one of two doses partial, and both taken", () => {
    const s = supplement("a", [entry("am", "08:00"), entry("pm", "20:00")]);
    expect(states(s, [log("a", "2026-10-30", "am")], 2)).toEqual(["partial", "pending"]);
    expect(states(s, [log("a", "2026-10-30", "am"), log("a", "2026-10-30", "pm")], 2)).toEqual(["taken", "pending"]);
  });

  it("doesn't let a dose ticked twice stand in for the other one", () => {
    const s = supplement("a", [entry("am", "08:00"), entry("pm", "20:00")]);
    expect(states(s, [log("a", "2026-10-30", "am"), log("a", "2026-10-30", "am")], 2)).toEqual(["partial", "pending"]);
  });

  it("doesn't count days before you started as missed", () => {
    const s = supplement("a", [entry("am", "08:00")], "2026-10-30");
    expect(states(s, [])).toEqual(["off", "missed", "pending"]);
  });

  it("keeps a day logged before you added it", () => {
    const s = supplement("a", [entry("am", "08:00")], SAT);
    expect(states(s, [log("a", "2026-10-29", "am")])).toEqual(["taken", "off", "pending"]);
  });

  it("leaves a day off the plan unmarked", () => {
    const s = supplement("a", [entry("wk", "08:00", [1, 2, 3, 4, 5])]);
    expect(supplementDays(s, [], SUN, 2).map((d) => d.state)).toEqual(["off", "off"]);
  });
});

describe("adherence", () => {
  it("counts days fully taken out of the days that were planned", () => {
    const s = supplement("a", [entry("am", "08:00"), entry("pm", "20:00")]);
    const logs = [log("a", "2026-10-28", "am"), log("a", "2026-10-28", "pm"), log("a", "2026-10-29", "am")];
    // 28th taken, 29th partial, 30th missed, today still open.
    expect(adherence(supplementDays(s, logs, SAT, 4))).toEqual({ taken: 1, of: 3 });
  });

  it("counts today once it's done, and not while it's open", () => {
    const s = supplement("a", [entry("am", "08:00")]);
    expect(adherence(supplementDays(s, [], SAT, 1))).toEqual({ taken: 0, of: 0 });
    expect(adherence(supplementDays(s, [log("a", SAT, "am")], SAT, 1))).toEqual({ taken: 1, of: 1 });
  });
});

describe("describeEntry", () => {
  it("says the meal and time, and leaves out the days when it's every day", () => {
    expect(describeEntry(entry("am", "13:00"))).toBe("With a meal · 13:00");
  });

  it("names the days otherwise, week starting Monday", () => {
    expect(describeEntry({ id: "x", time: "07:30", meal: "before", days: [0, 1, 3] })).toBe("Before a meal · 07:30 · Mon, Wed, Sun");
  });

  it("leaves out a meal that doesn't matter", () => {
    expect(describeEntry({ id: "x", time: "09:00", meal: "any", days: [6] })).toBe("09:00 · Sat");
  });
});

describe("every few days", () => {
  const every5 = withInterval(entry("e", "09:00"), { everyDays: 5, startsOn: SAT });

  it("is due on the start and every interval after it, whatever the weekday", () => {
    expect(isDue(every5, SAT)).toBe(true);
    expect(isDue(every5, "2026-11-04")).toBe(false);
    expect(isDue(every5, "2026-11-05")).toBe(true);
    expect(isDue(every5, "2026-11-10")).toBe(true);
  });

  it("isn't due before it starts", () => {
    expect(isDue(every5, "2026-10-26")).toBe(false);
  });

  it("works out the next dates, from today or from a start still ahead", () => {
    expect(nextDates(every5, "2026-11-06", 3)).toEqual(["2026-11-10", "2026-11-15", "2026-11-20"]);
    expect(nextDates(every5, "2026-11-10", 1)).toEqual(["2026-11-10"]);
    expect(nextDates(every5, "2026-10-01", 2)).toEqual([SAT, "2026-11-05"]);
  });

  it("counts calendar days across a clock change", () => {
    // Europe moved its clocks back on 2026-10-25.
    const every2 = withInterval(entry("e", "09:00"), { everyDays: 2, startsOn: "2026-10-24" });
    expect(isDue(every2, "2026-10-26")).toBe(true);
    expect(isDue(every2, "2026-10-27")).toBe(false);
  });

  it("asks for a dose only on its days, and doesn't count the others as missed", () => {
    const s = supplement("a", [every5], SAT);
    const now = { date: "2026-11-05", time: "12:00" };
    expect(dosesFor([s], [], "2026-11-04", now)).toEqual([]);
    expect(dosesFor([s], [], "2026-11-05", now).map((d) => d.state)).toEqual(["due"]);
    expect(supplementDays(s, [log("a", SAT, "e")], "2026-11-05", 6).map((d) => d.state)).toEqual([
      "taken", "off", "off", "off", "off", "pending",
    ]);
  });

  it("goes back to weekdays, and the next dates follow them", () => {
    const back = withInterval({ ...every5, days: [1] }, null);
    expect(back).toEqual({ id: "e", time: "09:00", meal: "with", days: [1] });
    expect(nextDates(back, SAT, 2)).toEqual(["2026-11-02", "2026-11-09"]);
  });

  it("says how often", () => {
    expect(describeEntry(every5)).toBe("With a meal · 09:00 · every 5 days");
  });

  it("is accepted by the server, and an interval with no start isn't", () => {
    const s = { id: newId(), name: "Vitamin D", startedOn: SAT, plan: [{ ...every5, id: newId() }] };
    expect(supplementSchema.safeParse(s).success).toBe(true);
    const { startsOn: _, ...noStart } = s.plan[0]!;
    expect(supplementSchema.safeParse({ ...s, plan: [noStart] }).success).toBe(false);
    expect(supplementSchema.safeParse({ ...s, plan: [{ ...s.plan[0], everyDays: 1 }] }).success).toBe(false);
  });
});
