import { Link } from "react-router-dom";
import { useData } from "../data.js";
import { StatCard } from "../components/StatCard.js";
import { derive } from "../lib/derive.js";
import { label } from "../lib/format.js";
import type { Phase, ReadyProfile } from "../storage/types.js";

export function Nutrition({ profile, phase }: { profile: ReadyProfile; phase: Phase }) {
  const { latest } = useData();

  if (latest === null) {
    return (
      <div className="card empty">
        <h2>Nothing to work from yet</h2>
        <p>Targets are calculated from your latest weight. Log an entry first.</p>
        <Link className="btn" to="/log">
          Log entry
        </Link>
      </div>
    );
  }

  // Targets always come from the phase you are in now, not the one the last
  // entry happened to fall in -- they describe what to eat today.
  const d = derive(profile, phase, latest);
  const goalText =
    phase.goal === "cut"
      ? "20% below maintenance"
      : phase.goal === "bulk"
        ? "10% above maintenance"
        : "at maintenance";

  return (
    <div className="stack">
      <div className="grid">
        <StatCard
          label="BMR"
          value={d.bmrKcal.toFixed(0)}
          unit="kcal"
          source={`${label(d.bmrEquation)}. ${
            d.bmrEquation === "katch-mcardle"
              ? "Chosen over Mifflin-St Jeor because your body fat is known — it works from composition directly."
              : "Log neck and waist to switch to Katch-McArdle, which is more accurate once composition is known."
          }`}
        />
        <StatCard
          label="Maintenance"
          value={d.tdeeKcal.toFixed(0)}
          unit="kcal"
          source={`BMR × ${label(phase.activityLevel).toLowerCase()} multiplier.`}
        />
        <StatCard
          label="Your target"
          value={d.calorieTargetKcal.toFixed(0)}
          unit="kcal"
          category={label(phase.goal)}
          source={`Set ${goalText}.`}
        />
      </div>

      <section className="card stack" style={{ gap: 12 }}>
        <div>
          <p className="eyebrow">Protein</p>
          <h2 className="chart-title">
            {d.protein.minGrams.toFixed(0)}–{d.protein.maxGrams.toFixed(0)} g a day
          </h2>
        </div>
        <p className="chart-note">
          {d.protein.basis === "lean_mass"
            ? "2.3–3.1 g per kg of lean mass, the ISSN range for holding on to muscle in a calorie deficit. Note that's lean mass, not bodyweight — applying it to bodyweight is a common error that overshoots badly."
            : "1.4–2.0 g per kg of bodyweight, the ISSN range for building or maintaining muscle."}
        </p>
        <p className="source" style={{ marginTop: 0 }}>
          A range rather than one number, because the evidence is a range. Anywhere inside it works.
        </p>
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <p className="eyebrow" style={{ margin: 0 }}>
          Daily macros at {d.calorieTargetKcal.toFixed(0)} kcal
        </p>
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th scope="col">Macro</th>
                <th scope="col">Grams</th>
                <th scope="col">kcal</th>
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Protein", d.macros.proteinGrams, 4],
                  ["Fat", d.macros.fatGrams, 9],
                  ["Carbohydrate", d.macros.carbGrams, 4],
                ] as const
              ).map(([name, grams, perGram]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{grams.toFixed(0)}</td>
                  <td>{(grams * perGram).toFixed(0)}</td>
                  <td>{((grams * perGram * 100) / d.calorieTargetKcal).toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="source" style={{ marginTop: 0 }}>
          Protein is set first at the top of its range, fat takes 25% of calories, and carbohydrate
          fills the remainder — so the three always add back to your target.
        </p>
      </section>
    </div>
  );
}
