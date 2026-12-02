import type { Workout, WorkoutExercise } from "../storage/types.js";
import { MAX_SETS, nextSet } from "./training.js";
import type { WorkoutDraft } from "./useWorkoutDraft.js";

/*
 * Gym mode: one exercise and one set at a time, a workout clock that can be
 * paused, and as many extra sets as you want. Pure functions over the draft,
 * so the screen only decides what to show.
 */

/** Seconds of training so far, leaving out every pause. Frozen while paused. */
export function activeSeconds(draft: WorkoutDraft, now: number): number {
  const end = draft.pausedAt !== undefined ? Date.parse(draft.pausedAt) : now;
  return Math.max(0, (end - Date.parse(draft.startedAt) - (draft.pausedMs ?? 0)) / 1000);
}

/** Stops both clocks. A running rest keeps the time it had left. */
export function pauseDraft(draft: WorkoutDraft, now: number): WorkoutDraft {
  if (draft.pausedAt !== undefined) return draft;
  const { restUntil, ...rest } = draft;
  const next: WorkoutDraft = { ...rest, pausedAt: new Date(now).toISOString() };
  if (restUntil !== undefined) next.restLeft = Math.max(0, Math.ceil((Date.parse(restUntil) - now) / 1000));
  return next;
}

/** Starts both clocks again from where they stood. */
export function resumeDraft(draft: WorkoutDraft, now: number): WorkoutDraft {
  if (draft.pausedAt === undefined) return draft;
  const { pausedAt, restLeft, restTotal, ...rest } = draft;
  const next: WorkoutDraft = { ...rest, pausedMs: (draft.pausedMs ?? 0) + Math.max(0, now - Date.parse(pausedAt)) };
  // A rest that had already run out is not restarted; it would only ring.
  if (restLeft !== undefined && restLeft > 0) {
    next.restUntil = new Date(now + restLeft * 1000).toISOString();
    if (restTotal !== undefined) next.restTotal = restTotal;
  }
  return next;
}

/** The set to do next: the first one not done, or -1 when every set is. */
export function nextSetIndex(exercise: WorkoutExercise): number {
  return exercise.sets.findIndex((s) => !s.done);
}

/** The exercise to show: the stored one if it still exists, else the first with sets left. */
export function focusIndex(workout: Workout, stored: number | undefined): number {
  if (stored !== undefined && stored >= 0 && stored < workout.exercises.length) return stored;
  const open = workout.exercises.findIndex((e) => nextSetIndex(e) !== -1);
  return open === -1 ? Math.max(0, workout.exercises.length - 1) : open;
}

function withExercise(workout: Workout, index: number, change: (e: WorkoutExercise) => WorkoutExercise): Workout {
  return { ...workout, exercises: workout.exercises.map((e, i) => (i === index ? change(e) : e)) };
}

/** Records one set as done with the numbers that were lifted. */
export function logSet(
  workout: Workout,
  exerciseIndex: number,
  setIndex: number,
  values: { weightKg?: number | undefined; reps?: number | undefined },
): Workout {
  return withExercise(workout, exerciseIndex, (e) => ({
    ...e,
    sets: e.sets.map((s, i) => {
      if (i !== setIndex) return s;
      const { weightKg: _w, reps: _r, ...set } = s;
      return {
        ...set,
        ...(values.weightKg !== undefined && values.weightKg > 0 ? { weightKg: values.weightKg } : {}),
        ...(values.reps !== undefined ? { reps: values.reps } : {}),
        done: true,
      };
    }),
  }));
}

/**
 * One more set, beyond whatever the plan said. The plan's count is a target,
 * never a limit; only the server's own bound stops it.
 */
export function addSet(workout: Workout, exerciseIndex: number, newId: () => string): Workout {
  const exercise = workout.exercises[exerciseIndex];
  if (exercise === undefined || exercise.sets.length >= MAX_SETS) return workout;
  return withExercise(workout, exerciseIndex, (e) => ({ ...e, sets: [...e.sets, nextSet(e, newId)] }));
}

/** Which sets go past the plan's count. Warm-ups never do; with no plan, none do. */
export function extraSets(exercise: WorkoutExercise, planned: number | undefined): boolean[] {
  let working = 0;
  return exercise.sets.map((s) => s.kind !== "warmup" && ++working > (planned ?? Infinity));
}

/**
 * What the weight and rep steppers start at for a set. The load comes from the
 * set just done today, else the set's own pre-fill, else last time; the reps
 * from the set itself, else last time, else the set before, else the plan.
 */
export function setDefaults(
  exercise: WorkoutExercise,
  setIndex: number,
  last: WorkoutExercise | undefined,
): { weightKg?: number; reps?: number } {
  const own = exercise.sets[setIndex];
  const before = exercise.sets[setIndex - 1];
  const then = last?.sets.filter((s) => s.done)[setIndex];
  // A load changed on the set just done carries forward over the plan's pre-fill.
  const carried = own?.done !== true && before?.done === true ? before.weightKg : undefined;
  const weightKg = carried ?? own?.weightKg ?? then?.weightKg ?? before?.weightKg;
  const reps = own?.reps ?? then?.reps ?? before?.reps ?? exercise.repsMin;
  return { ...(weightKg !== undefined ? { weightKg } : {}), ...(reps !== undefined ? { reps } : {}) };
}
