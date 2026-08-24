import type { WaistToHeightCategory } from "./types.js";
import { assertPositive } from "./validate.js";

/**
 * Waist-to-height ratio. A simple, well-supported screen for central adiposity
 * that outperforms BMI for that purpose, because where fat sits matters more than
 * how much you weigh. The rule of thumb is to keep your waist under half your
 * height.
 *
 * Unit-agnostic: any unit works as long as both arguments share it.
 */
export function waistToHeightRatio(waistCm: number, heightCm: number): number {
  assertPositive(waistCm, "waistCm");
  assertPositive(heightCm, "heightCm");
  return waistCm / heightCm;
}

export function classifyWaistToHeight(ratio: number): WaistToHeightCategory {
  assertPositive(ratio, "ratio");
  if (ratio >= 0.6) return "high_risk";
  if (ratio >= 0.5) return "increased_risk";
  return "healthy";
}

/** Waist-to-hip ratio, a second view of fat distribution. */
export function waistToHipRatio(waistCm: number, hipCm: number): number {
  assertPositive(waistCm, "waistCm");
  assertPositive(hipCm, "hipCm");
  return waistCm / hipCm;
}
