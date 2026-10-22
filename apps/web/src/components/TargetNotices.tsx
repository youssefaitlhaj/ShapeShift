import { LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM } from "@shapeshift/core";
import { Link } from "react-router-dom";
import { type NutritionTargets, isLowEnergyAvailability } from "../lib/targets.js";
import { kcal } from "../lib/nutrition.js";
import type { Profile } from "../storage/types.js";

/**
 * Energy availability at the calorie target: what is left per kg of lean mass
 * once training is paid for.
 *
 * Shown on a cut, for men and women alike -- low energy availability is not a
 * women's problem, it is only more often noticed in women because a changed
 * cycle makes it visible. Below the threshold it says so plainly, but as the
 * warning sign the IOC calls it rather than a diagnosis: a few weeks under it
 * is part of most cuts, and what matters is how deep and how long.
 */
export function EnergyAvailabilityNotice({
  targets,
  profile,
  compact = false,
}: {
  targets: NutritionTargets;
  profile: Profile;
  /** One line, for the food log; the Targets tab gives the reasoning. */
  compact?: boolean;
}) {
  const ea = targets.energyAvailability;
  if (ea === undefined || targets.derived === null) return null;
  const low = isLowEnergyAvailability(targets);
  if (compact && !low) return null;

  const figure = `${Math.round(ea)} kcal per kg of lean mass`;
  if (compact) {
    return (
      <p className="notice" data-tone="warn" role="status">
        Energy availability at this target is about {figure} — under the {LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM} that
        marks low availability. Fine for a short cut; <Link to="/nutrition">see Targets</Link> before running it long.
      </p>
    );
  }

  return (
    <section className="card stack" style={{ gap: 10 }} data-tone={low ? "warn" : undefined}>
      <div>
        <p className="eyebrow" style={{ margin: 0 }}>
          Energy availability
        </p>
        <h2 className="chart-title">{figure}</h2>
      </div>
      <p className="chart-note" style={{ margin: 0 }}>
        {low
          ? `Under ${LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM}, the point where hormone and bone markers start to change. Most cuts dip here for a while and that is tolerated; staying here for months is what carries the risk. Keep this phase short, or shrink the deficit if any of these show up:`
          : `Above ${LOW_ENERGY_AVAILABILITY_KCAL_PER_KG_FFM}, the point where low energy availability starts to change hormone and bone markers. Your target leaves enough for the training you do.`}
      </p>
      {low && (
        <ul className="rule-list">
          <li>Training and lifts going backwards, unusual tiredness</li>
          <li>Getting ill or injured more often</li>
          <li>Low mood, poor sleep, lower libido</li>
          {profile.sex === "female" && <li>A late, lighter or missed period</li>}
        </ul>
      )}
      <p className="source" style={{ margin: 0 }}>
        (calorie target {kcal(targets.derived.calorieTargetKcal)} − about {kcal(targets.exerciseKcal ?? 0)} kcal of
        exercise) ÷ lean mass. Exercise is estimated as what your activity level adds over a sedentary day, so it leans
        towards warning. Loucks &amp; Thuma (2003); IOC consensus on REDs (2023).
      </p>
    </section>
  );
}

/** Shown instead of calorie targets during pregnancy and breastfeeding. */
export function PausedTargetsNotice({ paused }: { paused: "pregnant" | "breastfeeding" }) {
  return (
    <section className="card stack" style={{ gap: 8 }}>
      <p className="eyebrow" style={{ margin: 0 }}>
        Targets paused
      </p>
      <h2 className="chart-title">{paused === "pregnant" ? "You're pregnant" : "You're breastfeeding"}</h2>
      <p className="chart-note" style={{ margin: 0 }}>
        Energy needs change {paused === "pregnant" ? "through pregnancy" : "while breastfeeding"}, and the equations behind
        the calorie and macro targets weren't validated for it — so the app stops setting them rather than guess, and
        never suggests a cut. Your doctor or midwife can tell you what to aim for. The log still adds up what you eat, and
        iron is measured against the{" "}
        {paused === "pregnant" ? "27 mg" : "16 mg"} a day the DGE recommends.
      </p>
      <p className="source" style={{ margin: 0 }}>
        Change this under <Link to="/profile">Profile</Link>.
      </p>
    </section>
  );
}
