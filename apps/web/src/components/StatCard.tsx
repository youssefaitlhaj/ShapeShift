import type { ReactNode } from "react";
import { fmtDelta } from "../lib/format.js";

export interface StatCardProps {
  label: string;
  value: string;
  unit?: string | undefined;
  /** Change since the previous entry, in the same unit as `value`. */
  delta?: number | undefined;
  /**
   * Whether a rising number is a good thing. Lean mass up is good; fat mass up
   * is not. Passing this per-metric is why the deltas can be coloured at all --
   * a generic "green for up" would be actively misleading here.
   */
  higherIsBetter?: boolean | undefined;
  /**
   * Decimal places for the delta. Must match the precision the value itself is
   * shown at: a waist-to-height ratio displayed to three places moves by ~0.003
   * between entries, and rounding its delta to one place reports real change as
   * "no change" -- the one thing this app must never do.
   */
  deltaPlaces?: number | undefined;
  deltaUnit?: string | undefined;
  category?: string | undefined;
  /** The equation behind the number. Every derived figure names its source. */
  source?: string | undefined;
  children?: ReactNode;
}

export function StatCard({
  label,
  value,
  unit,
  delta,
  higherIsBetter,
  deltaPlaces = 1,
  deltaUnit,
  category,
  source,
  children,
}: StatCardProps) {
  let direction: "up" | "down" | "flat" = "flat";
  if (delta !== undefined && higherIsBetter !== undefined) {
    const factor = 10 ** deltaPlaces;
    const rounded = Math.round(delta * factor) / factor;
    if (rounded !== 0) {
      const improving = rounded > 0 === higherIsBetter;
      direction = improving ? "up" : "down";
    }
  }

  return (
    <article className="card stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">
        {value}
        {unit !== undefined && <span className="stat-unit">{unit}</span>}
      </span>
      <div className="stat-meta">
        {category !== undefined && <span className="pill">{category}</span>}
        {delta !== undefined && (
          <span className="delta" data-dir={direction}>
            {fmtDelta(delta, deltaPlaces)}
            {deltaUnit ?? ""} since last
          </span>
        )}
      </div>
      {children}
      {source !== undefined && <p className="source">{source}</p>}
    </article>
  );
}
