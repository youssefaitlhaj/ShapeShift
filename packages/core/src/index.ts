/**
 * @shapeshift/core -- the calculation engine.
 *
 * Pure functions over plain numbers. No I/O, no dependencies, no knowledge of
 * React, HTTP or the database. The same code runs in the browser for live preview
 * and on the server for authoritative values, so the two can never disagree.
 *
 * Everything here computes in metric. Convert at the UI edge with `units`.
 */
export { CalculationError } from "./errors.js";
export type {
  ActivityLevel,
  BmiCategory,
  BmrEquation,
  FfmiCategory,
  Goal,
  Sex,
  UnitSystem,
  WaistToHeightCategory,
} from "./types.js";

export { CM_PER_IN, KG_PER_LB, cmToIn, inToCm, kgToLb, lbToKg } from "./units.js";
export { calculateAgeYears } from "./age.js";
export { calculateBmi, classifyBmi } from "./bmi.js";
export type { BmiInput } from "./bmi.js";
export {
  calculateBodyFatNavy,
  calculateFatMass,
  calculateLeanBodyMass,
} from "./bodyfat.js";
export type { NavyBodyFatInput } from "./bodyfat.js";
export { calculateFfmi, calculateNormalizedFfmi, classifyFfmi } from "./ffmi.js";
export {
  ACTIVITY_MULTIPLIERS,
  calculateBmrKatchMcArdle,
  calculateBmrMifflinStJeor,
  calculateCalorieTarget,
  calculateTdee,
  selectBmr,
} from "./energy.js";
export type { BmrResult, MifflinStJeorInput, SelectBmrInput } from "./energy.js";
export { NO_NUTRIENTS, portionNutrients, scaleFactorToTarget, sumNutrients } from "./food.js";
export {
  LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM,
  calculateEnergyAvailability,
  ironReferenceMg,
} from "./reference.js";
export type { EnergyAvailabilityInput, FemaleStage, IronReferenceInput } from "./reference.js";
export type { Nutrients } from "./food.js";
export { KCAL_PER_GRAM, calculateMacroTargets, calculateProteinTarget } from "./macros.js";
export type {
  MacroTargetInput,
  MacroTargets,
  ProteinTarget,
  ProteinTargetInput,
} from "./macros.js";
export { classifyWaistToHeight, waistToHeightRatio, waistToHipRatio } from "./ratios.js";
export {
  ONE_REP_MAX_MAX_REPS,
  estimateOneRepMaxBrzycki,
  estimateOneRepMaxEpley,
} from "./strength.js";
export type { OneRepMaxInput } from "./strength.js";
