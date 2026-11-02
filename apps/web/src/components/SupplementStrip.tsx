import { useState } from "react";
import { Link } from "react-router-dom";
import { useData } from "../data.js";
import { type Dose, describeWhen, logDose, openDoses } from "../lib/supplements.js";
import { useClock } from "../lib/useClock.js";

/**
 * A taken chip leaves, and the next slides under the finger, so the second half
 * of a double tap would log a supplement nobody meant to. Outside the component
 * because a write can remount it.
 */
const DOUBLE_TAP_MS = 500;
let lastTake = -Infinity;

/**
 * What's left to take today, at the top of the Dashboard: one tap logs it.
 *
 * Everything still open is shown, later doses dimmed, rather than waiting until
 * each is due: if the app is only opened in the morning, a dose hidden until
 * evening would never be seen. It shows nothing once there's nothing left.
 */
export function SupplementStrip() {
  const { supplements, supplementLogs, saveSupplementLog } = useData();
  const now = useClock();
  const [error, setError] = useState<string | null>(null);
  const doses = openDoses(supplements, supplementLogs, now);

  if (doses.length === 0 && error === null) return null;

  async function take(dose: Dose) {
    if (performance.now() - lastTake < DOUBLE_TAP_MS) return;
    lastTake = performance.now();
    setError(null);
    try {
      await saveSupplementLog(logDose(dose, now.date, now, () => crypto.randomUUID()));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That couldn't be saved.");
    }
  }

  return (
    <section className="dose-strip" aria-label="Supplements not taken yet today">
      <div className="row spread">
        <p className="eyebrow" style={{ margin: 0 }}>
          Not taken yet today
        </p>
        <Link className="dose-strip-link" to="/nutrition/supplements">
          Supplements
        </Link>
      </div>
      {error !== null && (
        <p className="notice" data-tone="error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
      <div className="dose-chips">
        {doses.map((dose) => (
          <button
            key={dose.entry.id}
            type="button"
            className="dose-chip"
            data-state={dose.state}
            aria-label={`Mark ${dose.supplement.name} as taken, ${describeWhen(dose.entry)}`}
            onClick={() => void take(dose)}
          >
            <span className="dose-tick" aria-hidden="true" />
            <span className="dose-chip-text">
              <span className="dose-chip-name">{dose.supplement.name}</span>
              <span className="dose-chip-when">{describeWhen(dose.entry)}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
