import {
  ONE_REP_MAX_MAX_REPS,
  type UnitSystem,
  estimateOneRepMaxEpley,
  lbToKg,
} from "@shapeshift/core";
import type {
  PlanExercise,
  TrainingPlan,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "../storage/types.js";

/**
 * Training logic. Pure functions over plain records -- no storage, no React --
 * for the same reason as `phases.ts` and `merge.ts`: this is what decides what
 * counts as a record or a week's volume, so it has to be testable on its own.
 *
 * Everything is in kg. Pounds exist only at the display edge, as everywhere
 * else in the app.
 */

/**
 * Does this set count toward volume and records?
 *
 * Warm-ups never do. A set counts once it is ticked done -- an unticked row in
 * a finished workout is a set that was planned and skipped.
 */
export function counts(set: WorkoutSet): boolean {
  return set.kind !== "warmup" && set.done;
}

/** Load × reps for one set, in kg. Bodyweight sets move no external load. */
export function setVolume(set: WorkoutSet): number {
  if (!counts(set)) return 0;
  return (set.weightKg ?? 0) * (set.reps ?? 0);
}

export function exerciseVolume(exercise: WorkoutExercise): number {
  return exercise.sets.reduce((sum, set) => sum + setVolume(set), 0);
}

export function workoutVolume(workout: Workout): number {
  return workout.exercises.reduce((sum, e) => sum + exerciseVolume(e), 0);
}

/** Working sets performed, across the whole session. */
export function workoutSets(workout: Workout): number {
  return workout.exercises.reduce((sum, e) => sum + e.sets.filter(counts).length, 0);
}

/**
 * Epley estimate for one set, or undefined when the set can't support one:
 * no load, no reps, or more reps than the equation is valid for.
 */
export function setOneRepMax(set: WorkoutSet): number | undefined {
  if (!counts(set)) return undefined;
  const { weightKg, reps } = set;
  if (weightKg === undefined || weightKg <= 0) return undefined;
  if (reps === undefined || reps < 1 || reps > ONE_REP_MAX_MAX_REPS) return undefined;
  return estimateOneRepMaxEpley({ weightKg, reps });
}

function maxOf(values: Array<number | undefined>): number | undefined {
  let best: number | undefined;
  for (const v of values) if (v !== undefined && (best === undefined || v > best)) best = v;
  return best;
}

export function exerciseOneRepMax(exercise: WorkoutExercise): number | undefined {
  return maxOf(exercise.sets.map(setOneRepMax));
}

/** The heaviest counted set, preferring more reps at an equal load. */
export function topSet(exercise: WorkoutExercise): WorkoutSet | undefined {
  let best: WorkoutSet | undefined;
  for (const set of exercise.sets) {
    if (!counts(set) || set.weightKg === undefined) continue;
    if (
      best === undefined ||
      set.weightKg > (best.weightKg ?? 0) ||
      (set.weightKg === best.weightKg && (set.reps ?? 0) > (best.reps ?? 0))
    ) {
      best = set;
    }
  }
  return best;
}

/** Names are matched case- and space-insensitively: "Bench Press " is "bench press". */
export function sameExercise(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Latest first. Two sessions on one day tie on the date, so position breaks
 * the tie: workouts are kept in the order they were logged, and the later
 * one in the list is the later session -- a morning and an evening workout
 * must not swap which one counts as "last time".
 */
function newestFirst(workouts: Workout[]): Workout[] {
  return workouts
    .map((workout, index) => ({ workout, index }))
    .sort((a, b) => b.workout.performedAt.localeCompare(a.workout.performedAt) || b.index - a.index)
    .map(({ workout }) => workout);
}

/**
 * The last time an exercise was performed, for the "previous" column and the
 * starting weights. Skips a session with nothing ticked, which says nothing
 * about what you can lift.
 */
export function lastPerformance(
  workouts: Workout[],
  name: string,
  excludeWorkoutId?: string,
): WorkoutExercise | undefined {
  for (const workout of newestFirst(workouts)) {
    if (workout.id === excludeWorkoutId) continue;
    const match = workout.exercises.find(
      (e) => sameExercise(e.name, name) && e.sets.some((s) => s.done),
    );
    if (match !== undefined) return match;
  }
  return undefined;
}

/** The smallest sensible jump: 2.5 kg, or 5 lb for someone loading in pounds. */
export function loadIncrementKg(units: UnitSystem): number {
  return units === "metric" ? 2.5 : lbToKg(5);
}

export interface Suggestion {
  weightKg: number;
  reason: string;
}

/**
 * Double progression: work up the rep range at one load, and once every
 * working set reaches the top of it, add the smallest increment.
 *
 * Only suggests a jump when last time earned it. Anything short of that keeps
 * the same load, which is the other half of the method -- the reps still have
 * room to climb.
 */
export function suggestNext(
  last: WorkoutExercise | undefined,
  target: { repsMin?: number | undefined; repsMax?: number | undefined },
  units: UnitSystem,
): Suggestion | undefined {
  if (last === undefined) return undefined;
  const top = topSet(last);
  if (top === undefined || top.weightKg === undefined || top.weightKg <= 0) return undefined;

  const goal = target.repsMax ?? target.repsMin;
  const working = last.sets.filter((s) => counts(s) && s.weightKg === top.weightKg);
  const allHit = goal !== undefined && working.every((s) => (s.reps ?? 0) >= goal);

  if (allHit) {
    return {
      weightKg: top.weightKg + loadIncrementKg(units),
      reason: `Every working set reached ${goal} reps last time.`,
    };
  }
  return { weightKg: top.weightKg, reason: "Same load as last time — add reps first." };
}

/** The server's bounds on a workout, mirrored so nothing logged here can fail a sync. */
export const MAX_EXERCISES = 40;
export const MAX_SETS = 50;
export const MAX_LOAD_KG = 1000;

function blankSet(newId: () => string, weightKg?: number): WorkoutSet {
  const set: WorkoutSet = { id: newId(), kind: "working", done: false };
  if (weightKg !== undefined) set.weightKg = weightKg;
  return set;
}

/** A fresh exercise row for a workout, pre-loaded from the last time it was done. */
export function exerciseForWorkout(
  source: Pick<PlanExercise, "name"> & Partial<PlanExercise>,
  workouts: Workout[],
  units: UnitSystem,
  newId: () => string,
): WorkoutExercise {
  const last = lastPerformance(workouts, source.name);
  const suggestion = suggestNext(last, source, units);
  const weightKg = suggestion?.weightKg ?? source.weightKg;
  const count = source.sets ?? last?.sets.filter((s) => s.kind !== "warmup").length ?? 3;

  const exercise: WorkoutExercise = {
    id: newId(),
    name: source.name,
    sets: Array.from({ length: Math.max(1, count) }, () => blankSet(newId, weightKg)),
  };
  if (source.muscle !== undefined) exercise.muscle = source.muscle;
  if (source.repsMin !== undefined) exercise.repsMin = source.repsMin;
  if (source.repsMax !== undefined) exercise.repsMax = source.repsMax;
  const rest = source.restSeconds ?? last?.restSeconds;
  if (rest !== undefined) exercise.restSeconds = rest;
  return exercise;
}

/** Starting a plan: a new workout carrying copies of its exercises. */
export function workoutFromPlan(
  plan: TrainingPlan,
  workouts: Workout[],
  today: string,
  units: UnitSystem,
  newId: () => string,
): Workout {
  return {
    id: newId(),
    planId: plan.id,
    name: plan.name,
    performedAt: today,
    exercises: plan.exercises.map((e) => exerciseForWorkout(e, workouts, units, newId)),
  };
}

/** The same set again, for "add set": most people repeat the last one. */
export function nextSet(exercise: WorkoutExercise, newId: () => string): WorkoutSet {
  const last = exercise.sets[exercise.sets.length - 1];
  const set = blankSet(newId, last?.weightKg);
  if (last !== undefined && last.kind !== "warmup") set.kind = last.kind;
  return set;
}

/**
 * Closing a workout.
 *
 * A set with reps written in is kept and marked done even if it was never
 * ticked -- typing the number is the stronger signal. Rows left empty were
 * never performed and are dropped, along with any exercise that ends up with
 * no sets at all.
 */
export function finishWorkout(workout: Workout, durationMin?: number): Workout {
  const exercises = workout.exercises
    .map((e) => ({
      ...e,
      sets: e.sets
        .filter((s) => s.done || s.reps !== undefined)
        .map((s) => ({ ...s, done: true })),
    }))
    .filter((e) => e.sets.length > 0);

  const finished: Workout = { ...workout, exercises };
  if (durationMin !== undefined) finished.durationMin = durationMin;
  return finished;
}

// ---- Records ----------------------------------------------------------------

export interface ExerciseSession {
  workoutId: string;
  date: string;
  exercise: WorkoutExercise;
  top: WorkoutSet | undefined;
  oneRepMax: number | undefined;
  volume: number;
}

/** Every session of one exercise, oldest first. */
export function exerciseHistory(workouts: Workout[], name: string): ExerciseSession[] {
  const sessions: ExerciseSession[] = [];
  const ordered = [...workouts].sort((a, b) => a.performedAt.localeCompare(b.performedAt));
  for (const workout of ordered) {
    for (const exercise of workout.exercises) {
      if (!sameExercise(exercise.name, name) || !exercise.sets.some(counts)) continue;
      sessions.push({
        workoutId: workout.id,
        date: workout.performedAt,
        exercise,
        top: topSet(exercise),
        oneRepMax: exerciseOneRepMax(exercise),
        volume: exerciseVolume(exercise),
      });
    }
  }
  return sessions;
}

export interface ExerciseRecords {
  heaviest?: { weightKg: number; reps: number; date: string };
  oneRepMax?: { value: number; date: string };
  mostReps?: { reps: number; weightKg: number | undefined; date: string };
  volume?: { value: number; date: string };
  sessions: number;
}

export function exerciseRecords(workouts: Workout[], name: string): ExerciseRecords {
  const records: ExerciseRecords = { sessions: 0 };
  for (const session of exerciseHistory(workouts, name)) {
    records.sessions += 1;
    const { top, oneRepMax, volume, date } = session;
    if (top?.weightKg !== undefined) {
      const reps = top.reps ?? 0;
      const prior = records.heaviest;
      // More reps at the same load is the better lift.
      if (prior === undefined || top.weightKg > prior.weightKg || (top.weightKg === prior.weightKg && reps > prior.reps)) {
        records.heaviest = { weightKg: top.weightKg, reps, date };
      }
    }
    if (oneRepMax !== undefined && (records.oneRepMax === undefined || oneRepMax > records.oneRepMax.value)) {
      records.oneRepMax = { value: oneRepMax, date };
    }
    for (const set of session.exercise.sets) {
      if (!counts(set) || set.reps === undefined) continue;
      if (records.mostReps === undefined || set.reps > records.mostReps.reps) {
        records.mostReps = { reps: set.reps, weightKg: set.weightKg, date };
      }
    }
    if (volume > 0 && (records.volume === undefined || volume > records.volume.value)) {
      records.volume = { value: volume, date };
    }
  }
  return records;
}

/**
 * Which exercises in each workout beat every earlier session of the same lift,
 * by estimated one-rep max or by heaviest load.
 *
 * The first time a lift appears is not a record -- there is nothing to have
 * beaten -- otherwise every new exercise would announce itself as a PR.
 */
export function personalRecords(workouts: Workout[]): Map<string, string[]> {
  const byWorkout = new Map<string, string[]>();
  const best = new Map<string, { e1rm: number; load: number }>();
  const ordered = [...workouts].sort((a, b) => a.performedAt.localeCompare(b.performedAt));

  for (const workout of ordered) {
    for (const exercise of workout.exercises) {
      const key = exercise.name.trim().toLowerCase();
      const e1rm = exerciseOneRepMax(exercise) ?? 0;
      const load = topSet(exercise)?.weightKg ?? 0;
      if (e1rm === 0 && load === 0) continue;

      const previous = best.get(key);
      if (previous !== undefined && (e1rm > previous.e1rm || load > previous.load)) {
        const list = byWorkout.get(workout.id) ?? [];
        list.push(exercise.name);
        byWorkout.set(workout.id, list);
      }
      best.set(key, {
        e1rm: Math.max(e1rm, previous?.e1rm ?? 0),
        load: Math.max(load, previous?.load ?? 0),
      });
    }
  }
  return byWorkout;
}

/** Every exercise name you have logged, most recent first. */
export function loggedExerciseNames(workouts: Workout[]): string[] {
  const seen = new Map<string, string>();
  for (const workout of newestFirst(workouts)) {
    for (const exercise of workout.exercises) {
      const key = exercise.name.trim().toLowerCase();
      if (!seen.has(key) && exercise.sets.some(counts)) seen.set(key, exercise.name.trim());
    }
  }
  return [...seen.values()];
}

// ---- Weeks ------------------------------------------------------------------

function utc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  const d = utc(isoDate);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/** The Monday on or before a date. Training weeks run Monday to Sunday. */
export function weekStart(isoDate: string): string {
  const day = utc(isoDate).getUTCDay(); // 0 = Sunday
  return addDays(isoDate, -((day + 6) % 7));
}

export function weekday(isoDate: string): number {
  return utc(isoDate).getUTCDay();
}

export interface WeekSummary {
  week: string;
  workouts: number;
  sets: number;
  volume: number;
}

/** The last `count` weeks up to and including this one, oldest first. */
export function weeklySummary(workouts: Workout[], today: string, count: number): WeekSummary[] {
  const current = weekStart(today);
  const weeks: WeekSummary[] = [];
  for (let i = count - 1; i >= 0; i--) {
    weeks.push({ week: addDays(current, -7 * i), workouts: 0, sets: 0, volume: 0 });
  }
  const index = new Map(weeks.map((w, i) => [w.week, i]));
  for (const workout of workouts) {
    const i = index.get(weekStart(workout.performedAt));
    if (i === undefined) continue;
    const week = weeks[i]!;
    week.workouts += 1;
    week.sets += workoutSets(workout);
    week.volume += workoutVolume(workout);
  }
  return weeks;
}

/** Working sets per muscle group for workouts on or after `from`. */
export function setsByMuscle(workouts: Workout[], from: string): Array<[string, number]> {
  const totals = new Map<string, number>();
  for (const workout of workouts) {
    if (workout.performedAt < from) continue;
    for (const exercise of workout.exercises) {
      const n = exercise.sets.filter(counts).length;
      if (n === 0) continue;
      const muscle = exercise.muscle ?? "Other";
      totals.set(muscle, (totals.get(muscle) ?? 0) + n);
    }
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * Consecutive weeks, ending this week or last, with at least one workout.
 *
 * This week counts as unbroken even before you have trained in it -- it is
 * Monday morning, not a missed week -- so the streak only breaks once a whole
 * week has gone by empty.
 */
export function weekStreak(workouts: Workout[], today: string): number {
  const trained = new Set(workouts.map((w) => weekStart(w.performedAt)));
  let week = weekStart(today);
  if (!trained.has(week)) week = addDays(week, -7);
  let streak = 0;
  while (trained.has(week)) {
    streak += 1;
    week = addDays(week, -7);
  }
  return streak;
}

// ---- Plates -----------------------------------------------------------------

export const PLATES: Record<UnitSystem, number[]> = {
  metric: [25, 20, 15, 10, 5, 2.5, 1.25],
  imperial: [45, 35, 25, 10, 5, 2.5],
};

export const BARS: Record<UnitSystem, number[]> = {
  metric: [20, 15, 10],
  imperial: [45, 35, 15],
};

/**
 * Plates for one side of the bar, heaviest first, in display units.
 *
 * Greedy always lands exactly on any reachable load here, because the smallest
 * plate evenly divides every other one. `remainder` is whatever could not be made --
 * a target that isn't reachable with standard plates says so rather than
 * silently rounding someone's working weight.
 */
export function platesPerSide(
  total: number,
  bar: number,
  plates: number[],
): { plates: number[]; remainder: number } {
  let side = (total - bar) / 2;
  const out: number[] = [];
  if (side <= 0) return { plates: out, remainder: Math.max(0, total - bar) };
  for (const plate of plates) {
    while (side >= plate - 1e-9) {
      out.push(plate);
      side -= plate;
    }
  }
  return { plates: out, remainder: Math.round(side * 2 * 100) / 100 };
}

// ---- Display ----------------------------------------------------------------

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** Monday-first, the order a training week is planned in. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function formatDuration(minutes: number | undefined): string {
  if (minutes === undefined) return "—";
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m} min`;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** "8–12" or "5". */
export function repTarget(e: { repsMin?: number | undefined; repsMax?: number | undefined }): string | undefined {
  if (e.repsMin === undefined) return undefined;
  return e.repsMax !== undefined && e.repsMax !== e.repsMin ? `${e.repsMin}–${e.repsMax}` : `${e.repsMin}`;
}
