import { assertFinite } from "./validate.js";

/**
 * Unit conversion lives here and nowhere else.
 *
 * Everything in this package computes in metric. Imperial exists only at the
 * input/display edge of the UI. Keeping conversion in one module confines an
 * entire class of bugs to one small, fully tested file, and guarantees no
 * imperial number ever reaches an equation or the database.
 */

/** Exact by international definition. */
export const KG_PER_LB = 0.45359237;
/** Exact by international definition. */
export const CM_PER_IN = 2.54;

/**
 * Conversions accept zero and negative values on purpose: they are also used to
 * convert deltas ("down 2.3 kg since last month"), which are legitimately negative.
 */
export function kgToLb(kg: number): number {
  return assertFinite(kg, "kg") / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return assertFinite(lb, "lb") * KG_PER_LB;
}

export function cmToIn(cm: number): number {
  return assertFinite(cm, "cm") / CM_PER_IN;
}

export function inToCm(inches: number): number {
  return assertFinite(inches, "in") * CM_PER_IN;
}
