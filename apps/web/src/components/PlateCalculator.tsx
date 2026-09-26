import { useState } from "react";
import type { UnitSystem } from "@shapeshift/core";
import { massLabel } from "../lib/format.js";
import { BARS, PLATES, platesPerSide } from "../lib/training.js";
import { NumberField } from "./NumberField.js";

/**
 * What to put on each side of the bar for a target load.
 *
 * Worked in whatever unit you load in -- a gym's plates are stamped in one
 * system, and converting 100 kg to 220.46 lb helps nobody standing at a rack.
 */
export function PlateCalculator({ units }: { units: UnitSystem }) {
  const bars = BARS[units];
  const [bar, setBar] = useState(bars[0]!);
  const [target, setTarget] = useState<number | undefined>(units === "metric" ? 100 : 225);
  const mass = massLabel(units);
  const result = target === undefined ? null : platesPerSide(target, bar, PLATES[units]);

  return (
    <section className="card stack" style={{ gap: 14 }}>
      <div>
        <h2 className="chart-title">Plate calculator</h2>
        <p className="chart-note">Plates for each side of the bar, heaviest on first.</p>
      </div>

      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="field" style={{ width: 140 }}>
          <label htmlFor="plate-target">Target ({mass})</label>
          <NumberField id="plate-target" value={target} max={units === "metric" ? 1000 : 2200} onChange={setTarget} />
        </div>
        <div className="field">
          <span className="legend">Bar</span>
          <div className="toggle">
            {bars.map((b) => (
              <button key={b} type="button" aria-pressed={bar === b} onClick={() => setBar(b)}>
                {b} {mass}
              </button>
            ))}
          </div>
        </div>
      </div>

      {result !== null && target !== undefined && (
        <div className="plates" aria-live="polite">
          {target < bar ? (
            <p className="hint">That's lighter than the bar.</p>
          ) : result.plates.length === 0 ? (
            <p className="hint">Just the bar.</p>
          ) : (
            <>
              <div className="plate-stack" aria-label={`Each side: ${result.plates.join(", ")} ${mass}`}>
                <span className="plate-sleeve" />
                {result.plates.map((plate, i) => (
                  <span
                    className="plate"
                    key={i}
                    style={{ height: `${Math.max(34, (plate / PLATES[units][0]!) * 100)}%` }}
                  >
                    {plate}
                  </span>
                ))}
              </div>
              <p className="hint" style={{ margin: 0 }}>
                Each side: {result.plates.join(" + ")} {mass}
                {result.remainder > 0 &&
                  ` — ${result.remainder} ${mass} short of the target; standard plates can't make it exactly.`}
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
