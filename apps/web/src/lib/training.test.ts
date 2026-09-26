import { describe, expect, it } from "vitest";
import type { TrainingPlan, Workout, WorkoutExercise, WorkoutSet } from "../storage/types.js";
import {
  exerciseRecords,
  finishWorkout,
  lastPerformance,
  personalRecords,
  platesPerSide,
  setVolume,
  setsByMuscle,
  suggestNext,
  weekStart,
  weekStreak,
  weeklySummary,
  workoutFromPlan,
  workoutSets,
  workoutVolume,
} from "./training.js";

let n = 0;
const id = () => `id-${++n}`;

function set(weightKg: number | undefined, reps: number | undefined, extra: Partial<WorkoutSet> = {}): WorkoutSet {
  const s: WorkoutSet = { id: id(), kind: "working", done: true, ...extra };
  if (weightKg !== undefined) s.weightKg = weightKg;
  if (reps !== undefined) s.reps = reps;
  return s;
}

function exercise(name: string, sets: WorkoutSet[], extra: Partial<WorkoutExercise> = {}): WorkoutExercise {
  return { id: id(), name, sets, ...extra };
}

function workout(performedAt: string, exercises: WorkoutExercise[]): Workout {
  return { id: id(), name: "Session", performedAt, exercises };
}

describe("volume", () => {
  it("counts working sets that were done, and nothing else", () => {
    expect(setVolume(set(100, 5))).toBe(500);
    expect(setVolume(set(60, 10, { kind: "warmup" }))).toBe(0);
    expect(setVolume(set(100, 5, { done: false }))).toBe(0);
    expect(setVolume(set(undefined, 12))).toBe(0);
  });

  it("totals a workout", () => {
    const w = workout("2026-09-21", [
      exercise("Bench press", [set(40, 10, { kind: "warmup" }), set(80, 8), set(80, 7)]),
      exercise("Pull-up", [set(undefined, 10), set(undefined, 8)]),
    ]);
    expect(workoutVolume(w)).toBe(80 * 8 + 80 * 7);
    expect(workoutSets(w)).toBe(4);
  });
});

describe("finishWorkout", () => {
  it("keeps ticked or filled-in sets and drops empty rows and exercises", () => {
    const w = workout("2026-09-21", [
      exercise("Squat", [set(100, 5), set(100, 5, { done: false }), set(100, undefined, { done: false })]),
      exercise("Leg curl", [set(40, undefined, { done: false })]),
    ]);
    const done = finishWorkout(w, 47);
    expect(done.durationMin).toBe(47);
    expect(done.exercises).toHaveLength(1);
    expect(done.exercises[0]!.sets).toHaveLength(2);
    expect(done.exercises[0]!.sets.every((s) => s.done)).toBe(true);
  });
});

describe("progression", () => {
  const history = [
    workout("2026-09-14", [exercise("Bench press", [set(60, 12), set(60, 12), set(60, 12)])]),
    workout("2026-09-17", [exercise("Bench press", [set(62.5, 10), set(62.5, 9), set(62.5, 8)])]),
  ];

  it("finds the most recent session, case-insensitively", () => {
    expect(lastPerformance(history, "bench PRESS ")?.sets[0]?.weightKg).toBe(62.5);
  });

  it("takes the later of two sessions on the same day", () => {
    const sameDay = [
      ...history,
      workout("2026-09-17", [exercise("Bench press", [set(65, 6)])]),
    ];
    expect(lastPerformance(sameDay, "Bench press")?.sets[0]?.weightKg).toBe(65);
  });

  it("adds the smallest increment once every working set reached the top of the range", () => {
    const last = history[0]!.exercises[0]!;
    expect(suggestNext(last, { repsMin: 8, repsMax: 12 }, "metric")?.weightKg).toBe(62.5);
  });

  it("holds the load while there are reps left to earn", () => {
    const last = history[1]!.exercises[0]!;
    expect(suggestNext(last, { repsMin: 8, repsMax: 12 }, "metric")?.weightKg).toBe(62.5);
  });

  it("starts a plan from the suggested load and the plan's set count", () => {
    const plan: TrainingPlan = {
      id: "p",
      name: "Push",
      days: [1],
      exercises: [{ id: "e", name: "Bench press", sets: 4, repsMin: 8, repsMax: 12, restSeconds: 120 }],
    };
    const w = workoutFromPlan(plan, history, "2026-09-21", "metric", id);
    expect(w.planId).toBe("p");
    const bench = w.exercises[0]!;
    expect(bench.sets).toHaveLength(4);
    expect(bench.sets.every((s) => s.weightKg === 62.5 && !s.done)).toBe(true);
    expect(bench.restSeconds).toBe(120);
    expect(bench.repsMax).toBe(12);
  });
});

describe("records", () => {
  const history = [
    workout("2026-09-01", [exercise("Squat", [set(100, 5)])]),
    workout("2026-09-08", [exercise("Squat", [set(100, 8)])]),
    workout("2026-09-15", [exercise("Squat", [set(90, 5)])]),
  ];

  it("summarises the best of each kind", () => {
    const r = exerciseRecords(history, "Squat");
    expect(r.sessions).toBe(3);
    expect(r.heaviest?.weightKg).toBe(100);
    expect(r.heaviest?.reps).toBe(8);
    // Epley: 100 · (1 + 8/30)
    expect(r.oneRepMax?.value).toBeCloseTo(126.667, 3);
    expect(r.oneRepMax?.date).toBe("2026-09-08");
    expect(r.mostReps?.reps).toBe(8);
  });

  it("flags a PR only when an earlier session was beaten", () => {
    const prs = personalRecords(history);
    expect(prs.get(history[0]!.id)).toBeUndefined();
    expect(prs.get(history[1]!.id)).toEqual(["Squat"]);
    expect(prs.get(history[2]!.id)).toBeUndefined();
  });
});

describe("weeks", () => {
  it("starts weeks on Monday", () => {
    expect(weekStart("2026-09-26")).toBe("2026-09-21"); // Saturday
    expect(weekStart("2026-09-21")).toBe("2026-09-21"); // Monday
    expect(weekStart("2026-09-27")).toBe("2026-09-21"); // Sunday
  });

  it("buckets workouts into weeks, oldest first", () => {
    const ws = [
      workout("2026-09-15", [exercise("Row", [set(50, 10)])]),
      workout("2026-09-22", [exercise("Row", [set(50, 10), set(50, 10)])]),
    ];
    const weeks = weeklySummary(ws, "2026-09-26", 3);
    expect(weeks.map((w) => w.week)).toEqual(["2026-09-07", "2026-09-14", "2026-09-21"]);
    expect(weeks.map((w) => w.sets)).toEqual([0, 1, 2]);
    expect(weeks[2]!.volume).toBe(1000);
  });

  it("counts a streak that has not trained yet this week", () => {
    const ws = [
      workout("2026-09-08", [exercise("Row", [set(50, 10)])]),
      workout("2026-09-15", [exercise("Row", [set(50, 10)])]),
    ];
    expect(weekStreak(ws, "2026-09-21")).toBe(2);
    expect(weekStreak(ws, "2026-09-28")).toBe(0);
  });

  it("totals sets per muscle group", () => {
    const ws = [
      workout("2026-09-22", [
        exercise("Bench", [set(80, 8), set(80, 8)], { muscle: "Chest" }),
        exercise("Row", [set(60, 10)], { muscle: "Back" }),
      ]),
      workout("2026-09-01", [exercise("Fly", [set(20, 12)], { muscle: "Chest" })]),
    ];
    expect(setsByMuscle(ws, "2026-09-21")).toEqual([
      ["Chest", 2],
      ["Back", 1],
    ]);
  });
});

describe("platesPerSide", () => {
  it("loads a bar heaviest plate first", () => {
    expect(platesPerSide(100, 20, [25, 20, 15, 10, 5, 2.5, 1.25])).toEqual({
      plates: [25, 15],
      remainder: 0,
    });
    expect(platesPerSide(225, 45, [45, 35, 25, 10, 5, 2.5])).toEqual({ plates: [45, 45], remainder: 0 });
  });

  it("reports a load standard plates cannot make", () => {
    expect(platesPerSide(21, 20, [25, 20, 15, 10, 5, 2.5, 1.25]).remainder).toBe(1);
  });

  it("returns nothing for the empty bar", () => {
    expect(platesPerSide(20, 20, [25])).toEqual({ plates: [], remainder: 0 });
  });
});
