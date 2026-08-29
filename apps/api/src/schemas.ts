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

export const registerSchema = credentialsSchema.extend({
  username: usernameSchema,
  firstName: personName,
  lastName: personName,
  sex: z.enum(["male", "female"]),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date like 1994-06-15"),
});

/** Name and username, editable after the fact. */
export const accountSchema = z.object({
  username: usernameSchema,
  firstName: personName,
  lastName: personName,
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(12, "Use at least 12 characters.").max(200),
});

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date like 2026-08-13");

export const profileSchema = z.object({
  sex: z.enum(["male", "female"]),
  birthDate: isoDate,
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
