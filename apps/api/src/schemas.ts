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

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date like 2026-08-13");

export const profileSchema = z.object({
  sex: z.enum(["male", "female"]),
  birthDate: isoDate,
  heightCm: z.number().positive().max(300),
  unitSystem: z.enum(["metric", "imperial"]),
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
