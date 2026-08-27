import type { ActivityLevel, Goal, Sex, UnitSystem } from "@shapeshift/core";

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
}
