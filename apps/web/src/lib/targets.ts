import {
  ACTIVITY_MULTIPLIERS,
  LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM,
  calculateAgeYears,
  calculateEnergyAvailability,
  ironReferenceMg,
} from "@shapeshift/core";
import { type Derived, derive } from "./derive.js";
import { localToday } from "./nutrition.js";
import type { Entry, Phase, ReadyProfile } from "../storage/types.js";

/**
 * What to eat towards, for the person and phase -- one place, so the Targets
 * tab, the food log, the diets and the dashboard can never disagree.
 */
export interface NutritionTargets {
  /** Calories and macros. Null with no weight logged, or while paused. */
  derived: Derived | null;
  /** Why calorie targets are switched off, when they are. */
  paused?: "pregnant" | "breastfeeding";
  /** DGE/ÖGE reference for this person, mg a day. */
  ironMg: number;
  /**
   * kcal per kg of fat-free mass left after training, at the calorie target.
   * Absent until body fat is known, since it is defined per kg of lean mass.
   */
  energyAvailability?: number;
  /** Exercise energy the estimate assumed. Shown beside the figure, so it can be judged. */
  exerciseKcal?: number;
}

export function nutritionTargets(
  profile: ReadyProfile,
  phase: Phase,
  latest: Entry | null,
  today = localToday(),
): NutritionTargets {
  const ageYears = calculateAgeYears(new Date(profile.birthDate), new Date(today));
  const stage = profile.sex === "female" ? profile.femaleStage : undefined;
  const ironMg = ironReferenceMg({ sex: profile.sex, ageYears, stage });

  /*
   * Pregnancy and breastfeeding switch calorie targets off. Mifflin-St Jeor
   * and Katch-McArdle were not validated in either, and a cut is the last
   * thing to suggest without a doctor or midwife involved.
   */
  if (stage === "pregnant" || stage === "breastfeeding") return { derived: null, paused: stage, ironMg };
  if (latest === null) return { derived: null, ironMg };

  const derived = derive(profile, phase, latest);
  const out: NutritionTargets = { derived, ironMg };
  if (derived.leanMassKg !== undefined) {
    /*
     * Exercise energy is not measured here, so it is estimated as what the
     * activity multiplier adds beyond a sedentary day: TDEE - 1.2 x BMR (the
     * sedentary multiplier is daily living with no exercise in it). That
     * folds a little everyday movement in with training, which makes the
     * estimate err towards warning rather than towards staying quiet.
     */
    const exerciseKcal = Math.max(0, derived.tdeeKcal - ACTIVITY_MULTIPLIERS.sedentary * derived.bmrKcal);
    out.exerciseKcal = exerciseKcal;
    out.energyAvailability = calculateEnergyAvailability({
      intakeKcal: derived.calorieTargetKcal,
      exerciseKcal,
      leanMassKg: derived.leanMassKg,
    });
  }
  return out;
}

export function isLowEnergyAvailability(t: NutritionTargets): boolean {
  return t.energyAvailability !== undefined && t.energyAvailability < LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM;
}
