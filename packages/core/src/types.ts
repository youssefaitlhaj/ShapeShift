/**
 * Biological sex, required by the Navy body-fat and Mifflin-St Jeor equations.
 * This is an input to a physiological equation, not a statement about identity;
 * the UI should say so where it asks.
 */
export type Sex = "male" | "female";

export type ActivityLevel = "sedentary" | "light" | "moderate" | "very" | "extra";

/** Nutrition goal. `sedentary` is the RDA baseline for someone not training. */
export type Goal = "sedentary" | "cut" | "maintain" | "bulk";

export type UnitSystem = "metric" | "imperial";

export type BmiCategory =
  | "underweight"
  | "normal"
  | "overweight"
  | "obese_1"
  | "obese_2"
  | "obese_3";

export type FfmiCategory = "below_average" | "average" | "good" | "excellent" | "exceptional";

export type WaistToHeightCategory = "healthy" | "increased_risk" | "high_risk";

export type BmrEquation = "mifflin-st-jeor" | "katch-mcardle";
