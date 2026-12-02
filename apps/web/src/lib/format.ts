import { type UnitSystem, cmToIn, inToCm, kgToLb, lbToKg } from "@shapeshift/core";

/**
 * The display edge. Everything the app stores and computes is metric; these
 * functions are the only place imperial exists.
 */

export function massLabel(units: UnitSystem): string {
  return units === "metric" ? "kg" : "lb";
}

export function lengthLabel(units: UnitSystem): string {
  return units === "metric" ? "cm" : "in";
}

/** kg -> the number to show the user. */
export function massOut(kg: number, units: UnitSystem): number {
  return units === "metric" ? kg : kgToLb(kg);
}

/** What the user typed -> kg. */
export function massIn(value: number, units: UnitSystem): number {
  return units === "metric" ? value : lbToKg(value);
}

/** cm -> the number to show the user. */
export function lengthOut(cm: number, units: UnitSystem): number {
  return units === "metric" ? cm : cmToIn(cm);
}

/** What the user typed -> cm. */
export function lengthIn(value: number, units: UnitSystem): number {
  return units === "metric" ? value : inToCm(value);
}

export function round(value: number, places = 1): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/**
 * A training load for display: 100, 62.5, 61.23 -- never "100.0".
 *
 * Plates come in fixed steps, so a trailing zero on a load is noise, and two
 * decimals is enough to show a pound conversion without inventing precision.
 */
export function fmtLoad(kg: number, units: UnitSystem): string {
  return String(round(massOut(kg, units), 2));
}

export function fmt(value: number | undefined, places = 1): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(places);
}

/** Signed delta, so "+0.4" and "−1.2" both read as change at a glance. */
export function fmtDelta(value: number, places = 1): string {
  const rounded = round(value, places);
  if (rounded === 0) return "±0";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(places)}`;
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}

/**
 * Today on this device's clock. Not `toISOString()`, which is the UTC date:
 * anywhere ahead of UTC that is yesterday just after midnight, and anywhere
 * behind it, tomorrow by evening.
 */
export function todayIso(now = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${m}-${d}`;
}

const LABELS: Record<string, string> = {
  underweight: "Underweight",
  normal: "Normal",
  overweight: "Overweight",
  obese_1: "Obese I",
  obese_2: "Obese II",
  obese_3: "Obese III",
  below_average: "Below average",
  average: "Average",
  good: "Good",
  excellent: "Excellent",
  exceptional: "Exceptional",
  healthy: "Healthy",
  increased_risk: "Increased risk",
  high_risk: "High risk",
  "mifflin-st-jeor": "Mifflin-St Jeor",
  "katch-mcardle": "Katch-McArdle",
  bodyweight: "bodyweight",
  lean_mass: "lean mass",
  sedentary: "Sedentary",
  light: "Lightly active",
  moderate: "Moderately active",
  very: "Very active",
  extra: "Extra active",
  cut: "Cut",
  maintain: "Maintain",
  bulk: "Lean bulk",
  male: "Male",
  female: "Female",
};

export function label(key: string): string {
  return LABELS[key] ?? key;
}
