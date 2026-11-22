import { describe, expect, it } from "vitest";
import { addDays } from "../lib/nutrition.js";
import type { Workout } from "../storage/types.js";
import { DEMO_SEED, createRandom } from "./random.js";
import { demoEntries, demoPhases, demoPlans, demoProfile, demoWorkouts } from "./story.js";

const ctx = (today: string) => ({ today, random: createRandom(DEMO_SEED) });

describe("createRandom", () => {
  it("repeats for the same seed and stays in [0, 1)", () => {
    const a = createRandom(1);
    const b = createRandom(1);
    for (let i = 0; i < 100; i++) {
      const x = a.next();
      expect(x).toBe(b.next());
      expect(x >= 0 && x < 1).toBe(true);
    }
  });

  it("makes v4-shaped uuids", () => {
    expect(createRandom(1).uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("the demo story", () => {
  it("is deterministic", () => {
    const a = ctx("2026-11-21");
    const b = ctx("2026-11-21");
    expect(demoEntries(a, demoPhases(a))).toEqual(demoEntries(b, demoPhases(b)));
  });

  it("is a 31-year-old man, 178 cm, with no picture", () => {
    expect(demoProfile(ctx("2026-11-21"))).toEqual({
      sex: "male",
      birthDate: "1995-11-21",
      heightCm: 178,
      unitSystem: "metric",
    });
    expect(demoProfile(ctx("2028-02-29")).birthDate).toBe("1997-02-28");
  });

  it("has two contiguous phases, the second open", () => {
    const [cut, bulk] = demoPhases(ctx("2026-11-21"));
    expect(cut!.goal).toBe("cut");
    expect(bulk!.goal).toBe("bulk");
    expect(cut!.startedAt).toBe(addDays("2026-11-21", -181));
    expect(cut!.endedAt).toBe(bulk!.startedAt);
    expect(bulk!.endedAt).toBeUndefined();
  });

  it("ends today with a full tape and shows recomposition", () => {
    const c = ctx("2026-11-21");
    const e = demoEntries(c, demoPhases(c));
    const first = e[0]!;
    const last = e.at(-1)!;
    expect(last.recordedAt).toBe("2026-11-21");
    expect(last.neckCm).toBeDefined();
    expect(last.waistCm).toBeDefined();
    expect(Math.abs(last.weightKg - first.weightKg)).toBeLessThan(5);
    expect(first.waistCm! - last.waistCm!).toBeGreaterThanOrEqual(5);
    expect(last.rightArmCm! - first.rightArmCm!).toBeGreaterThanOrEqual(1);
  });

  it("starts with a full tape on the first day of the cut", () => {
    const c = ctx("2026-11-21");
    const phases = demoPhases(c);
    const first = demoEntries(c, phases)[0]!;
    expect(first.recordedAt).toBe(phases[0]!.startedAt);
    expect(first.waistCm).toBeGreaterThanOrEqual(91.5);
    expect(first.weightKg).toBeGreaterThanOrEqual(83.5);
  });

  it("keeps entries in date order, one per day", () => {
    const c = ctx("2026-11-21");
    const dates = demoEntries(c, demoPhases(c)).map((x) => x.recordedAt);
    expect(dates).toEqual([...new Set(dates)].sort());
  });

  it.each(["2026-11-21", "2028-03-01", "2027-01-01"])("keeps every date valid and on or before %s", (today) => {
    const c = ctx(today);
    const phases = demoPhases(c);
    const plans = demoPlans(c);
    const dates = [
      ...demoEntries(c, phases).map((x) => x.recordedAt),
      ...demoWorkouts(c, plans, phases).map((w) => w.performedAt),
    ];
    for (const d of dates) {
      expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(d))).toBe(false);
      expect(d <= today).toBe(true);
      expect(d >= phases[0]!.startedAt).toBe(true);
    }
  });

  it("uses the four PHUL workouts as plans", () => {
    const plans = demoPlans(ctx("2026-11-21"));
    expect(plans.map((p) => p.name).sort()).toEqual([
      "PHUL · Lower Hypertrophy",
      "PHUL · Lower Power",
      "PHUL · Upper Hypertrophy",
      "PHUL · Upper Power",
    ]);
  });

  it("trains recently and progresses the bench press", () => {
    const c = ctx("2026-11-21");
    const phases = demoPhases(c);
    const w = demoWorkouts(c, demoPlans(c), phases);
    expect(w.at(-1)!.performedAt >= addDays("2026-11-21", -4)).toBe(true);
    const top = (x: Workout) =>
      Math.max(
        ...x.exercises
          .find((e) => e.name === "Bench press")!
          .sets.filter((s) => s.kind === "working")
          .map((s) => s.weightKg ?? 0),
      );
    const benches = w.filter((x) => x.exercises.some((e) => e.name === "Bench press"));
    expect(top(benches.at(-1)!)).toBeGreaterThan(top(benches[0]!));
  });

  it("logs plausible sets: reps in range, warm-ups lighter than work", () => {
    const c = ctx("2026-11-21");
    const plans = demoPlans(c);
    const w = demoWorkouts(c, plans, demoPhases(c));
    for (const session of w) {
      for (const ex of session.exercises) {
        const working = ex.sets.filter((s) => s.kind === "working");
        expect(working.length).toBeGreaterThan(0);
        for (const s of working) {
          expect(s.reps!).toBeGreaterThanOrEqual(ex.repsMin!);
          expect(s.reps!).toBeLessThanOrEqual(ex.repsMax ?? ex.repsMin!);
          expect(s.done).toBe(true);
        }
        const heaviestWarmup = Math.max(0, ...ex.sets.filter((s) => s.kind === "warmup").map((s) => s.weightKg ?? 0));
        expect(heaviestWarmup).toBeLessThan(working[0]!.weightKg!);
      }
    }
  });
});
