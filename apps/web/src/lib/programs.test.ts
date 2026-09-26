import { describe, expect, it } from "vitest";
// The server's own validation. A library plan it rejected would fail the
// whole sync push, so every program is checked against it here.
import { planSchema } from "../../../api/src/schemas.js";
import { muscleFor } from "./exercises.js";
import { NO_FILTER, PROGRAMS, filterPrograms, planFromProgram, planName } from "./programs.js";

/** The rest choices the plan editor offers; anything else would show blank there. */
const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];

describe("the program library", () => {
  it("has unique ids", () => {
    expect(new Set(PROGRAMS.map((p) => p.id)).size).toBe(PROGRAMS.length);
  });

  for (const program of PROGRAMS) {
    describe(program.name, () => {
      it("cites a source", () => {
        expect(program.source).toMatch(/^https:\/\//);
      });

      it("produces plans the server accepts", () => {
        for (const workout of program.workouts) {
          const plan = planFromProgram(program, workout, () => crypto.randomUUID());
          const result = planSchema.safeParse(plan);
          expect(result.success, `${plan.name}: ${JSON.stringify(result.error?.issues)}`).toBe(true);
        }
      });

      it("uses library exercises and rest times the editor can show", () => {
        for (const workout of program.workouts) {
          for (const e of workout.exercises) {
            expect(muscleFor(e.name), e.name).toBeDefined();
            expect(REST_CHOICES, `${e.name} rest`).toContain(e.restSeconds);
          }
        }
      });

      it("gives each workout a distinct plan name", () => {
        const names = program.workouts.map((w) => planName(program, w));
        expect(new Set(names).size).toBe(names.length);
      });
    });
  }
});

describe("filterPrograms", () => {
  it("returns everything with no filter", () => {
    expect(filterPrograms(PROGRAMS, NO_FILTER)).toHaveLength(PROGRAMS.length);
  });

  it("combines filters", () => {
    const found = filterPrograms(PROGRAMS, { ...NO_FILTER, goal: "strength", days: 4 });
    expect(found.map((p) => p.id)).toEqual(["531-bbb"]);
  });

  it("finds programs by an exercise they contain", () => {
    const found = filterPrograms(PROGRAMS, { ...NO_FILTER, query: "power clean" });
    expect(found.map((p) => p.id)).toEqual(["starting-strength"]);
  });

  it("leaves out sessions longer than you have", () => {
    const found = filterPrograms(PROGRAMS, { ...NO_FILTER, maxMinutes: 45 });
    expect(found.every((p) => p.minutes <= 45)).toBe(true);
    expect(found.length).toBeGreaterThan(0);
  });
});

describe("planFromProgram", () => {
  const phul = PROGRAMS.find((p) => p.id === "phul")!;

  it("copies the workout with fresh ids and the suggested days", () => {
    const plan = planFromProgram(phul, phul.workouts[0]!, () => crypto.randomUUID());
    expect(plan.name).toBe("PHUL · Upper Power");
    expect(plan.days).toEqual([1]);
    expect(plan.exercises).toHaveLength(7);
    expect(new Set(plan.exercises.map((e) => e.id)).size).toBe(7);
    expect(plan.notes).toContain("Brandon Campbell");
  });

  it("can leave the schedule to you", () => {
    const plan = planFromProgram(phul, phul.workouts[0]!, () => crypto.randomUUID(), { schedule: false });
    expect(plan.days).toEqual([]);
  });

  it("names a single-workout program after the program", () => {
    const golden = PROGRAMS.find((p) => p.id === "golden-six")!;
    expect(planName(golden, golden.workouts[0]!)).toBe("Arnold's Golden Six");
  });
});
