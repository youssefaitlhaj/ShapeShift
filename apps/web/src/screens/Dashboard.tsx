import { Link } from "react-router-dom";
import { useData } from "../data.js";
import { StatCard } from "../components/StatCard.js";
import { derive } from "../lib/derive.js";
import { fmt, formatDate, label, massLabel, massOut } from "../lib/format.js";
import type { Phase, Profile } from "../storage/types.js";

export function Dashboard({ profile, phase }: { profile: Profile; phase: Phase }) {
  const { latest, previous, entries, phaseOf } = useData();

  if (latest === null) {
    return (
      <div className="card empty">
        <h2>No measurements yet</h2>
        <p>Log your weight to get started. Everything else is optional.</p>
        <Link className="btn" to="/log">
          Log first entry
        </Link>
      </div>
    );
  }

  // Each entry is derived against the phase it was logged in, so a reading from
  // last winter's bulk keeps its bulk targets instead of being reinterpreted.
  const now = derive(profile, phaseOf(latest) ?? phase, latest);
  const before = previous === null ? null : derive(profile, phaseOf(previous) ?? phase, previous);
  const units = profile.unitSystem;
  const mass = massLabel(units);

  const delta = (a: number | undefined, b: number | undefined): number | undefined =>
    a === undefined || b === undefined ? undefined : a - b;

  return (
    <div className="stack">
      <div className="row spread">
        <p className="eyebrow" style={{ margin: 0 }}>
          Latest · {formatDate(latest.recordedAt)}
          {entries.length > 1 && ` · ${entries.length} entries`}
        </p>
        <p className="phase-context" style={{ margin: 0 }}>
          Phase: <strong>{phase.name}</strong> · {label(phase.goal).toLowerCase()}
        </p>
        <Link className="btn" to="/log">
          Log entry
        </Link>
      </div>

      <div className="grid">
        <StatCard
          label="Weight"
          value={fmt(massOut(latest.weightKg, units))}
          unit={mass}
          {...(before !== null
            ? {
                delta: massOut(latest.weightKg, units) - massOut(previous!.weightKg, units),
                deltaUnit: ` ${mass}`,
              }
            : {})}
        />

        <StatCard
          label="BMI"
          value={fmt(now.bmi)}
          category={label(now.bmiCategory)}
          deltaPlaces={2}
          {...(before !== null ? { delta: now.bmi - before.bmi } : {})}
          source="Weight ÷ height². Can't tell muscle from fat — read it next to body fat, not alone."
        />

        {now.bodyFatPercent !== undefined ? (
          <StatCard
            label="Body fat"
            value={fmt(now.bodyFatPercent)}
            unit="%"
            higherIsBetter={false}
            {...(before?.bodyFatPercent !== undefined
              ? { delta: now.bodyFatPercent - before.bodyFatPercent, deltaUnit: "%" }
              : {})}
            source="US Navy circumference method (Hodgdon-Beckett). ±3–4% against hydrostatic weighing."
          />
        ) : (
          <article className="card stat">
            <span className="stat-label">Body fat</span>
            <span className="stat-value" style={{ color: "var(--ink-3)" }}>
              —
            </span>
            <p className="source" style={{ borderTop: "none", paddingTop: 4 }}>
              Add {now.missing.join(", ")} to your next entry to unlock body fat, lean mass and FFMI.
            </p>
          </article>
        )}

        {now.leanMassKg !== undefined && (
          <StatCard
            label="Lean mass"
            value={fmt(massOut(now.leanMassKg, units))}
            unit={mass}
            higherIsBetter
            {...(before?.leanMassKg !== undefined
              ? {
                  delta: massOut(now.leanMassKg, units) - massOut(before.leanMassKg, units),
                  deltaUnit: ` ${mass}`,
                }
              : {})}
            source="Everything that isn't fat: muscle, bone, organs, water."
          />
        )}

        {now.fatMassKg !== undefined && (
          <StatCard
            label="Fat mass"
            value={fmt(massOut(now.fatMassKg, units))}
            unit={mass}
            higherIsBetter={false}
            {...(before?.fatMassKg !== undefined
              ? {
                  delta: massOut(now.fatMassKg, units) - massOut(before.fatMassKg, units),
                  deltaUnit: ` ${mass}`,
                }
              : {})}
          />
        )}

        {now.normalizedFfmi !== undefined && (
          <StatCard
            label="FFMI"
            value={fmt(now.normalizedFfmi)}
            category={now.ffmiCategory === undefined ? undefined : label(now.ffmiCategory)}
            higherIsBetter
            deltaPlaces={2}
            {...(before?.normalizedFfmi !== undefined
              ? { delta: now.normalizedFfmi - before.normalizedFfmi }
              : {})}
            source="Height-normalized fat-free mass index. Unlike BMI it's blind to fat, so it moves only when lean tissue does."
          />
        )}

        {now.waistToHeight !== undefined && (
          <StatCard
            label="Waist / height"
            value={now.waistToHeight.toFixed(3)}
            category={
              now.waistToHeightCategory === undefined ? undefined : label(now.waistToHeightCategory)
            }
            higherIsBetter={false}
            deltaPlaces={3}
            {...(before?.waistToHeight !== undefined
              ? { delta: now.waistToHeight - before.waistToHeight }
              : {})}
            source="Keep your waist under half your height. Beats BMI for central fat."
          />
        )}

        <StatCard
          label="Maintenance"
          value={now.tdeeKcal.toFixed(0)}
          unit="kcal"
          source={`${label(now.bmrEquation)} BMR × ${label(phase.activityLevel).toLowerCase()}.`}
        />
      </div>

      {now.missing.length === 0 && before === null && (
        <p className="notice">
          One entry is a starting point, not a trend. Log again in a week or two — the signal is in
          the change, not any single reading.
        </p>
      )}
    </div>
  );
}
