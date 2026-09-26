import type { PlanExercise, TrainingPlan } from "../storage/types.js";
import { muscleFor } from "./exercises.js";

/**
 * Published training programs, ready to copy into your own plans.
 *
 * Every program here is a real, named routine with a public source, and each
 * one links to it. Nothing is invented: exercise order, sets and reps are as
 * the source prescribes. Where a source gives a range of sets ("3-4"), the
 * lower number is filled in and the range is kept in the exercise's cue, so
 * the plan starts at the conservative end and can be raised by hand.
 *
 * Load-percentage schemes (5/3/1, GZCLP's stages) can't be expressed as a fixed
 * sets × reps, so their rules go in the cues rather than being approximated.
 */

export type ProgramGoal = "strength" | "muscle" | "general";
export type ProgramLevel = "beginner" | "intermediate" | "advanced";
export type ProgramEquipment = "barbell" | "gym" | "dumbbells" | "bodyweight";

export interface ProgramWorkout {
  /** Short, shown after the program's short name: "PHUL · Upper Power". */
  name: string;
  /** Suggested weekdays, 0 = Sunday. */
  days: number[];
  exercises: Array<Omit<PlanExercise, "id">>;
}

export interface Program {
  id: string;
  name: string;
  /** Prefix for the plans it creates. */
  short: string;
  author: string;
  source: string;
  summary: string;
  goal: ProgramGoal;
  level: ProgramLevel;
  equipment: ProgramEquipment;
  daysPerWeek: number;
  /** Rough session length in minutes, for the filter. */
  minutes: number;
  /** How the workouts rotate and how to progress. Copied into each plan's notes. */
  howTo: string;
  workouts: ProgramWorkout[];
}

export const GOAL_LABEL: Record<ProgramGoal, string> = {
  strength: "Strength",
  muscle: "Build muscle",
  general: "General fitness",
};

export const LEVEL_LABEL: Record<ProgramLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export const EQUIPMENT_LABEL: Record<ProgramEquipment, string> = {
  barbell: "Barbell & rack",
  gym: "Full gym",
  dumbbells: "Dumbbells only",
  bodyweight: "Bodyweight",
};

/** One exercise. The muscle group comes from the library, so it can't disagree with it. */
function ex(
  name: string,
  sets: number,
  repsMin: number,
  repsMax?: number,
  restSeconds?: number,
  notes?: string,
): Omit<PlanExercise, "id"> {
  const out: Omit<PlanExercise, "id"> = { name, sets, repsMin };
  const muscle = muscleFor(name);
  if (muscle !== undefined) out.muscle = muscle;
  if (repsMax !== undefined && repsMax !== repsMin) out.repsMax = repsMax;
  if (restSeconds !== undefined) out.restSeconds = restSeconds;
  if (notes !== undefined) out.notes = notes;
  return out;
}

const MON = 1;
const TUE = 2;
const WED = 3;
const THU = 4;
const FRI = 5;
const SAT = 6;

export const PROGRAMS: readonly Program[] = [
  {
    id: "stronglifts-5x5",
    name: "StrongLifts 5×5",
    short: "5×5",
    author: "Mehdi Hadim",
    source: "https://stronglifts.com/stronglifts-5x5/workout-program/",
    summary:
      "Five barbell lifts, two alternating full-body workouts, three days a week. Add weight every session you complete all your reps.",
    goal: "strength",
    level: "beginner",
    equipment: "barbell",
    daysPerWeek: 3,
    minutes: 45,
    howTo:
      "Alternate A and B on three non-consecutive days (A-B-A one week, B-A-B the next). Add 2.5 kg to a lift each time you complete all its sets.",
    workouts: [
      {
        name: "Workout A",
        days: [MON, FRI],
        exercises: [
          ex("Back squat", 5, 5, undefined, 180),
          ex("Bench press", 5, 5, undefined, 180),
          ex("Barbell row", 5, 5, undefined, 180),
        ],
      },
      {
        name: "Workout B",
        days: [WED],
        exercises: [
          ex("Back squat", 5, 5, undefined, 180),
          ex("Overhead press", 5, 5, undefined, 180),
          ex("Deadlift", 1, 5, undefined, 180),
        ],
      },
    ],
  },
  {
    id: "starting-strength",
    name: "Starting Strength",
    short: "SS",
    author: "Mark Rippetoe",
    source: "https://startingstrength.com/get-started/programs",
    summary:
      "The classic novice barbell program: squat every session, alternate the presses, and pull heavy. Built to add weight as fast as a beginner can.",
    goal: "strength",
    level: "beginner",
    equipment: "barbell",
    daysPerWeek: 3,
    minutes: 60,
    howTo:
      "Alternate A and B on three days a week (A-B-A, then B-A-B). Rest 3–5 minutes between work sets. Add weight every session while you can.",
    workouts: [
      {
        name: "Workout A",
        days: [MON, FRI],
        exercises: [
          ex("Back squat", 3, 5, undefined, 240),
          ex("Bench press", 3, 5, undefined, 240),
          ex("Deadlift", 1, 5, undefined, 300),
        ],
      },
      {
        name: "Workout B",
        days: [WED],
        exercises: [
          ex("Back squat", 3, 5, undefined, 240),
          ex("Overhead press", 3, 5, undefined, 240),
          ex("Power clean", 5, 3, undefined, 180),
        ],
      },
    ],
  },
  {
    id: "gzclp",
    name: "GZCLP",
    short: "GZCLP",
    author: "Cody Lefever",
    source: "https://thefitness.wiki/routines/gzclp/",
    summary:
      "A tiered linear progression: one heavy main lift (T1), one volume lift (T2) and one accessory (T3) per session, rotating through four workouts.",
    goal: "strength",
    level: "beginner",
    equipment: "barbell",
    daysPerWeek: 3,
    minutes: 60,
    howTo:
      "Rotate A1, B1, A2, B2 over three days a week. The last set of each tier is as many reps as possible. T1 moves 5×3 → 6×2 → 10×1 when you stall; T2 moves 3×10 → 3×8 → 3×6.",
    workouts: [
      {
        name: "A1",
        days: [MON],
        exercises: [
          ex("Back squat", 5, 3, undefined, 180, "T1 — last set as many reps as possible"),
          ex("Bench press", 3, 10, undefined, 120, "T2"),
          ex("Lat pulldown", 3, 15, undefined, 90, "T3 — last set as many reps as possible"),
        ],
      },
      {
        name: "B1",
        days: [WED],
        exercises: [
          ex("Overhead press", 5, 3, undefined, 180, "T1 — last set as many reps as possible"),
          ex("Deadlift", 3, 10, undefined, 120, "T2"),
          ex("Dumbbell row", 3, 15, undefined, 90, "T3 — last set as many reps as possible"),
        ],
      },
      {
        name: "A2",
        days: [FRI],
        exercises: [
          ex("Bench press", 5, 3, undefined, 180, "T1 — last set as many reps as possible"),
          ex("Back squat", 3, 10, undefined, 120, "T2"),
          ex("Lat pulldown", 3, 15, undefined, 90, "T3 — last set as many reps as possible"),
        ],
      },
      {
        name: "B2",
        days: [],
        exercises: [
          ex("Deadlift", 5, 3, undefined, 180, "T1 — last set as many reps as possible"),
          ex("Overhead press", 3, 10, undefined, 120, "T2"),
          ex("Dumbbell row", 3, 15, undefined, 90, "T3 — last set as many reps as possible"),
        ],
      },
    ],
  },
  {
    id: "531-bbb",
    name: "5/3/1 Boring But Big",
    short: "BBB",
    author: "Jim Wendler",
    source: "https://www.jimwendler.com/blogs/jimwendler-com/101077382-boring-but-big",
    summary:
      "One main lift a day on Wendler's 5/3/1 waves, then five sets of ten on the same lift for size. Slow, steady and famously effective.",
    goal: "strength",
    level: "intermediate",
    equipment: "barbell",
    daysPerWeek: 4,
    minutes: 60,
    howTo:
      "Main lift: three sets on a 3-week wave from your training max (90% of your 1RM) — week 1 5/5/5+ at 65/75/85%, week 2 3/3/3+ at 70/80/90%, week 3 5/3/1+ at 75/85/95%. Then 5×10 at 50% of the training max.",
    workouts: [
      {
        name: "Press",
        days: [MON],
        exercises: [
          ex("Overhead press", 3, 1, 5, 180, "5/3/1 wave — see plan notes"),
          ex("Overhead press", 5, 10, undefined, 90, "Boring But Big: 50% of training max"),
          ex("Lat pulldown", 5, 10, undefined, 60, "Or chin-ups"),
        ],
      },
      {
        name: "Deadlift",
        days: [TUE],
        exercises: [
          ex("Deadlift", 3, 1, 5, 180, "5/3/1 wave — see plan notes"),
          ex("Deadlift", 5, 10, undefined, 90, "Boring But Big: 50% of training max"),
          ex("Hanging leg raise", 5, 10, 15, 60),
        ],
      },
      {
        name: "Bench",
        days: [THU],
        exercises: [
          ex("Bench press", 3, 1, 5, 180, "5/3/1 wave — see plan notes"),
          ex("Bench press", 5, 10, undefined, 90, "Boring But Big: 50% of training max"),
          ex("Dumbbell row", 5, 10, undefined, 60),
        ],
      },
      {
        name: "Squat",
        days: [FRI],
        exercises: [
          ex("Back squat", 3, 1, 5, 180, "5/3/1 wave — see plan notes"),
          ex("Back squat", 5, 10, undefined, 90, "Boring But Big: 50% of training max"),
          ex("Hanging leg raise", 5, 10, 15, 60),
        ],
      },
    ],
  },
  {
    id: "reddit-ppl",
    name: "Reddit PPL",
    short: "PPL",
    author: "u/Metallicadpa",
    source: "https://liftvault.com/programs/strength/reddit-ppl/",
    summary:
      "Push, pull, legs, twice a week. Heavy barbell work up front with a final set for as many reps as you can, then high-volume accessories.",
    goal: "muscle",
    level: "beginner",
    equipment: "gym",
    daysPerWeek: 6,
    minutes: 75,
    howTo:
      "Pull, Push, Legs, Pull, Push, Legs, rest. The last set of the main lift is as many reps as possible. Add 2.5 kg to upper-body lifts and 5 kg to lower-body lifts each session; take accessories from 8 to 12 reps before adding weight.",
    workouts: [
      {
        name: "Pull A",
        days: [MON],
        exercises: [
          ex("Deadlift", 1, 5, undefined, 180, "One all-out set of 5+"),
          ex("Lat pulldown", 3, 8, 12, 90, "Or pull-ups"),
          ex("Seated cable row", 3, 8, 12, 90),
          ex("Face pull", 5, 15, 20, 60),
          ex("Hammer curl", 4, 8, 12, 60),
          ex("Dumbbell curl", 4, 8, 12, 60),
        ],
      },
      {
        name: "Push A",
        days: [TUE],
        exercises: [
          ex("Bench press", 5, 5, undefined, 180, "Last set as many reps as possible"),
          ex("Overhead press", 3, 8, 12, 90),
          ex("Incline dumbbell press", 3, 8, 12, 90),
          ex("Triceps pushdown", 3, 8, 12, 60),
          ex("Lateral raise", 3, 15, 20, 60),
          ex("Overhead triceps extension", 3, 8, 12, 60),
        ],
      },
      {
        name: "Legs",
        days: [WED, SAT],
        exercises: [
          ex("Back squat", 3, 5, undefined, 180, "Last set as many reps as possible"),
          ex("Romanian deadlift", 3, 8, 12, 120),
          ex("Leg press", 3, 8, 12, 90),
          ex("Leg curl", 3, 8, 12, 60),
          ex("Standing calf raise", 5, 8, 12, 60),
        ],
      },
      {
        name: "Pull B",
        days: [THU],
        exercises: [
          ex("Barbell row", 5, 5, undefined, 180, "Last set as many reps as possible"),
          ex("Lat pulldown", 3, 8, 12, 90, "Or pull-ups"),
          ex("Seated cable row", 3, 8, 12, 90),
          ex("Face pull", 5, 15, 20, 60),
          ex("Hammer curl", 4, 8, 12, 60),
          ex("Dumbbell curl", 4, 8, 12, 60),
        ],
      },
      {
        name: "Push B",
        days: [FRI],
        exercises: [
          ex("Overhead press", 5, 5, undefined, 180, "Last set as many reps as possible"),
          ex("Bench press", 3, 8, 12, 90),
          ex("Incline dumbbell press", 3, 8, 12, 90),
          ex("Triceps pushdown", 3, 8, 12, 60),
          ex("Lateral raise", 3, 15, 20, 60),
          ex("Overhead triceps extension", 3, 8, 12, 60),
        ],
      },
    ],
  },
  {
    id: "phul",
    name: "PHUL",
    short: "PHUL",
    author: "Brandon Campbell",
    source: "https://www.muscleandstrength.com/workouts/phul-workout",
    summary:
      "Power Hypertrophy Upper Lower: two heavy days for strength and two higher-rep days for size, each muscle trained twice a week.",
    goal: "muscle",
    level: "intermediate",
    equipment: "gym",
    daysPerWeek: 4,
    minutes: 70,
    howTo:
      "Upper Power, Lower Power, rest, Upper Hypertrophy, Lower Hypertrophy, two rest days. Where the program says 3–4 sets, 3 are filled in — add the fourth when you recover well.",
    workouts: [
      {
        name: "Upper Power",
        days: [MON],
        exercises: [
          ex("Bench press", 3, 3, 5, 180, "3–4 sets"),
          ex("Barbell row", 3, 3, 5, 180, "3–4 sets"),
          ex("Incline dumbbell press", 3, 6, 10, 120, "3–4 sets"),
          ex("Lat pulldown", 3, 6, 10, 120, "3–4 sets"),
          ex("Overhead press", 2, 5, 8, 120, "2–3 sets"),
          ex("Barbell curl", 2, 6, 10, 90, "2–3 sets"),
          ex("Skull crusher", 2, 8, 12, 90, "2–3 sets"),
        ],
      },
      {
        name: "Lower Power",
        days: [TUE],
        exercises: [
          ex("Back squat", 3, 3, 5, 180, "3–4 sets"),
          ex("Deadlift", 3, 3, 5, 180, "3–4 sets"),
          ex("Bulgarian split squat", 3, 6, 10, 120, "3–4 sets"),
          ex("Leg curl", 3, 6, 10, 90, "3–4 sets"),
          ex("Standing calf raise", 3, 6, 10, 60, "3–4 sets"),
        ],
      },
      {
        name: "Upper Hypertrophy",
        days: [THU],
        exercises: [
          ex("Incline bench press", 3, 8, 12, 120, "3–4 sets"),
          ex("Seated cable row", 3, 8, 12, 90, "3–4 sets"),
          ex("Chest fly", 3, 8, 12, 60, "3–4 sets"),
          ex("Dumbbell row", 3, 8, 12, 90, "3–4 sets"),
          ex("Lateral raise", 3, 8, 12, 60, "3–4 sets"),
          ex("Dumbbell curl", 3, 8, 12, 60, "3–4 sets"),
          ex("Triceps pushdown", 3, 10, 15, 60, "3–4 sets"),
        ],
      },
      {
        name: "Lower Hypertrophy",
        days: [FRI],
        exercises: [
          ex("Lunge", 3, 8, 12, 90, "Barbell lunge, 3–4 sets"),
          ex("Leg press", 3, 8, 12, 90, "3–4 sets"),
          ex("Leg extension", 3, 8, 12, 60, "3–4 sets"),
          ex("Leg curl", 3, 8, 12, 60, "3–4 sets"),
          ex("Standing calf raise", 3, 8, 12, 60, "3–4 sets"),
          ex("Seated calf raise", 3, 8, 12, 60, "3–4 sets"),
        ],
      },
    ],
  },
  {
    id: "arnold-split",
    name: "Arnold Split",
    short: "Arnold",
    author: "Arnold Schwarzenegger",
    source: "https://gymgeek.com/workout-routines/arnold-split/",
    summary:
      "Chest & back, shoulders & arms, legs — each twice a week. The high-volume bodybuilding split Arnold trained on in his competitive years.",
    goal: "muscle",
    level: "advanced",
    equipment: "gym",
    daysPerWeek: 6,
    minutes: 90,
    howTo:
      "Run the three workouts twice a week with one rest day. Volume is high by design; where the split says 3–4 sets, 3 are filled in.",
    workouts: [
      {
        name: "Chest & Back",
        days: [MON, THU],
        exercises: [
          ex("Bench press", 3, 8, 10, 120, "3–4 sets"),
          ex("Incline bench press", 3, 8, 10, 120, "3–4 sets"),
          ex("Dumbbell pullover", 3, 8, 10, 90, "3–4 sets"),
          ex("Deadlift", 3, 8, 10, 180),
          ex("Chin-up", 3, 8, 10, 90, "Weighted once bodyweight is easy, 3–4 sets"),
          ex("Barbell row", 4, 8, 10, 90),
        ],
      },
      {
        name: "Shoulders & Arms",
        days: [TUE, FRI],
        exercises: [
          ex("Overhead press", 3, 8, 10, 120, "3–4 sets"),
          ex("Front raise", 3, 8, 10, 60, "3–4 sets"),
          ex("Lateral raise", 3, 8, 10, 60, "3–4 sets"),
          ex("Rear delt fly", 3, 8, 10, 60, "3–4 sets"),
          ex("Arnold press", 3, 8, 10, 90, "3–4 sets"),
          ex("Dumbbell curl", 4, 8, 12, 60),
          ex("Concentration curl", 4, 8, 12, 60),
          ex("Reverse curl", 3, 8, 12, 60, "3–4 sets"),
          ex("Overhead triceps extension", 4, 8, 12, 60, "Barbell, 4–5 sets"),
          ex("Skull crusher", 3, 8, 10, 60, "3–4 sets"),
        ],
      },
      {
        name: "Legs",
        days: [WED, SAT],
        exercises: [
          ex("Back squat", 3, 8, 10, 180, "3–4 sets"),
          ex("Front squat", 3, 8, 10, 120, "3–4 sets"),
          ex("Hack squat", 3, 8, 10, 120, "3–4 sets"),
          ex("Lunge", 3, 8, 10, 90, "3–4 sets"),
          ex("Leg curl", 3, 8, 10, 60, "3–4 sets"),
          ex("Deadlift", 3, 8, 10, 180, "3–4 sets"),
          ex("Standing calf raise", 3, 8, 10, 60, "Off a raised step"),
          ex("Seated calf raise", 2, 8, 10, 60),
        ],
      },
    ],
  },
  {
    id: "golden-six",
    name: "Arnold's Golden Six",
    short: "Golden Six",
    author: "Arnold Schwarzenegger",
    source: "https://liftvault.com/programs/bodybuilding/arnold-schwarzenegger-workout-routine-golden-six/",
    summary:
      "Six classic lifts, one full-body session, three days a week. Arnold's recommendation for people starting out.",
    goal: "muscle",
    level: "beginner",
    equipment: "barbell",
    daysPerWeek: 3,
    minutes: 60,
    howTo:
      "Three non-consecutive days a week. Rest 2 minutes between squat sets and no more than 90 seconds elsewhere. Add weight once you beat the rep target by 2–3 reps.",
    workouts: [
      {
        name: "Full body",
        days: [MON, WED, FRI],
        exercises: [
          ex("Back squat", 4, 10, undefined, 120),
          ex("Bench press", 3, 10, undefined, 90, "Wide grip"),
          ex("Chin-up", 3, 1, 15, 90, "As many as you can each set"),
          ex("Behind-the-neck press", 4, 10, undefined, 90, "An overhead press works if this bothers your shoulders"),
          ex("Barbell curl", 3, 10, undefined, 90),
          ex("Sit-up", 3, 15, 25, 60, "Bent-knee, as many as you can"),
        ],
      },
    ],
  },
  {
    id: "bwf-rr",
    name: "Bodyweight Recommended Routine",
    short: "RR",
    author: "r/bodyweightfitness",
    source: "https://antranik.org/rr/",
    summary:
      "Pull-ups, dips, squats, push-ups, rows and core — no equipment beyond a bar and something to dip on. Harder variations replace added weight.",
    goal: "general",
    level: "beginner",
    equipment: "bodyweight",
    daysPerWeek: 3,
    minutes: 60,
    howTo:
      "Three days a week. Do each strength pair back to back and rest 90 seconds. Pick the variation you can do for 5 reps; once you reach 3×8, move to the next, harder one.",
    workouts: [
      {
        name: "Full body",
        days: [MON, WED, FRI],
        exercises: [
          ex("Pull-up", 3, 5, 8, 90, "Pair 1. Start with scapular pulls or negatives"),
          ex("Dip", 3, 5, 8, 90, "Pair 1. Start with negatives"),
          ex("Bodyweight squat", 3, 5, 8, 90, "Pair 2. Progress to split and single-leg squats"),
          ex("L-sit", 3, 1, 3, 90, "Pair 2. Hold 10–30 s per set; foot-supported to start"),
          ex("Push-up", 3, 5, 8, 90, "Pair 3. Wall or incline push-ups to start"),
          ex("Inverted row", 3, 5, 8, 90, "Pair 3. Raise the bar to make it easier"),
          ex("Ab wheel rollout", 3, 8, 12, 60, "Core triplet"),
          ex("Pallof press", 3, 8, 12, 60, "Core triplet, band"),
          ex("Reverse hyperextension", 3, 8, 12, 60, "Core triplet"),
        ],
      },
    ],
  },
  {
    id: "legion-db-full-body",
    name: "Full-Body Dumbbell",
    short: "DB",
    author: "Legion Athletics",
    source: "https://legionathletics.com/full-body-dumbbell-workout-routine/",
    summary:
      "Three different full-body sessions using nothing but a pair of dumbbells — squat, hinge, lunge, press and row every week. Good for a home setup.",
    goal: "general",
    level: "beginner",
    equipment: "dumbbells",
    daysPerWeek: 3,
    minutes: 50,
    howTo:
      "Workouts 1, 2 and 3 on three non-consecutive days. Stay one or two reps short of failure; add weight once every set hits 10 reps.",
    workouts: [
      {
        name: "Workout 1",
        days: [MON],
        exercises: [
          ex("Dumbbell deadlift", 3, 8, 10, 180),
          ex("Lunge", 3, 8, 10, 180, "Dumbbell lunge"),
          ex("Dumbbell shoulder press", 3, 8, 10, 120, "Standing"),
          ex("Dumbbell curl", 3, 8, 10, 120),
        ],
      },
      {
        name: "Workout 2",
        days: [WED],
        exercises: [
          ex("Dumbbell bench press", 3, 8, 10, 180),
          ex("Dumbbell front squat", 3, 8, 10, 180),
          ex("Dumbbell Romanian deadlift", 3, 8, 10, 120),
          ex("Dumbbell pullover", 3, 8, 10, 120),
        ],
      },
      {
        name: "Workout 3",
        days: [FRI],
        exercises: [
          ex("Bulgarian split squat", 3, 8, 10, 180),
          ex("Dumbbell row", 3, 8, 10, 180, "One arm at a time"),
          ex("Incline dumbbell press", 3, 8, 10, 120),
          ex("Lateral raise", 3, 8, 10, 120),
        ],
      },
    ],
  },
];

// ---- Filtering ----------------------------------------------------------------

export interface ProgramFilter {
  query: string;
  goal: ProgramGoal | "";
  level: ProgramLevel | "";
  equipment: ProgramEquipment | "";
  /** Exact days per week, or "" for any. */
  days: number | "";
  /** Longest session you have time for, in minutes, or "" for any. */
  maxMinutes: number | "";
}

export const NO_FILTER: ProgramFilter = {
  query: "",
  goal: "",
  level: "",
  equipment: "",
  days: "",
  maxMinutes: "",
};

export function filterPrograms(programs: readonly Program[], f: ProgramFilter): Program[] {
  const q = f.query.trim().toLowerCase();
  return programs.filter((p) => {
    if (f.goal !== "" && p.goal !== f.goal) return false;
    if (f.level !== "" && p.level !== f.level) return false;
    if (f.equipment !== "" && p.equipment !== f.equipment) return false;
    if (f.days !== "" && p.daysPerWeek !== f.days) return false;
    if (f.maxMinutes !== "" && p.minutes > f.maxMinutes) return false;
    if (q === "") return true;
    // Search reaches the exercises too: "deadlift" should find every program that has one.
    const haystack = [
      p.name,
      p.author,
      p.summary,
      ...p.workouts.flatMap((w) => [w.name, ...w.exercises.map((e) => e.name)]),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

/** The name a program's workout gets as one of your plans. */
export function planName(program: Program, workout: ProgramWorkout): string {
  return program.workouts.length === 1 ? program.name : `${program.short} · ${workout.name}`;
}

/**
 * A program workout as a plan of your own: a full copy, so editing it later
 * changes nothing in the library and nothing in anyone else's copy.
 */
export function planFromProgram(
  program: Program,
  workout: ProgramWorkout,
  newId: () => string,
  { schedule = true }: { schedule?: boolean } = {},
): TrainingPlan {
  const notes = `From ${program.name} (${program.author}). ${program.howTo} Source: ${program.source}`;
  return {
    id: newId(),
    name: planName(program, workout),
    // Plan notes are capped at 1,000 characters on the server.
    notes: notes.length > 1000 ? `${notes.slice(0, 999)}…` : notes,
    days: schedule ? [...workout.days] : [],
    exercises: workout.exercises.map((e) => ({ ...e, id: newId() })),
  };
}
