import { type FormEvent, useState } from "react";
import type { ActivityLevel, Goal } from "@shapeshift/core";
import { Select } from "../components/Select.js";
import { useData } from "../data.js";
import { lengthIn, lengthLabel, todayIso } from "../lib/format.js";
import type { Phase, Profile } from "../storage/types.js";

const ACTIVITY: Array<[ActivityLevel, string]> = [
  ["sedentary", "Sedentary — desk job, little exercise"],
  ["light", "Lightly active — 1–3 days a week"],
  ["moderate", "Moderately active — 3–5 days a week"],
  ["very", "Very active — 6–7 days a week"],
  ["extra", "Extra active — physical job or twice daily"],
];

const GOALS: Array<[Goal, string]> = [
  ["cut", "Lose fat"],
  ["maintain", "Maintain"],
  ["bulk", "Build muscle"],
  ["sedentary", "Not training right now"],
];

/**
 * The last step of setup.
 *
 * Registration already captured sex and birth date, so all that remains is a
 * height and the phase everything will be logged into. Anything else can be
 * changed later on the Profile screen, and asking for it here would just stand
 * between someone and their first entry.
 */
export function Onboarding({ profile }: { profile: Profile }) {
  const { saveProfile, startPhase } = useData();
  const units = profile.unitSystem;

  const [height, setHeight] = useState("");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>("moderate");
  const [goal, setGoal] = useState<Goal>("maintain");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const heightValue = Number(height);
    if (!Number.isFinite(heightValue) || heightValue <= 0) {
      setError("Enter your height.");
      return;
    }

    setBusy(true);
    try {
      await saveProfile({ ...profile, heightCm: lengthIn(heightValue, units) });

      const phase: Phase = {
        id: crypto.randomUUID(),
        name: "Tracking",
        goal,
        activityLevel,
        startedAt: todayIso(),
      };
      await startPhase(phase);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit} style={{ maxWidth: 480 }}>
      <div className="card stack" style={{ gap: 16 }}>
        <div className="field">
          <label htmlFor="height">Height ({lengthLabel(units)})</label>
          <input
            id="height"
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            value={height}
            onChange={(e) => setHeight(e.target.value)}
            required
            autoFocus
          />
          <span className="hint">Every body-fat and metabolic equation needs it.</span>
        </div>

        <div className="field">
          <label htmlFor="activity">Activity level</label>
          <Select
            id="activity"
            value={activityLevel}
            onChange={setActivityLevel}
            options={ACTIVITY.map(([value, label]) => ({ value, label }))}
          />
        </div>

        <div className="field">
          <label htmlFor="goal">Goal</label>
          <Select
            id="goal"
            value={goal}
            onChange={setGoal}
            options={GOALS.map(([value, label]) => ({ value, label }))}
          />
          <span className="hint">Starts your first phase. Change it whenever you like.</span>
        </div>
      </div>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <div className="row">
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Setting up…" : "Start tracking"}
        </button>
      </div>
    </form>
  );
}
