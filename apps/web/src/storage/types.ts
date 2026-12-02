import type { ActivityLevel, FemaleStage, Goal, Nutrients, Sex, UnitSystem } from "@shapeshift/core";
import type { ThemeChoice } from "../theme.js";

/**
 * The body. One record, shared by every phase.
 *
 * Only facts that belong to the person are here. Goal and activity level live on
 * `Phase`, because those are exactly what differs between a cut and a bulk --
 * keeping them here would mean the same body disagreeing with itself.
 */
export interface Profile {
  sex: Sex;
  /** ISO date, e.g. "1994-06-15". Age is derived per entry, never stored. */
  birthDate: string;
  /**
   * Absent until setup is finished. Registration captures sex and birth date,
   * so a profile exists before height has been asked for.
   */
  heightCm?: number;
  unitSystem: UnitSystem;
  /** Square avatar as a data URL, resized before upload. */
  avatar?: string;
  /**
   * Women only, and only if she says. Sets the iron reference, and pregnancy or
   * breastfeeding pauses calorie targets -- the equations here aren't validated
   * for either.
   */
  femaleStage?: FemaleStage;
  /** Follows the account to every device. Absent: whatever this device last used. */
  theme?: ThemeChoice;
}

/**
 * A profile with everything the equations need.
 *
 * The app gates on this once, at the root, so no screen below carries a branch
 * for "what if height is missing" -- they take a ReadyProfile and can rely on it.
 */
export type ReadyProfile = Profile & { heightCm: number };

export function isReady(profile: Profile | null): profile is ReadyProfile {
  return profile !== null && typeof profile.heightCm === "number" && profile.heightCm > 0;
}

/**
 * A named stretch of training with one intent: "Winter bulk", "Spring cut",
 * "Post-injury rebuild".
 *
 * Phases are sequential and never overlap -- starting one closes the last. That
 * keeps the bands behind the charts unambiguous and matches how training blocks
 * actually run.
 */
export interface Phase {
  id: string;
  name: string;
  goal: Goal;
  activityLevel: ActivityLevel;
  /** ISO date the phase began. */
  startedAt: string;
  /** ISO date it ended. Undefined means this is the phase you are in now. */
  endedAt?: string;
}

/**
 * One measurement session. Everything except weight is optional: logging only
 * your weight is a legitimate entry, and the app shows what it can from that.
 *
 * All lengths in cm and mass in kg, always. Imperial exists only at the input
 * and display edges.
 *
 * Note there is deliberately no `phaseId`. Which phase an entry belongs to is
 * derived from its date (see `lib/phases.ts`), so the phase boundaries are the
 * single source of truth. Move a boundary and the affected entries follow;
 * there is no second copy of the answer to fall out of step.
 */
export interface Entry {
  id: string;
  /** ISO date, e.g. "2026-08-14". */
  recordedAt: string;
  weightKg: number;

  // Body composition (US Navy method).
  neckCm?: number;
  waistCm?: number;
  hipCm?: number;

  // Shape tracking, per body part.
  chestCm?: number;
  shouldersCm?: number;
  leftArmCm?: number;
  rightArmCm?: number;
  leftThighCm?: number;
  rightThighCm?: number;
  leftCalfCm?: number;
  rightCalfCm?: number;

  notes?: string;
}

/**
 * What kind of set this was. Only working sets count toward volume and
 * records: a warm-up at half your working weight is preparation, and letting it
 * into the totals would make a heavier warm-up look like progress.
 */
export type SetKind = "warmup" | "working" | "drop" | "failure";

/** One exercise as a plan prescribes it -- the target, not the performance. */
export interface PlanExercise {
  id: string;
  name: string;
  /** Muscle group, for grouping and the weekly split. */
  muscle?: string;
  /** Target number of working sets. */
  sets: number;
  /** Target reps. With `repsMax`, a range: 8-12. */
  repsMin: number;
  repsMax?: number;
  /** Optional starting load. Once you have logged it, the last session wins. */
  weightKg?: number;
  /** Rest between sets, in seconds. Drives the rest timer. */
  restSeconds?: number;
  notes?: string;
}

/**
 * A training plan: a named, reusable workout -- "Push A", "Lower body".
 *
 * A plan is a template. Starting it copies its exercises into a new workout,
 * so editing a plan later never rewrites what you already did.
 */
export interface TrainingPlan {
  id: string;
  name: string;
  notes?: string;
  /** Weekdays it is scheduled on, 0 = Sunday. Empty means unscheduled. */
  days: number[];
  exercises: PlanExercise[];
}

export interface WorkoutSet {
  id: string;
  kind: SetKind;
  /** Absent for bodyweight work. */
  weightKg?: number;
  reps?: number;
  /** Rate of perceived exertion, 1-10. */
  rpe?: number;
  done: boolean;
}

export interface WorkoutExercise {
  id: string;
  name: string;
  muscle?: string;
  /** The target carried over from the plan, shown against what you did. */
  repsMin?: number;
  repsMax?: number;
  restSeconds?: number;
  notes?: string;
  sets: WorkoutSet[];
}

/**
 * One training session as it actually happened.
 *
 * Exercises are copied in by name rather than referenced by id. History has to
 * survive the plan being edited or deleted, and "Bench press" in March and
 * "Bench press" in June are the same lift whichever plan they came from --
 * which is what makes per-exercise progress possible at all.
 */
export interface Workout {
  id: string;
  /** The plan it was started from, if any. A loose reference; may be gone. */
  planId?: string;
  name: string;
  /** ISO date, e.g. "2026-09-26". A session happens on a day, like an entry. */
  performedAt: string;
  durationMin?: number;
  notes?: string;
  exercises: WorkoutExercise[];
}

/** Where in the day a meal was eaten. */
export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

/**
 * Where a food's numbers came from: the German national food table (BLS 4.0),
 * a product's label via Open Food Facts, or typed in by hand.
 */
export type FoodSource = "bls" | "off" | "quick";

/**
 * One food in a meal.
 *
 * A food from a database carries its composition per 100 g and the grams eaten,
 * and what it contributed is derived from those -- so changing the portion
 * later recalculates it, offline, with no lookup. Composition is copied in
 * rather than referenced for the same reason a workout copies its exercises:
 * the log has to say what you ate even if the database entry changes.
 *
 * A quick-add has no composition, only the totals someone typed from a menu
 * or a packet, so it carries `nutrients` instead.
 */
export interface MealItem {
  id: string;
  name: string;
  /** The brand, for a packaged product. */
  brand?: string;
  source: FoodSource;
  /** BLS code or barcode. Absent for a quick-add. */
  code?: string;
  grams?: number;
  per100g?: Nutrients;
  /** Typed totals, for a quick-add only. */
  nutrients?: Nutrients;
}

/**
 * Something eaten, on a day, in a slot: one food or a plate of several.
 *
 * Adding a single food makes a meal of one item; a photographed plate is a
 * named meal of its ingredients. One shape for both keeps the day's arithmetic
 * a single sum.
 */
export interface Meal {
  id: string;
  /** ISO date, e.g. "2026-10-20". */
  eatenOn: string;
  slot: MealSlot;
  name?: string;
  /** The meal photo, stored separately -- see `storage/photos.ts`. */
  photoId?: string;
  notes?: string;
  items: MealItem[];
}

/** A meal kept to log again in one tap: "my usual breakfast". */
export interface SavedMeal {
  id: string;
  name: string;
  items: MealItem[];
}

/** A starred food, with everything needed to log it offline. */
export interface FavoriteFood {
  id: string;
  source: "bls" | "off";
  code: string;
  name: string;
  brand?: string;
  per100g: Nutrients;
  /** A labelled serving, when the product states one: "1 Becher", 150 g. */
  servingLabel?: string;
  servingGrams?: number;
}

/**
 * A drink kept to log in one tap: "my protein shake", "oat flat white".
 *
 * Composition is per 100 ml, the way EU labels state it for liquids, so a label
 * can be copied straight in.
 */
export interface Drink {
  id: string;
  name: string;
  brand?: string;
  /** The barcode, for a drink found in Open Food Facts: scanning it again finds this one. */
  code?: string;
  /** What a usual glass, cup or bottle holds. */
  servingMl: number;
  per100ml: Nutrients;
  /** Absent for a drink with none -- and for one whose caffeine isn't known. */
  caffeineMgPer100ml?: number;
}

/**
 * Something drunk, on a day.
 *
 * The drink's composition is copied in, as a meal copies its foods: the log has
 * to keep saying what you drank after the saved drink is edited or deleted.
 */
export interface DrinkLog {
  id: string;
  /** ISO date, e.g. "2026-10-27". */
  drunkOn: string;
  /** The preset key or saved drink it came from. A loose reference; may be gone. */
  drinkId?: string;
  name: string;
  ml: number;
  per100ml: Nutrients;
  caffeineMgPer100ml?: number;
}

/** How a dose sits with food. "any" is for one where the meal doesn't matter. */
export type MealTiming = "before" | "with" | "after" | "any";

/**
 * One line of a supplement's plan: a dose at a time, on some days of the week,
 * or every few days.
 */
export interface PlanEntry {
  id: string;
  /** Local clock time, "HH:MM". */
  time: string;
  meal: MealTiming;
  /**
   * Weekdays it runs on, 0 for Sunday, as Date.getDay counts them. Ignored when
   * `everyDays` is set, and kept as every day then, so the entry stays valid
   * for a client that predates the interval.
   */
  days: number[];
  /** Every this many days (2 or more) instead of on weekdays, counted from `startsOn`. */
  everyDays?: number;
  /** ISO date of the first dose of an interval; it's due again every `everyDays` after. */
  startsOn?: string;
}

/**
 * A supplement you take. An empty plan means it's saved but not scheduled yet,
 * and nothing asks you to take it.
 */
export interface Supplement {
  id: string;
  name: string;
  brand?: string;
  /** The barcode, for a supplement found in Open Food Facts: scanning it again finds this one. */
  code?: string;
  /** As the label says it: "1 capsule", "5 g". */
  dose?: string;
  /** ISO date it was added. Days before it aren't counted as missed. */
  startedOn: string;
  plan: PlanEntry[];
}

/**
 * A supplement taken, on a day. The name is copied in, as a drink log's is: the
 * history has to keep saying what you took after the supplement is deleted.
 */
export interface SupplementLog {
  id: string;
  /** ISO date, e.g. "2026-10-31". */
  takenOn: string;
  /** The supplement it came from. A loose reference; may be gone. */
  supplementId?: string;
  /** The plan entry this dose answers. A loose reference too: plans change. */
  entryId?: string;
  name: string;
  /** Local time, "HH:MM". Absent for a day ticked afterwards. */
  takenAt?: string;
}

/**
 * The persistence boundary.
 *
 * Every method is async even though the current implementation is synchronous
 * localStorage. That is deliberate: when phase 2 puts a real API behind this,
 * the implementation changes and not one screen does.
 */
export interface Store {
  getProfile(): Promise<Profile | null>;
  saveProfile(profile: Profile): Promise<void>;

  listPhases(): Promise<Phase[]>;
  savePhase(phase: Phase): Promise<void>;
  /** Rejects if the phase still contains entries -- see `localStore`. */
  deletePhase(id: string): Promise<void>;

  listEntries(): Promise<Entry[]>;
  saveEntry(entry: Entry): Promise<void>;
  deleteEntry(id: string): Promise<void>;

  listPlans(): Promise<TrainingPlan[]>;
  savePlan(plan: TrainingPlan): Promise<void>;
  deletePlan(id: string): Promise<void>;

  /** Oldest first, like entries. */
  listWorkouts(): Promise<Workout[]>;
  saveWorkout(workout: Workout): Promise<void>;
  deleteWorkout(id: string): Promise<void>;

  /** Oldest first, like entries. */
  listMeals(): Promise<Meal[]>;
  saveMeal(meal: Meal): Promise<void>;
  deleteMeal(id: string): Promise<void>;

  listSavedMeals(): Promise<SavedMeal[]>;
  saveSavedMeal(meal: SavedMeal): Promise<void>;
  deleteSavedMeal(id: string): Promise<void>;

  listFavoriteFoods(): Promise<FavoriteFood[]>;
  saveFavoriteFood(food: FavoriteFood): Promise<void>;
  deleteFavoriteFood(id: string): Promise<void>;

  listDrinks(): Promise<Drink[]>;
  saveDrink(drink: Drink): Promise<void>;
  deleteDrink(id: string): Promise<void>;

  /** Oldest first, like meals. */
  listDrinkLogs(): Promise<DrinkLog[]>;
  saveDrinkLog(log: DrinkLog): Promise<void>;
  deleteDrinkLog(id: string): Promise<void>;

  listSupplements(): Promise<Supplement[]>;
  saveSupplement(supplement: Supplement): Promise<void>;
  deleteSupplement(id: string): Promise<void>;

  /** Oldest first, like meals. */
  listSupplementLogs(): Promise<SupplementLog[]>;
  saveSupplementLog(log: SupplementLog): Promise<void>;
  deleteSupplementLog(id: string): Promise<void>;
}
