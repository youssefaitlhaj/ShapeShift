import type { Nutrients } from "@shapeshift/core";
import type { Derived } from "../lib/derive.js";
import { grams, kcal } from "../lib/nutrition.js";

interface Meter {
  label: string;
  eaten: number;
  /** The figure the bar fills towards. */
  target?: number;
  /** For protein: the far end of the ISSN range, drawn as a tick. */
  upper?: number;
  unit: string;
  /** Shown under the figure: "of 2,450", "112–160 g". */
  note?: string;
  series: "kcal" | "protein" | "carbs" | "fat" | "fiber" | "iron";
}

/** The DGE reference value for adults: at least 30 g of fibre a day. */
export const FIBER_TARGET_G = 30;

export function metersFor(eaten: Nutrients, targets: Derived | null, ironMg?: number): Meter[] {
  const out: Meter[] = [];
  if (targets === null) {
    out.push(
      { label: "Energy", eaten: eaten.kcal, unit: "kcal", series: "kcal" },
      { label: "Protein", eaten: eaten.proteinG, unit: "g", series: "protein" },
      { label: "Carbs", eaten: eaten.carbsG, unit: "g", series: "carbs" },
      { label: "Fat", eaten: eaten.fatG, unit: "g", series: "fat" },
    );
  } else {
    const p = targets.protein;
    out.push(
      { label: "Energy", eaten: eaten.kcal, target: targets.calorieTargetKcal, unit: "kcal", note: `of ${kcal(targets.calorieTargetKcal)}`, series: "kcal" },
      {
        label: "Protein",
        eaten: eaten.proteinG,
        target: p.minGrams,
        upper: p.maxGrams,
        unit: "g",
        note: `${Math.round(p.minGrams)}–${Math.round(p.maxGrams)} g`,
        series: "protein",
      },
      { label: "Carbs", eaten: eaten.carbsG, target: targets.macros.carbGrams, unit: "g", note: `of ${Math.round(targets.macros.carbGrams)} g`, series: "carbs" },
      { label: "Fat", eaten: eaten.fatG, target: targets.macros.fatGrams, unit: "g", note: `of ${Math.round(targets.macros.fatGrams)} g`, series: "fat" },
    );
  }
  out.push({ label: "Fibre", eaten: eaten.fiberG, target: FIBER_TARGET_G, unit: "g", note: `of ${FIBER_TARGET_G} g`, series: "fiber" });
  if (ironMg !== undefined) {
    out.push({
      label: "Iron",
      eaten: eaten.ironMg ?? 0,
      target: ironMg,
      unit: "mg",
      // A floor: quick-adds and older entries carry no iron value.
      note: eaten.ironMg === undefined ? `of ${ironMg} mg · none recorded` : `of ${ironMg} mg · at least`,
      series: "iron",
    });
  }
  return out;
}

/**
 * Today against the targets, one bar per nutrient.
 *
 * Bars stop at the target rather than overflowing the track; going past it is
 * said in words and with the figure, since a longer bar can't show "over" on a
 * track that is already full.
 */
export function IntakeMeters({
  eaten,
  targets,
  only,
  ironMg,
}: {
  eaten: Nutrients;
  targets: Derived | null;
  /** The person's iron reference, mg a day. Omit to leave iron out. */
  ironMg?: number | undefined;
  /** A subset, for a summary: the dashboard shows energy and protein. */
  only?: Meter["series"][] | undefined;
}) {
  const meters = metersFor(eaten, targets, ironMg).filter((m) => only === undefined || only.includes(m.series));
  return (
    <div className="meters">
      {meters.map((m) => {
        const scale = m.upper ?? m.target;
        const fill = scale === undefined || scale <= 0 ? 0 : Math.min(1, m.eaten / scale);
        const over = m.series !== "protein" && m.series !== "fiber" && m.series !== "iron" && m.target !== undefined && m.eaten > m.target * 1.05;
        return (
          <div className="meter" key={m.label}>
            <div className="meter-head">
              <span className="meter-label">{m.label}</span>
              <span className="meter-value">
                {m.unit === "kcal" ? kcal(m.eaten) : m.unit === "mg" ? m.eaten.toFixed(1) : grams(m.eaten)}
                <span className="stat-unit">{m.unit}</span>
              </span>
            </div>
            {scale !== undefined && (
              <div className="meter-track" aria-hidden="true">
                <span className="meter-fill" data-series={m.series} style={{ width: `${fill * 100}%` }} />
                {m.upper !== undefined && m.target !== undefined && (
                  <span className="meter-tick" style={{ left: `${(m.target / m.upper) * 100}%` }} />
                )}
              </div>
            )}
            {m.note !== undefined && (
              <span className="meter-note" data-over={over || undefined}>
                {over ? `${m.note} · over` : m.note}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
