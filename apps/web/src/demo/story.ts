import { addDays } from "../lib/nutrition.js";
import { PROGRAMS, planFromProgram } from "../lib/programs.js";
import type { Entry, Phase, Profile, TrainingPlan, Workout, WorkoutExercise, WorkoutSet } from "../storage/types.js";
import type { Random } from "./random.js";

/**
 * The demo's body and training: one anonymous man, about 31, six months in.
 *
 * The point of the story is recomposition. Over the whole span the scale moves
 * a few kilos while the waist comes in and the arms and chest grow -- which is
 * exactly what this app exists to make visible. Twelve weeks of cutting, then a
 * lean bulk that is still running today.
 */

export interface StoryContext {
  /** Local ISO date the story ends on. */
  today: string;
  random: Random;
}

/** Days from the cut's start to today, and from the bulk's start to today. */
const CUT_START = -181;
const BULK_START = -97;

const NOTES = ["Morning, fasted", "After a rest day", "Slept badly", "Post-holiday"] as const;

function parse(iso: string): [number, number, number] {
  return iso.split("-").map(Number) as [number, number, number];
}

function daysBetween(from: string, to: string): number {
  const [ay, am, ad] = parse(from);
  const [by, bm, bd] = parse(to);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

function weekday(iso: string): number {
  const [y, m, d] = parse(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const round = (x: number, step: number) => Math.round(x / step) * step;
/** Fast at first, then slowing -- how a cut actually goes. */
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

export function demoProfile({ today }: StoryContext): Profile {
  const [y, m, d] = parse(today);
  const day = m === 2 && d === 29 ? 28 : d;
  const birthDate = `${y - 31}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { sex: "male", birthDate, heightCm: 178, unitSystem: "metric" };
}

export function demoPhases({ today, random }: StoryContext): Phase[] {
  const bulkStart = addDays(today, BULK_START);
  return [
    {
      id: random.uuid(),
      name: "Summer cut",
      goal: "cut",
      activityLevel: "moderate",
      startedAt: addDays(today, CUT_START),
      endedAt: bulkStart,
    },
    { id: random.uuid(), name: "Lean bulk", goal: "bulk", activityLevel: "moderate", startedAt: bulkStart },
  ];
}

/** [cut start, cut end, today] for each measurement. */
const ANCHORS = {
  weightKg: [84.0, 78.5, 80.5],
  waistCm: [92.0, 84.0, 85.0],
  neckCm: [38.0, 38.0, 38.5],
  hipCm: [99.0, 95.0, 96.0],
  chestCm: [100.0, 98.0, 101.0],
  shouldersCm: [118.0, 116.0, 119.0],
  rightArmCm: [35.0, 34.5, 36.5],
  rightThighCm: [58.0, 56.5, 58.0],
  rightCalfCm: [38.0, 37.8, 38.4],
} as const;

type Measure = keyof typeof ANCHORS;

/** Where the trend sits on a date, before any day-to-day noise. */
function trend(measure: Measure, date: string, cutStart: string, bulkStart: string, today: string): number {
  const [start, turn, end] = ANCHORS[measure];
  if (date < bulkStart) {
    const t = clamp01(daysBetween(cutStart, date) / daysBetween(cutStart, bulkStart));
    return start + (turn - start) * easeOut(t);
  }
  const t = clamp01(daysBetween(bulkStart, date) / Math.max(1, daysBetween(bulkStart, today)));
  return turn + (end - turn) * t;
}

export function demoEntries({ today, random }: StoryContext, phases: Phase[]): Entry[] {
  const cutStart = phases[0]!.startedAt;
  const bulkStart = phases[1]!.startedAt;
  const at = (m: Measure, date: string) => trend(m, date, cutStart, bulkStart, today);
  const tape = (m: Measure, date: string, offset = 0) => round(at(m, date) + offset + random.between(-0.2, 0.2), 0.5);
  const weight = (date: string) => round(at("weightKg", date) + random.between(-0.5, 0.5), 0.1);

  // A full tape on the cut's first day and on today's weekday each week, with
  // two weigh-ins in between.
  const full = new Set<string>([cutStart]);
  for (let date = today; date > cutStart; date = addDays(date, -7)) full.add(date);
  const weighIns = new Set<string>();
  for (const date of full) {
    for (const gap of [2, 4]) {
      const d = addDays(date, gap);
      if (d <= today && !full.has(d)) weighIns.add(d);
    }
  }

  const dates = [...full, ...weighIns].sort();
  return dates.map((date) => {
    const entry: Entry = { id: random.uuid(), recordedAt: date, weightKg: Number(weight(date).toFixed(1)) };
    if (full.has(date)) {
      entry.neckCm = tape("neckCm", date);
      entry.waistCm = tape("waistCm", date);
      entry.hipCm = tape("hipCm", date);
      entry.chestCm = tape("chestCm", date);
      entry.shouldersCm = tape("shouldersCm", date);
      entry.rightArmCm = tape("rightArmCm", date);
      entry.leftArmCm = tape("rightArmCm", date, -0.3);
      entry.rightThighCm = tape("rightThighCm", date);
      entry.leftThighCm = tape("rightThighCm", date, -0.4);
      entry.rightCalfCm = tape("rightCalfCm", date);
      entry.leftCalfCm = tape("rightCalfCm", date, -0.2);
    }
    if (random.chance(1 / 6)) entry.notes = random.pick(NOTES);
    return entry;
  });
}

export function demoPlans({ random }: StoryContext): TrainingPlan[] {
  const phul = PROGRAMS.find((p) => p.id === "phul");
  if (phul === undefined) throw new Error("The PHUL program is missing from the library.");
  return phul.workouts.map((w) => planFromProgram(phul, w, random.uuid));
}

/** Working loads on the first day of the cut, kg. */
const START_KG: Readonly<Record<string, number>> = {
  "Bench press": 80,
  "Barbell row": 70,
  "Incline dumbbell press": 26,
  "Lat pulldown": 60,
  "Overhead press": 47.5,
  "Barbell curl": 30,
  "Skull crusher": 25,
  "Back squat": 100,
  Deadlift: 130,
  "Bulgarian split squat": 20,
  "Leg curl": 40,
  "Standing calf raise": 80,
  "Incline bench press": 65,
  "Seated cable row": 60,
  "Chest fly": 14,
  "Dumbbell row": 30,
  "Lateral raise": 10,
  "Dumbbell curl": 14,
  "Triceps pushdown": 25,
  Lunge: 50,
  "Leg press": 160,
  "Leg extension": 50,
  "Seated calf raise": 40,
};

/** What a gym's plates and dumbbells allow. */
const roundLoad = (kg: number) => (kg < 20 ? round(kg, 1) : round(kg, 2.5));

/** Strength held through the cut, and about ten per cent added in the bulk. */
function workingLoad(name: string, date: string, cutStart: string, bulkStart: string, today: string): number {
  const start = START_KG[name];
  if (start === undefined) throw new Error(`No starting load for ${name}.`);
  const cut = clamp01(daysBetween(cutStart, date) / daysBetween(cutStart, bulkStart));
  const bulk = clamp01(daysBetween(bulkStart, date) / Math.max(1, daysBetween(bulkStart, today)));
  return roundLoad(start * (1 + 0.02 * cut + 0.1 * bulk));
}

export function demoWorkouts({ today, random }: StoryContext, plans: TrainingPlan[], phases: Phase[]): Workout[] {
  const cutStart = phases[0]!.startedAt;
  const bulkStart = phases[1]!.startedAt;
  // Never skipped in the last week, so the demo always looks like someone training now.
  const recent = addDays(today, -7);
  const workouts: Workout[] = [];

  for (let date = cutStart; date <= today; date = addDays(date, 1)) {
    for (const plan of plans) {
      if (!plan.days.includes(weekday(date))) continue;
      if (date < recent && random.chance(0.08)) continue;

      const exercises = plan.exercises.map((ex, index): WorkoutExercise => {
        const load = workingLoad(ex.name, date, cutStart, bulkStart, today);
        const warmups = index === 0 ? [0.5, 0.7] : index === 1 ? [0.7] : [];
        const sets: WorkoutSet[] = [
          ...warmups.map((f) => ({
            id: random.uuid(),
            kind: "warmup" as const,
            weightKg: roundLoad(load * f),
            reps: ex.repsMax ?? ex.repsMin,
            done: true,
          })),
          ...Array.from({ length: ex.sets }, () => ({
            id: random.uuid(),
            kind: "working" as const,
            weightKg: load,
            reps: random.int(ex.repsMin, ex.repsMax ?? ex.repsMin),
            rpe: random.int(7, 9),
            done: true,
          })),
        ];
        const out: WorkoutExercise = { id: random.uuid(), name: ex.name, repsMin: ex.repsMin, sets };
        if (ex.muscle !== undefined) out.muscle = ex.muscle;
        if (ex.repsMax !== undefined) out.repsMax = ex.repsMax;
        if (ex.restSeconds !== undefined) out.restSeconds = ex.restSeconds;
        return out;
      });

      workouts.push({
        id: random.uuid(),
        planId: plan.id,
        name: plan.name,
        performedAt: date,
        durationMin: random.int(55, 75),
        exercises,
      });
    }
  }
  return workouts;
}
