import type { ActivityLevel, Goal } from "@shapeshift/core";
import type { Entry, Phase, Profile } from "./types.js";

/**
 * One-time migration from the single-profile shape to profile + phases.
 *
 * The v1 profile carried `goal` and `activityLevel`; those now belong to a
 * phase. Everything already logged came from one continuous stretch of
 * training, so it becomes one phase that inherits those settings.
 *
 * Entries are not touched. Phase membership is derived from dates, so there is
 * no per-entry field to backfill and nothing to get wrong.
 */

/** The v1 profile, as it was written to storage before phases existed. */
export interface LegacyProfile {
  sex: Profile["sex"];
  birthDate: string;
  heightCm: number;
  unitSystem: Profile["unitSystem"];
  goal: Goal;
  activityLevel: ActivityLevel;
}

export interface MigrationResult {
  profile: Profile;
  phase: Phase;
}

/**
 * Splits a legacy profile into the body record and its opening phase.
 *
 * The phase starts at the earliest entry so its band covers the whole chart
 * rather than beginning wherever the migration happened to run. With no entries
 * yet it starts today. It is left open (no `endedAt`) because it is the phase
 * the user is still in.
 */
export function migrateLegacyProfile(
  legacy: LegacyProfile,
  entries: Entry[],
  today: string,
  newId: () => string,
): MigrationResult {
  const earliest = entries
    .map((e) => e.recordedAt)
    .sort((a, b) => a.localeCompare(b))[0];

  return {
    profile: {
      sex: legacy.sex,
      birthDate: legacy.birthDate,
      heightCm: legacy.heightCm,
      unitSystem: legacy.unitSystem,
    },
    phase: {
      id: newId(),
      name: "Tracking",
      goal: legacy.goal,
      activityLevel: legacy.activityLevel,
      startedAt: earliest ?? today,
    },
  };
}

/** Distinguishes a v1 record from a v2 one, which has no goal field. */
export function isLegacyProfile(value: unknown): value is LegacyProfile {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate["goal"] === "string" && typeof candidate["heightCm"] === "number";
}
