import { z } from "zod";

/**
 * Request validation. Every body that reaches a handler has been through one of
 * these, so handlers never guess at shapes.
 */

/**
 * Password rules follow current NIST guidance: length is what matters, so the
 * floor is 12 characters with no composition rules. Forcing a symbol and a
 * digit pushes people toward "Password1!" and no further.
 */
export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12, "Use at least 12 characters.").max(200),
});

/**
 * Signing in accepts either identifier.
 *
 * Both email and username are stored lowercased, so one lowercased lookup can
 * match either column without a case-insensitive query.
 */
export const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1, "Enter your email or username.").max(254),
  password: z.string().min(1, "Enter your password.").max(200),
});

/** Lowercased, so two people cannot take the same name in different cases. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Usernames need at least 3 characters.")
  .max(30)
  .regex(/^[a-z0-9._-]+$/, "Use letters, numbers, dots, dashes or underscores.");

const personName = z.string().trim().min(1, "This can't be empty.").max(60);

/**
 * A birth date the equations can actually use.
 *
 * The format check alone let a mis-picked calendar year through: a date in the
 * current year is well-formed and derives an age of 0. Bounded at both ends so
 * neither a mistyped century nor a nearly-present date reaches a formula.
 *
 * The floor is 16 because of what this app *displays*, not privacy law. BMI for
 * anyone still growing is read against age-and-sex percentile curves, never the
 * WHO adult categories shown here, so "overweight" on a 13-year-old would be a
 * fabricated verdict. Mifflin-St Jeor was validated on 19-78 year olds, the
 * Navy equations on adult personnel, and the FFMI bands are adult. Below 16 the
 * numbers are not merely imprecise, they are the wrong instrument.
 */
const MIN_AGE_YEARS = 16;

export const birthDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date like 1994-06-15")
  .refine((value) => {
    const born = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(born.getTime())) return false;
    const cutoff = new Date();
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - MIN_AGE_YEARS);
    return born <= cutoff;
  }, `ShapeShift's equations are validated for ages ${MIN_AGE_YEARS} and up. If that year looks wrong, correct it.`)
  .refine(
    (value) => new Date(`${value}T00:00:00Z`) >= new Date("1900-01-01T00:00:00Z"),
    "That date of birth looks wrong — check the year.",
  );

export const registerSchema = credentialsSchema.extend({
  username: usernameSchema,
  firstName: personName,
  lastName: personName,
  sex: z.enum(["male", "female"]),
  birthDate: birthDateSchema,
});

/** Name and username, editable after the fact. */
export const accountSchema = z.object({
  username: usernameSchema,
  firstName: personName,
  lastName: personName,
});

/** Deleting an account needs its password, like changing it does. */
export const accountDeleteSchema = z.object({
  password: z.string().min(1).max(200),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(12, "Use at least 12 characters.").max(200),
});

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date like 2026-08-13");

const femaleStages = ["menstruating", "menopause", "not-menstruating", "pregnant", "breastfeeding"] as const;

/** Must match THEMES in apps/web/src/theme.tsx. */
const themes = ["iron", "volt", "bronze", "turf", "chalk", "track"] as const;

export const profileSchema = z.object({
  sex: z.enum(["male", "female"]),
  birthDate: birthDateSchema,
  /** Absent until setup is finished. */
  heightCm: z.number().positive().max(300).optional(),
  unitSystem: z.enum(["metric", "imperial"]),
  /*
   * A resized square avatar, inlined as a data URL. Capped because this column
   * is on the hot path of every profile read, and because an unbounded string
   * from the client is an easy way to fill a database.
   */
  avatar: z
    .string()
    .max(300_000, "That image is too large.")
    .regex(/^data:image\/(png|jpeg|webp);base64,/, "Unsupported image format.")
    .optional(),
  femaleStage: z.enum(femaleStages).optional(),
  theme: z.enum(themes).optional(),
});

/** The end of Spotify's sign-in, handed over by the browser that did it. */
export const spotifyConnectSchema = z.object({
  code: z.string().min(1).max(2000),
  // RFC 7636 bounds a PKCE verifier at 43-128 characters.
  verifier: z.string().min(43).max(128),
  redirectUri: z.string().url().max(300),
});

export const phaseSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  goal: z.enum(["sedentary", "cut", "maintain", "bulk"]),
  activityLevel: z.enum(["sedentary", "light", "moderate", "very", "extra"]),
  startedAt: isoDate,
  endedAt: isoDate.optional(),
});

/** Circumferences are optional but, when present, must be real measurements. */
const measurement = z.number().positive().max(500).optional();

export const entrySchema = z.object({
  id: z.string().uuid(),
  recordedAt: isoDate,
  weightKg: z.number().positive().max(700),
  neckCm: measurement,
  waistCm: measurement,
  hipCm: measurement,
  chestCm: measurement,
  shouldersCm: measurement,
  leftArmCm: measurement,
  rightArmCm: measurement,
  leftThighCm: measurement,
  rightThighCm: measurement,
  leftCalfCm: measurement,
  rightCalfCm: measurement,
  notes: z.string().max(2000).optional(),
});

/*
 * Training.
 *
 * Plans and workouts carry their exercises as nested lists, stored as JSON. The
 * bounds here are what stop that JSON being an unbounded blob: every level is
 * capped, and every number has to be something a person could actually lift.
 */
const shortText = z.string().trim().min(1).max(80);
const noteText = z.string().max(1000).optional();
const restSeconds = z.number().int().min(0).max(3600).optional();
const load = z.number().min(0).max(1000).optional();

export const planExerciseSchema = z.object({
  id: z.string().uuid(),
  name: shortText,
  muscle: z.string().trim().max(40).optional(),
  sets: z.number().int().min(1).max(20),
  repsMin: z.number().int().min(1).max(100),
  repsMax: z.number().int().min(1).max(100).optional(),
  weightKg: load,
  restSeconds,
  notes: noteText,
});

export const planSchema = z.object({
  id: z.string().uuid(),
  name: shortText,
  notes: noteText,
  days: z.array(z.number().int().min(0).max(6)).max(7),
  exercises: z.array(planExerciseSchema).max(40),
});

export const workoutSetSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["warmup", "working", "drop", "failure"]),
  weightKg: load,
  reps: z.number().int().min(0).max(1000).optional(),
  rpe: z.number().min(1).max(10).optional(),
  done: z.boolean(),
});

export const workoutExerciseSchema = z.object({
  id: z.string().uuid(),
  name: shortText,
  muscle: z.string().trim().max(40).optional(),
  repsMin: z.number().int().min(1).max(100).optional(),
  repsMax: z.number().int().min(1).max(100).optional(),
  restSeconds,
  notes: noteText,
  sets: z.array(workoutSetSchema).max(50),
});

export const workoutSchema = z.object({
  id: z.string().uuid(),
  planId: z.string().uuid().optional(),
  name: shortText,
  performedAt: isoDate,
  durationMin: z.number().int().min(0).max(24 * 60).optional(),
  notes: z.string().max(2000).optional(),
  exercises: z.array(workoutExerciseSchema).max(40),
});

/*
 * Nutrition.
 *
 * Like workouts, meals carry their foods as a nested list stored as JSON, and
 * the same rule holds: every level is capped and every number bounded to what a
 * food or a plate could actually contain.
 */
const grams = z.number().min(0).max(5000);

export const nutrientsSchema = z.object({
  kcal: z.number().min(0).max(20_000),
  proteinG: grams,
  carbsG: grams,
  fatG: grams,
  fiberG: grams,
  ironMg: z.number().min(0).max(1000).optional(),
});

/** Composition per 100 g can't exceed 100 g of anything, or ~900 kcal of pure fat. */
const per100gSchema = z.object({
  kcal: z.number().min(0).max(1000),
  proteinG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  fiberG: z.number().min(0).max(100),
  /** mg. Dried herbs reach ~100 mg/100 g; nothing a person eats approaches 1 g. */
  ironMg: z.number().min(0).max(1000).optional(),
});

const foodName = z.string().trim().min(1).max(160);
const brand = z.string().trim().max(120).optional();
const foodCode = z.string().trim().min(1).max(40);

export const mealItemSchema = z
  .object({
    id: z.string().uuid(),
    name: foodName,
    brand,
    source: z.enum(["bls", "off", "quick"]),
    code: foodCode.optional(),
    grams: z.number().positive().max(5000).optional(),
    per100g: per100gSchema.optional(),
    nutrients: nutrientsSchema.optional(),
  })
  // A food needs its composition and portion; a quick-add needs its totals.
  // Either half missing would make the item add nothing to the day, silently.
  .refine(
    (i) => (i.source === "quick" ? i.nutrients !== undefined : i.per100g !== undefined && i.grams !== undefined),
    "A food needs its grams and values per 100 g; a quick-add needs its totals.",
  );

const mealItems = z.array(mealItemSchema).max(60);

export const mealSchema = z.object({
  id: z.string().uuid(),
  eatenOn: isoDate,
  slot: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  name: z.string().trim().min(1).max(80).optional(),
  photoId: z.string().uuid().optional(),
  notes: z.string().max(1000).optional(),
  items: mealItems,
});

export const savedMealSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  items: mealItems.min(1),
});

export const favoriteFoodSchema = z.object({
  id: z.string().uuid(),
  source: z.enum(["bls", "off"]),
  code: foodCode,
  name: foodName,
  brand,
  per100g: per100gSchema,
  servingLabel: z.string().trim().max(60).optional(),
  servingGrams: z.number().positive().max(5000).optional(),
});

/*
 * Drinks. Composition is stated per 100 ml, as EU labels state it for liquids,
 * and is bounded like food per 100 g. Caffeine is capped well above espresso
 * (~130 mg/100 ml); nothing drunk by the cup comes near it.
 */
const ml = z.number().positive().max(5000);
const caffeine = z.number().min(0).max(500).optional();
const drinkName = z.string().trim().min(1).max(80);

export const drinkSchema = z.object({
  id: z.string().uuid(),
  name: drinkName,
  brand,
  /** The barcode, for a drink found in Open Food Facts: scanning it again finds this one. */
  code: foodCode.optional(),
  servingMl: ml,
  per100ml: per100gSchema,
  caffeineMgPer100ml: caffeine,
});

export const drinkLogSchema = z.object({
  id: z.string().uuid(),
  drunkOn: isoDate,
  /** A saved drink's id or a preset's key -- a loose reference, so not a uuid. */
  drinkId: z.string().trim().min(1).max(60).optional(),
  name: drinkName,
  ml,
  per100ml: per100gSchema,
  caffeineMgPer100ml: caffeine,
});

/*
 * Supplements. A plan entry says when: a local clock time, how it sits with a
 * meal, and which weekdays (0 is Sunday, as Date.getDay counts them) -- or
 * every few days from a start date.
 */
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 08:30.");
const supplementName = z.string().trim().min(1).max(80);

const planEntrySchema = z
  .object({
    id: z.string().uuid(),
    time: clockTime,
    meal: z.enum(["before", "with", "after", "any"]),
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    /** Every this many days, counted from `startsOn`, in place of the weekdays. */
    everyDays: z.number().int().min(2).max(90).optional(),
    startsOn: isoDate.optional(),
  })
  .refine((e) => (e.everyDays === undefined) === (e.startsOn === undefined), {
    message: "An interval needs both how often and when it starts.",
  });

export const supplementSchema = z.object({
  id: z.string().uuid(),
  name: supplementName,
  brand,
  /** The barcode, for a supplement found in Open Food Facts: scanning it again finds this one. */
  code: foodCode.optional(),
  dose: z.string().trim().min(1).max(40).optional(),
  startedOn: isoDate,
  plan: z.array(planEntrySchema).max(12),
});

export const supplementLogSchema = z.object({
  id: z.string().uuid(),
  takenOn: isoDate,
  /** Loose references, so a deleted supplement or a changed plan keeps its history. */
  supplementId: z.string().uuid().optional(),
  entryId: z.string().uuid().optional(),
  name: supplementName,
  takenAt: clockTime.optional(),
});

/**
 * A meal photo: a downscaled WebP or JPEG, inlined as a data URL like the
 * avatar. Capped so one table can't become the place a database fills up.
 */
export const mealPhotoSchema = z.object({
  data: z
    .string()
    .max(400_000, "That photo is too large.")
    .regex(/^data:image\/(jpeg|webp);base64,/, "Unsupported image format."),
});

/*
 * Sync payloads.
 *
 * A pushed record carries its tombstone state but NOT its updatedAt: the server
 * stamps that itself. Accepting a client's timestamp would let a device with a
 * wrong clock plant a record permanently in the future and win every subsequent
 * merge -- the one failure mode of last-writer-wins that is worth designing out.
 */
/** Asks only for records changed after this instant; absent, for everything. */
export const syncSinceSchema = z.object({ since: z.string().datetime().optional() });

export const syncPushSchema = z.object({
  /** As in syncSinceSchema: what the reply should contain. */
  since: z.string().datetime().optional(),
  profile: profileSchema.optional(),
  phases: z.array(phaseSchema.extend({ deleted: z.boolean().optional() })).max(500),
  entries: z.array(entrySchema.extend({ deleted: z.boolean().optional() })).max(5000),
  // Defaulted rather than required, so a client built before training existed
  // can still sync.
  plans: z.array(planSchema.extend({ deleted: z.boolean().optional() })).max(500).default([]),
  workouts: z
    .array(workoutSchema.extend({ deleted: z.boolean().optional() }))
    .max(5000)
    .default([]),
  // Defaulted for clients built before nutrition, as with training.
  meals: z.array(mealSchema.extend({ deleted: z.boolean().optional() })).max(20_000).default([]),
  savedMeals: z.array(savedMealSchema.extend({ deleted: z.boolean().optional() })).max(500).default([]),
  favoriteFoods: z
    .array(favoriteFoodSchema.extend({ deleted: z.boolean().optional() }))
    .max(1000)
    .default([]),
  // Defaulted for clients built before drinks.
  drinks: z.array(drinkSchema.extend({ deleted: z.boolean().optional() })).max(500).default([]),
  drinkLogs: z.array(drinkLogSchema.extend({ deleted: z.boolean().optional() })).max(50_000).default([]),
  // And before supplements.
  supplements: z.array(supplementSchema.extend({ deleted: z.boolean().optional() })).max(500).default([]),
  supplementLogs: z.array(supplementLogSchema.extend({ deleted: z.boolean().optional() })).max(50_000).default([]),
});
