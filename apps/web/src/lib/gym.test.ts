import { describe, expect, it } from "vitest";
import type { Workout, WorkoutExercise } from "../storage/types.js";
import {
  activeSeconds,
  addSet,
  extraSets,
  focusIndex,
  logSet,
  nextSetIndex,
  pauseDraft,
  resumeDraft,
  setDefaults,
} from "./gym.js";
import { MAX_SETS } from "./training.js";
import type { WorkoutDraft } from "./useWorkoutDraft.js";

const T0 = Date.parse("2026-12-02T10:00:00Z");
const at = (s: number) => T0 + s * 1000;
const iso = (s: number) => new Date(at(s)).toISOString();

let n = 0;
const newId = () => `id-${++n}`;

function exercise(name: string, sets: number, done = 0): WorkoutExercise {
  return {
    id: newId(),
    name,
    repsMin: 8,
    sets: Array.from({ length: sets }, (_, i) => ({
      id: newId(),
      kind: "working" as const,
      weightKg: 60,
      done: i < done,
      ...(i < done ? { reps: 8 } : {}),
    })),
  };
}

function workout(...exercises: WorkoutExercise[]): Workout {
  return { id: "w", name: "Upper A", performedAt: "2026-12-02", exercises };
}

function draft(extra: Partial<WorkoutDraft> = {}): WorkoutDraft {
  return { workout: workout(exercise("Bench press", 3)), startedAt: iso(0), ...extra };
}

describe("workout clock", () => {
  it("counts from the start while running", () => {
    expect(activeSeconds(draft(), at(90))).toBe(90);
  });

  it("stands still while paused and leaves the paused time out after resuming", () => {
    const paused = pauseDraft(draft(), at(60));
    expect(activeSeconds(paused, at(60))).toBe(60);
    expect(activeSeconds(paused, at(600))).toBe(60);

    const resumed = resumeDraft(paused, at(600));
    expect(resumed.pausedAt).toBeUndefined();
    expect(activeSeconds(resumed, at(630))).toBe(90);
  });

  it("adds up several pauses", () => {
    let d = pauseDraft(draft(), at(10));
    d = resumeDraft(d, at(20));
    d = pauseDraft(d, at(30));
    d = resumeDraft(d, at(50));
    expect(activeSeconds(d, at(60))).toBe(30);
  });

  it("ignores a second pause or a resume that isn't paused", () => {
    const paused = pauseDraft(draft(), at(10));
    expect(pauseDraft(paused, at(99))).toBe(paused);
    const running = draft();
    expect(resumeDraft(running, at(99))).toBe(running);
  });
});

describe("rest timer across a pause", () => {
  it("freezes the time left and starts it again on resume", () => {
    const resting = draft({ restUntil: iso(100), restTotal: 90 });
    const paused = pauseDraft(resting, at(40));
    expect(paused.restUntil).toBeUndefined();
    expect(paused.restLeft).toBe(60);
    expect(paused.restTotal).toBe(90);

    const resumed = resumeDraft(paused, at(500));
    expect(resumed.restLeft).toBeUndefined();
    expect(resumed.restUntil).toBe(iso(560));
  });

  it("drops a rest that had already run out", () => {
    const paused = pauseDraft(draft({ restUntil: iso(30), restTotal: 90 }), at(40));
    const resumed = resumeDraft(paused, at(50));
    expect(resumed.restUntil).toBeUndefined();
    expect(resumed.restTotal).toBeUndefined();
  });
});

describe("the set you are on", () => {
  it("is the first set not yet done", () => {
    expect(nextSetIndex(exercise("Row", 3, 1))).toBe(1);
    expect(nextSetIndex(exercise("Row", 3, 3))).toBe(-1);
  });

  it("opens on the stored exercise, else the first with sets left", () => {
    const w = workout(exercise("A", 2, 2), exercise("B", 3, 1), exercise("C", 3));
    expect(focusIndex(w, 2)).toBe(2);
    expect(focusIndex(w, undefined)).toBe(1);
    expect(focusIndex(w, 9)).toBe(1);
    expect(focusIndex(workout(exercise("A", 1, 1)), undefined)).toBe(0);
  });

  it("logs the numbers on the set and marks it done", () => {
    const w = workout(exercise("A", 3, 1));
    const next = logSet(w, 0, 1, { weightKg: 62.5, reps: 7 });
    expect(next.exercises[0]!.sets[1]).toMatchObject({ weightKg: 62.5, reps: 7, done: true });
    expect(next.exercises[0]!.sets[2]!.done).toBe(false);
    expect(w.exercises[0]!.sets[1]!.done).toBe(false);
  });

  it("logs a bodyweight set without a load", () => {
    const next = logSet(workout(exercise("Pull-up", 1)), 0, 0, { reps: 10 });
    expect(next.exercises[0]!.sets[0]).toMatchObject({ reps: 10, done: true });
    expect(next.exercises[0]!.sets[0]!.weightKg).toBeUndefined();
  });
});

describe("extra sets", () => {
  it("adds sets past what the plan prescribed", () => {
    let w = workout(exercise("A", 3, 3));
    w = addSet(w, 0, newId);
    w = addSet(w, 0, newId);
    expect(w.exercises[0]!.sets).toHaveLength(5);
    expect(nextSetIndex(w.exercises[0]!)).toBe(3);
    expect(w.exercises[0]!.sets[3]!.weightKg).toBe(60);
  });

  it("marks the sets past the plan's count, leaving warm-ups out", () => {
    let e = exercise("A", 3);
    e = { ...e, sets: [{ id: "w", kind: "warmup", done: true }, ...e.sets] };
    e = addSet(workout(e), 0, newId).exercises[0]!;
    expect(extraSets(e, 3)).toEqual([false, false, false, false, true]);
    expect(extraSets(e, undefined)).toEqual([false, false, false, false, false]);
  });

  it("stops only at the server's limit", () => {
    let w = workout(exercise("A", MAX_SETS));
    w = addSet(w, 0, newId);
    expect(w.exercises[0]!.sets).toHaveLength(MAX_SETS);
  });
});

describe("what the steppers start at", () => {
  it("carries a load changed on the last set over the plan's pre-fill", () => {
    const e = exercise("A", 3, 1);
    const raised = logSet(workout(e), 0, 0, { weightKg: 65, reps: 8 }).exercises[0]!;
    expect(setDefaults(raised, 1, undefined).weightKg).toBe(65);
  });

  it("prefers the set's own numbers", () => {
    const e = exercise("A", 2, 1);
    expect(setDefaults(e, 0, undefined)).toEqual({ weightKg: 60, reps: 8 });
  });

  it("falls back to last time, then to the set before it", () => {
    const e: WorkoutExercise = {
      id: "e",
      name: "A",
      sets: [
        { id: "s1", kind: "working", weightKg: 50, reps: 12, done: true },
        { id: "s2", kind: "working", done: false },
      ],
    };
    const last: WorkoutExercise = {
      id: "l",
      name: "A",
      sets: [{ id: "x", kind: "working", weightKg: 45, reps: 10, done: true }],
    };
    expect(setDefaults(e, 1, last)).toEqual({ weightKg: 50, reps: 12 });
    expect(setDefaults({ ...e, sets: [{ id: "s", kind: "working", done: false }] }, 0, last)).toEqual({
      weightKg: 45,
      reps: 10,
    });
  });
});
